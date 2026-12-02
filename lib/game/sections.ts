// Scroll_Gate derivation (design.md "Scroll_Gate rendering rule"). Pure: it
// reads only GameState, so it is catalog-driven through `state.total` and
// imports no React, DOM, GSAP, audio, or catalog code.
//
// | Phase                | deriveSections(state)                                   | hasSealedPassage |
// | -------------------- | ------------------------------------------------------- | ---------------- |
// | entrance             | entrance                                                | true             |
// | descent              | entrance, descent, challenge-0                          | true             |
// | challenge / scaring  | entrance, descent, challenge-0 .. challenge-<index>     | true             |
// | complete             | entrance, descent, challenge-0 .. challenge-<N-1>, final| false            |
// | exited               | (none; ExitState renders on its own)                    | false            |
//
// Every section not listed is locked: it is never rendered, so it is absent
// from the DOM, the accessibility tree, and the Tab order (Req 2.11, 3.7, 5.8,
// 15.11).
import type { GameState } from "./types";

/** A Challenge section id; the number is the 0-based catalog index. */
export type ChallengeSectionId = `challenge-${number}`;

export type SectionId = "entrance" | "descent" | ChallengeSectionId | "final";

export function challengeSectionId(index: number): ChallengeSectionId {
  return `challenge-${index}`;
}

/** The catalog index of a Challenge section id, or `null` for other sections. */
export function challengeIndexOf(id: SectionId): number | null {
  if (!id.startsWith("challenge-")) return null;
  const index = Number(id.slice("challenge-".length));
  return Number.isInteger(index) && index >= 0 ? index : null;
}

/** Challenge ids `0..last` inclusive, clamped to the catalog (`total`). */
function challengesThrough(last: number, total: number): ChallengeSectionId[] {
  const count = Math.max(0, Math.min(last, total - 1) + 1);
  return Array.from({ length: count }, (_, i) => challengeSectionId(i));
}

/** The fields the gate reads. A full GameState satisfies it. */
export type GateState = Pick<GameState, "phase" | "total" | "challengeIndex">;

/**
 * The sections the Scroll_Gate renders, top to bottom. In `challenge` and
 * `scaring` the list ends at the current unsolved Challenge
 * (`challengeIndex`, which equals `solved` by the reducer's invariant).
 * Indices are clamped to `0..total - 1`, so no id ever points past the
 * catalog.
 */
export function deriveSections(state: GateState): readonly SectionId[] {
  switch (state.phase) {
    case "entrance":
      return ["entrance"];
    case "descent":
      return ["entrance", "descent", ...challengesThrough(0, state.total)];
    case "challenge":
    case "scaring":
      return [
        "entrance",
        "descent",
        ...challengesThrough(state.challengeIndex, state.total),
      ];
    case "complete":
      return [
        "entrance",
        "descent",
        ...challengesThrough(state.total - 1, state.total),
        "final",
      ];
    case "exited":
      return [];
  }
}

/**
 * True when the decorative sealed passage caps the page: every phase in which
 * something is still locked. `complete` has nothing left to lock, and
 * `exited` renders only the exit screen.
 */
export function hasSealedPassage(state: Pick<GameState, "phase">): boolean {
  return state.phase !== "complete" && state.phase !== "exited";
}
