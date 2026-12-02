import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";

import { applyEvents, totalArb, variantIdArb } from "./testing/arbitraries";
import { createInitialState, transition } from "./transition";
import type { GameEvent, GameState, Phase } from "./types";

type Reducer = (state: GameState, event: GameEvent) => GameState;

/** One Visitor action; `dupRetry` dispatches RETRY twice in a row. */
type Action =
  | { readonly kind: "correct" }
  | { readonly kind: "incorrect"; readonly variantId: string }
  | { readonly kind: "retry" }
  | { readonly kind: "dupRetry" };

const actionArb: Arbitrary<Action> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<Action>({ kind: "correct" }) },
  {
    weight: 3,
    arbitrary: variantIdArb.map<Action>((variantId) => ({
      kind: "incorrect",
      variantId,
    })),
  },
  { weight: 2, arbitrary: fc.constant<Action>({ kind: "retry" }) },
  { weight: 1, arbitrary: fc.constant<Action>({ kind: "dupRetry" }) },
);

/**
 * The independent model: the fields Property 3 constrains, updated by the
 * rules written out here rather than by calling `transition`.
 */
interface Model {
  phase: Phase;
  index: number;
  solved: number;
  attempts: number[];
  lastVariantId: string | null;
  pendingVariantId: string | null;
}

function expectMatchesModel(state: GameState, model: Model): void {
  expect(state.phase).toBe(model.phase);
  expect(state.challengeIndex).toBe(model.index);
  expect(state.solved).toBe(model.solved);
  expect(state.intensity).toBe(model.solved);
  expect(state.attempts).toEqual(model.attempts);
  expect(state.lastVariantId).toBe(model.lastVariantId);
  expect(state.pendingVariantId).toBe(model.pendingVariantId);
}

/** Dispatches one RETRY and checks it against the model, which it updates. */
function stepRetry(
  reducer: Reducer,
  state: GameState,
  model: Model,
): GameState {
  const next = reducer(state, { type: "RETRY" });
  if (model.phase !== "scaring") {
    // Only a scare can be retried; a duplicate retry is a no-op (Req 6.8).
    expect(next).toBe(state);
    return next;
  }
  // Same Challenge, one more attempt on it only, progress untouched.
  model.phase = "challenge";
  model.attempts[model.index] += 1;
  model.pendingVariantId = null;
  expect(next.challengeIndex).toBe(state.challengeIndex);
  expect(next.solved).toBe(state.solved);
  expect(next.intensity).toBe(state.intensity);
  expectMatchesModel(next, model);
  return next;
}

/** Applies one action, asserting each resulting state against the model. */
function step(
  reducer: Reducer,
  state: GameState,
  model: Model,
  action: Action,
): GameState {
  switch (action.kind) {
    case "correct": {
      const next = reducer(state, {
        type: "ANSWER_CORRECT",
        index: state.challengeIndex,
      });
      if (model.phase !== "challenge") {
        // While scaring or complete, answers are no-ops (Req 7.5).
        expect(next).toBe(state);
        return next;
      }
      model.index += 1;
      model.solved += 1;
      model.phase = model.solved === state.total ? "complete" : "challenge";
      expect(next.challengeIndex).toBe(state.challengeIndex + 1);
      expect(next.solved).toBe(state.solved + 1);
      expect(next.intensity).toBe(state.intensity + 1);
      expectMatchesModel(next, model);
      return next;
    }
    case "incorrect": {
      const next = reducer(state, {
        type: "ANSWER_INCORRECT",
        index: state.challengeIndex,
        variantId: action.variantId,
      });
      if (model.phase !== "challenge") {
        // No second scare while one plays, none after completion (Req 7.5).
        expect(next).toBe(state);
        return next;
      }
      model.phase = "scaring";
      model.lastVariantId = action.variantId;
      model.pendingVariantId = action.variantId;
      expect(next.challengeIndex).toBe(state.challengeIndex);
      expect(next.solved).toBe(state.solved);
      expect(next.intensity).toBe(state.intensity);
      expectMatchesModel(next, model);
      return next;
    }
    case "retry":
      return stepRetry(reducer, state, model);
    case "dupRetry": {
      const afterFirst = stepRetry(reducer, state, model);
      const afterSecond = reducer(afterFirst, { type: "RETRY" });
      expect(afterSecond).toBe(afterFirst);
      return afterSecond;
    }
  }
}

/** The Property 3 checker, parameterized by reducer so a mutant can be run through it. */
function progressionProperty(reducer: Reducer) {
  return fc.property(
    totalArb,
    fc.array(actionArb, { maxLength: 60 }),
    (total, generated) => {
      const first = applyEvents(createInitialState(total), [
        { type: "START" },
        { type: "REACH_FIRST_CHALLENGE" },
      ]);
      const model: Model = {
        phase: "challenge",
        index: 0,
        solved: 0,
        attempts: new Array<number>(total).fill(0),
        lastVariantId: null,
        pendingVariantId: null,
      };
      expectMatchesModel(first, model);

      // A retry plus N correct answers always finishes the Run, so every run
      // checks the last-Challenge move to `complete` and the no-ops after it.
      const tail: Action[] = [
        { kind: "retry" },
        ...new Array<Action>(total).fill({ kind: "correct" }),
        { kind: "correct" },
        { kind: "incorrect", variantId: "the-dark" },
        { kind: "retry" },
      ];

      let state = first;
      for (const action of [...generated, ...tail]) {
        state = step(reducer, state, model, action);
      }
      expect(state.phase).toBe("complete");
      expect(state.challengeIndex).toBe(total);
      expect(state.solved).toBe(total);
      expect(state.intensity).toBe(total);
    },
  );
}

describe("answer and retry progression", () => {
  // Feature: mateklamar-horror-experience, Property 3: Answer and retry progression
  // **Validates: Requirements 20.2, 5.2, 5.3, 5.5, 5.13, 6.2, 6.4, 6.5, 6.8, 9.1**
  it("correct answers advance by exactly 1, incorrect answers scare without progress, and retries return to the same Challenge with one more attempt", () => {
    fc.assert(progressionProperty(transition), { numRuns: 100 });
  });

  it("detects a reducer mutated to count a retry against every Challenge", () => {
    const mutant: Reducer = (state, event) => {
      const next = transition(state, event);
      return event.type === "RETRY" && next !== state
        ? { ...next, attempts: state.attempts.map((count) => count + 1) }
        : next;
    };

    const details = fc.check(progressionProperty(mutant), { numRuns: 100 });

    expect(details.failed).toBe(true);
  });

  it("detects a reducer mutated so a duplicate retry returns a new object", () => {
    const mutant: Reducer = (state, event) => {
      const next = transition(state, event);
      return event.type === "RETRY" && next === state ? { ...next } : next;
    };

    const details = fc.check(progressionProperty(mutant), { numRuns: 100 });

    expect(details.failed).toBe(true);
  });
});
