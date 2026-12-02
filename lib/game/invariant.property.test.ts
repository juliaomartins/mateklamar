import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  applyEvents,
  eventStreamArb,
  isNoOpEvent,
  totalArb,
  PHASES,
} from "./testing/arbitraries";
import { createInitialState, transition } from "./transition";
import type { GameEvent, GameState } from "./types";

type Reducer = (state: GameState, event: GameEvent) => GameState;

/** Freezes a state and its attempts array so any mutation throws (ES modules are strict). */
function deepFreeze(state: GameState): GameState {
  Object.freeze(state.attempts);
  return Object.freeze(state);
}

/**
 * Returns the first broken soundness rule, or null. Plain comparisons instead
 * of one `expect` per field: about 100k `expect` calls per run made this test
 * exceed the 5000 ms timeout under CPU load (docs/manual-checks.md, Checkpoint 5).
 */
function soundnessViolation(state: GameState, total: number): string | null {
  if (!PHASES.includes(state.phase)) return `unknown phase ${state.phase}`;
  if (state.total !== total) return `total ${state.total} !== ${total}`;
  if (state.solved !== state.challengeIndex) {
    return `solved ${state.solved} !== challengeIndex ${state.challengeIndex}`;
  }
  if (state.challengeIndex < 0 || state.challengeIndex > total) {
    return `challengeIndex ${state.challengeIndex} outside 0..${total}`;
  }
  if (state.intensity !== state.solved) {
    return `intensity ${state.intensity} !== solved ${state.solved}`;
  }
  if (state.attempts.length !== total) {
    return `attempts length ${state.attempts.length} !== ${total}`;
  }
  if (!state.attempts.every((count) => Number.isInteger(count) && count >= 0)) {
    return `attempts ${JSON.stringify(state.attempts)} not all non-negative integers`;
  }
  return null;
}

function assertSound(state: GameState, total: number): void {
  const violation = soundnessViolation(state, total);
  if (violation !== null) {
    throw new Error(`${violation} in ${JSON.stringify(state)}`);
  }
}

/** The Property 1 checker, parameterized by reducer so a mutant can be run through it. */
function soundnessProperty(reducer: Reducer) {
  return fc.property(
    totalArb.chain((total) =>
      eventStreamArb(total, { maxLength: 200 }).map((events) => ({
        total,
        events,
      })),
    ),
    ({ total, events }) => {
      let state = createInitialState(total);
      assertSound(state, total);
      for (const event of events) {
        const input = deepFreeze(state);
        const next = reducer(input, event);
        assertSound(next, total);
        // A no-op must return the same object, so it is also deep-equal to
        // the input and the store skips notifying.
        if (isNoOpEvent(input, event) && next !== input) {
          throw new Error(
            `no-op ${JSON.stringify(event)} returned a new state from ${JSON.stringify(input)}`,
          );
        }
        state = next;
      }
    },
  );
}

describe("transition invariants", () => {
  // Feature: mateklamar-horror-experience, Property 1: Reducer soundness over arbitrary event streams
  // **Validates: Requirements 20.1, 5.9, 5.11, 7.5, 11.7, 19.5**
  it("keeps solved, challengeIndex, intensity, and attempts sound after every event, and invalid events are no-ops", () => {
    fc.assert(soundnessProperty(transition), { numRuns: 100 });
  });

  it("detects a reducer mutated to skip the first solved increment", () => {
    const mutant: Reducer = (state, event) => {
      const next = transition(state, event);
      const firstSolve =
        event.type === "ANSWER_CORRECT" &&
        state.solved === 0 &&
        next.solved === 1;
      return firstSolve ? { ...next, solved: 0 } : next;
    };

    const details = fc.check(soundnessProperty(mutant), { numRuns: 100 });

    expect(details.failed).toBe(true);
  });

  it("applyEvents folds a stream through the reducer", () => {
    const state = applyEvents(createInitialState(4), [
      { type: "START" },
      { type: "REACH_FIRST_CHALLENGE" },
      { type: "ANSWER_CORRECT", index: 0 },
    ]);

    expect(state).toMatchObject({ phase: "challenge", solved: 1 });
  });
});
