import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";

import {
  challengeIndexOf,
  challengeSectionId,
  deriveSections,
  hasSealedPassage,
  type GateState,
  type SectionId,
} from "./sections";
import { selectProgress } from "./selectors";
import {
  completeStateArb,
  reachableStateArb,
  reachableStateForArb,
  totalArb,
} from "./testing/arbitraries";
import type { GameState } from "./types";

type Derive = (state: GateState) => readonly SectionId[];

/** A catalog size m and a state reachable with a catalog of that size. */
interface GateCase {
  readonly m: number;
  readonly state: GameState;
}

/**
 * Reachable states for catalogs of 4 or 5 Challenges. The explicit-m branch
 * keeps the catalog size separate from `state.total`, so the property can
 * check that the gate is driven by it. `reachableStateArb` covers all six
 * phases; `completeStateArb` adds weight to `complete`, the one phase that
 * renders `final` and drops the sealed passage.
 */
const gateCaseArb: Arbitrary<GateCase> = fc.oneof(
  totalArb.chain((m) =>
    reachableStateForArb(m).map<GateCase>((state) => ({ m, state })),
  ),
  reachableStateArb.map<GateCase>((state) => ({ m: state.total, state })),
  completeStateArb.map<GateCase>((state) => ({ m: state.total, state })),
);

/** The canonical order: entrance, descent, challenge-0 .. challenge-(m-1), final. */
function fullOrder(m: number): readonly SectionId[] {
  return [
    "entrance",
    "descent",
    ...Array.from({ length: m }, (_, i) => challengeSectionId(i)),
    "final",
  ];
}

function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/** The Challenge indices `0..last` inclusive. */
function indicesThrough(last: number): number[] {
  return Array.from({ length: last + 1 }, (_, i) => i);
}

/**
 * Returns the first broken Scroll_Gate rule, or null. Plain comparisons
 * instead of per-iteration `expect`, which kept property tests under the
 * timeout under load (docs/manual-checks.md, Checkpoint 5).
 */
function gateViolation(derive: Derive, { m, state }: GateCase): string | null {
  const { phase } = state;
  const sections = derive(state);
  const order = fullOrder(m);

  // Catalog-driven totals: N, the Progress_Indicator total, and the gate's
  // catalog all equal m.
  if (state.total !== m) return `total ${state.total} !== catalog size ${m}`;
  if (selectProgress(state).total !== m) {
    return `progress total ${selectProgress(state).total} !== ${m}`;
  }

  // Unique.
  if (new Set(sections).size !== sections.length) return "duplicate ids";

  // Ordered: a subsequence of the canonical order. An id outside the order
  // (such as a Challenge index past the catalog) also fails here.
  let previous = -1;
  for (const id of sections) {
    const position = order.indexOf(id);
    if (position === -1) return `${id} is not in the order for m = ${m}`;
    if (position <= previous) return `${id} is out of order`;
    previous = position;
  }

  // Catalog-driven indices.
  const challenges: number[] = [];
  for (const id of sections) {
    const index = challengeIndexOf(id);
    if (index === null) continue;
    if (index < 0 || index > m - 1) return `${id} outside 0..${m - 1}`;
    if (index > state.solved) return `${id} past solved ${state.solved}`;
    challenges.push(index);
  }

  // Gate, per phase.
  const has = (id: SectionId) => sections.includes(id);
  switch (phase) {
    case "entrance":
      if (!sameList(sections, ["entrance"])) return "entrance lists more";
      break;
    case "descent":
      if (!sameList(challenges, [0]))
        return "descent lists not only challenge-0";
      break;
    case "challenge":
    case "scaring": {
      const index = state.challengeIndex;
      if (index !== state.solved) return `index ${index} !== solved`;
      if (!sameList(challenges, indicesThrough(index))) {
        return `challenges are not exactly 0..${index}`;
      }
      if (has(challengeSectionId(index + 1))) {
        return `next challenge-${index + 1} is listed`;
      }
      break;
    }
    case "complete":
      if (!sameList(challenges, indicesThrough(m - 1))) {
        return `complete lists ${challenges.length} challenges, not ${m}`;
      }
      // Completion threshold: the Run completes at solved === m.
      if (state.solved !== m) return `complete with solved ${state.solved}`;
      break;
    case "exited":
      if (sections.length !== 0) return "exited lists sections";
      break;
  }
  if (has("entrance") !== (phase !== "exited")) return "entrance presence";
  if (has("descent") !== (phase !== "entrance" && phase !== "exited")) {
    return "descent presence";
  }
  if (has("final") !== (phase === "complete")) return "final presence";

  // Sealed passage, and the locked set it stands for. In `exited` the whole
  // scroll experience unmounts (only ExitState renders), so there is no page
  // for a sealed passage to cap; the locked-set rule applies to the phases
  // that render the scroll experience.
  const sealed = hasSealedPassage(state);
  if (sealed !== (phase !== "complete" && phase !== "exited")) {
    return `hasSealedPassage ${sealed}`;
  }
  if (phase !== "exited") {
    const locked = order.filter((id) => !sections.includes(id));
    if (locked.length > 0 !== sealed) {
      return `${locked.length} locked sections with sealed passage ${sealed}`;
    }
  }
  return null;
}

/** The Property 10 checker, parameterized so a mutant gate can be run through it. */
function gateProperty(derive: Derive) {
  return fc.property(gateCaseArb, (gateCase) => {
    const violation = gateViolation(derive, gateCase);
    if (violation !== null) {
      throw new Error(
        `${violation}: ${JSON.stringify(derive(gateCase.state))} for ${JSON.stringify(gateCase.state)}`,
      );
    }
  });
}

describe("Scroll_Gate derivation", () => {
  // Feature: mateklamar-horror-experience, Property 10: Scroll_Gate derivation is ordered, unique, catalog-driven, and locks the rest
  // **Validates: Requirements 1.2, 2.11, 3.7, 4.11, 5.8, 15.11, 19.7**
  it("lists unique sections in canonical order, only through the current Challenge, and seals the rest", () => {
    fc.assert(gateProperty(deriveSections), { numRuns: 100 });
  });

  it("detects a gate mutated to list one extra Challenge in the challenge phase", () => {
    const mutant: Derive = (state) => {
      const sections = deriveSections(state);
      return state.phase === "challenge"
        ? [...sections, challengeSectionId(state.challengeIndex + 1)]
        : sections;
    };

    const details = fc.check(gateProperty(mutant), { numRuns: 100 });

    expect(details.failed).toBe(true);
  });
});
