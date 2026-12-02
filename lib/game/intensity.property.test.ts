import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { totalArb, withinRunEventStreamArb } from "./testing/arbitraries";
import { createInitialState, transition } from "./transition";
import type { GameEvent, GameState } from "./types";

type Reducer = (state: GameState, event: GameEvent) => GameState;

/**
 * The Property 4 checker, parameterized by reducer so a mutant can be run
 * through it. Plain comparisons that throw, not one `expect` per step, keep
 * the run fast under load.
 */
function monotonicityProperty(reducer: Reducer) {
  return fc.property(
    totalArb.chain((total) =>
      withinRunEventStreamArb(total, { maxLength: 200 }).map((events) => ({
        total,
        events,
      })),
    ),
    ({ total, events }) => {
      let state = createInitialState(total);
      for (const event of events) {
        const next = reducer(state, event);
        if (next.intensity < state.intensity) {
          throw new Error(
            `intensity fell ${state.intensity} -> ${next.intensity} on ${JSON.stringify(event)} from ${JSON.stringify(state)}`,
          );
        }
        if (next.intensity > total) {
          throw new Error(
            `intensity ${next.intensity} exceeds total ${total} after ${JSON.stringify(event)}`,
          );
        }
        state = next;
      }
    },
  );
}

describe("intensity", () => {
  // Feature: mateklamar-horror-experience, Property 4: Intensity is monotonic within a Run
  // **Validates: Requirements 9.1, 9.2**
  //
  // "Within a Run" excludes REPLAY and RETURN_TO_ENTRANCE. GameEvent has no
  // recovery-reset event (the Req 18.2 recovery control resets outside the
  // reducer), so there is nothing further to exclude.
  it("never decreases and never exceeds total across an event stream with no reset", () => {
    fc.assert(monotonicityProperty(transition), { numRuns: 100 });
  });

  it("detects a reducer mutated to decrement intensity on RETRY", () => {
    const mutant: Reducer = (state, event) => {
      const next = transition(state, event);
      return event.type === "RETRY" && next !== state && next.intensity > 0
        ? { ...next, intensity: next.intensity - 1 }
        : next;
    };

    const details = fc.check(monotonicityProperty(mutant), { numRuns: 100 });

    expect(details.failed).toBe(true);
  });
});
