import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";

import {
  createPreferenceStore,
  SOUND_PREFERENCE_KEY,
  type PreferenceStorage,
  type SoundPreference,
} from "@/lib/preference/store";

import { completeStateArb, reachableStateArb } from "./testing/arbitraries";
import { createInitialState, transition } from "./transition";
import type { GameState } from "./types";

/**
 * A reachable `exited` state: a generated Run, then EXIT from an active phase
 * (START first if the Run is still at the entrance). Valid by construction.
 */
function exitRun(state: GameState): GameState {
  if (state.phase === "exited") return state;
  const active =
    state.phase === "entrance" ? transition(state, { type: "START" }) : state;
  return transition(active, { type: "EXIT" });
}

const exitedStateArb: Arbitrary<GameState> = reachableStateArb.map(exitRun);

/**
 * Reachable states with the reset phases well represented: `complete` and
 * `exited` each get a third of the runs, and the rest are arbitrary reachable
 * states (every phase, mostly not `complete` or `exited`).
 */
const resetCaseStateArb: Arbitrary<GameState> = fc.oneof(
  completeStateArb,
  exitedStateArb,
  reachableStateArb,
);

const preferenceArb: Arbitrary<SoundPreference> = fc.constantFrom(
  "enabled",
  "disabled",
  "unset",
);

/**
 * The Sound_Preference lives in its own store (design.md "Sound_Preference
 * model"), and GameState has no preference field, so a game reset cannot
 * reach it. The property models that split directly: a real preference store
 * over in-memory storage is held alongside the game state, and must read the
 * same value, with the same stored entry, after the reset.
 */
function preferenceAlongside(preference: SoundPreference) {
  const entries = new Map<string, string>();
  const storage: PreferenceStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
  const store = createPreferenceStore(() => storage);
  if (preference !== "unset") store.set(preference);
  return {
    read: () => ({
      snapshot: store.getClientSnapshot(),
      stored: entries.get(SOUND_PREFERENCE_KEY) ?? null,
    }),
  };
}

describe("reset transitions", () => {
  // Feature: mateklamar-horror-experience, Property 5: Reset transitions reach a clean initial Run
  // **Validates: Requirements 9.8, 10.6, 11.8, 18.2, 20.4**
  //
  // REPLAY (Req 10.6, 9.8, 20.4) and RETURN_TO_ENTRANCE (Req 11.8) are the two
  // reset events. The recovery control of Req 18.2 resets to the same clean
  // entrance state, createInitialState(total), that RETURN_TO_ENTRANCE yields.
  it("REPLAY from complete and RETURN_TO_ENTRANCE from exited start a clean Run; elsewhere both are no-ops", () => {
    fc.assert(
      fc.property(resetCaseStateArb, preferenceArb, (state, preference) => {
        const { total } = state;
        const prefs = preferenceAlongside(preference);
        const before = prefs.read();

        const replayed = transition(state, { type: "REPLAY" });
        if (state.phase === "complete") {
          expect(replayed).toStrictEqual({
            phase: "challenge",
            total,
            challengeIndex: 0,
            solved: 0,
            intensity: 0,
            attempts: new Array<number>(total).fill(0),
            lastVariantId: null,
            pendingVariantId: null,
          });
        } else {
          expect(replayed).toBe(state);
        }

        const returned = transition(state, { type: "RETURN_TO_ENTRANCE" });
        if (state.phase === "exited") {
          expect(returned).toStrictEqual(createInitialState(total));
        } else {
          expect(returned).toBe(state);
        }

        expect(prefs.read()).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
});
