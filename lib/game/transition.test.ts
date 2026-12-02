import { describe, expect, it } from "vitest";
import { createInitialState, transition } from "./transition";
import type { GameEvent, GameState } from "./types";

// Deep-freezes a state so any mutation inside `transition` throws in strict
// mode (ES modules are strict), proving the reducer never mutates its input.
function frozen(state: GameState): GameState {
  Object.freeze(state.attempts);
  return Object.freeze(state);
}

function stateWith(overrides: Partial<GameState>, total = 4): GameState {
  return frozen({ ...createInitialState(total), ...overrides });
}

function run(state: GameState, events: readonly GameEvent[]): GameState {
  return events.reduce((s, e) => transition(frozen(s), e), state);
}

const ANSWER_EVENTS: readonly GameEvent[] = [
  { type: "ANSWER_CORRECT", index: 0 },
  { type: "ANSWER_INCORRECT", index: 0, variantId: "face" },
];

describe("createInitialState", () => {
  it("builds an entrance state with N zeroed attempts and no variants", () => {
    expect(createInitialState(5)).toEqual({
      phase: "entrance",
      total: 5,
      challengeIndex: 0,
      solved: 0,
      intensity: 0,
      attempts: [0, 0, 0, 0, 0],
      lastVariantId: null,
      pendingVariantId: null,
    });
  });

  it.each([0, -1, 2.5, Number.NaN])("rejects an invalid total of %s", (n) => {
    expect(() => createInitialState(n)).toThrow(RangeError);
  });
});

describe("transition table rows", () => {
  it("entrance + START -> descent with no other change (Req 2.10)", () => {
    const state = stateWith({});
    expect(transition(state, { type: "START" })).toEqual({
      ...state,
      phase: "descent",
    });
  });

  it("descent + REACH_FIRST_CHALLENGE -> challenge(0) with solved and intensity 0", () => {
    const state = stateWith({ phase: "descent" });
    expect(transition(state, { type: "REACH_FIRST_CHALLENGE" })).toEqual({
      ...state,
      phase: "challenge",
      challengeIndex: 0,
      solved: 0,
      intensity: 0,
    });
  });

  it("descent + ANSWER_CORRECT(0) enters challenge(0) and then solves it (Req 5.14)", () => {
    const state = stateWith({ phase: "descent" });
    expect(transition(state, { type: "ANSWER_CORRECT", index: 0 })).toEqual({
      ...state,
      phase: "challenge",
      challengeIndex: 1,
      solved: 1,
      intensity: 1,
    });
  });

  it("descent + ANSWER_INCORRECT(0) enters challenge(0) and then scares (Req 5.14)", () => {
    const state = stateWith({ phase: "descent" });
    expect(
      transition(state, {
        type: "ANSWER_INCORRECT",
        index: 0,
        variantId: "glitch",
      }),
    ).toEqual({
      ...state,
      phase: "scaring",
      pendingVariantId: "glitch",
      lastVariantId: "glitch",
    });
  });

  it("challenge + ANSWER_CORRECT (not last) stays in challenge and advances by 1 (Req 5.2, 5.3)", () => {
    const state = stateWith({
      phase: "challenge",
      challengeIndex: 1,
      solved: 1,
      intensity: 1,
      attempts: [2, 0, 0, 0],
    });
    expect(transition(state, { type: "ANSWER_CORRECT", index: 1 })).toEqual({
      ...state,
      challengeIndex: 2,
      solved: 2,
      intensity: 2,
    });
  });

  it("challenge + ANSWER_CORRECT (last) -> complete with everything equal to N (Req 5.13)", () => {
    const state = stateWith({
      phase: "challenge",
      challengeIndex: 3,
      solved: 3,
      intensity: 3,
    });
    expect(transition(state, { type: "ANSWER_CORRECT", index: 3 })).toEqual({
      ...state,
      phase: "complete",
      challengeIndex: 4,
      solved: 4,
      intensity: 4,
    });
  });

  it("challenge + ANSWER_INCORRECT -> scaring, keeping index, solved, and intensity (Req 5.5)", () => {
    const state = stateWith({
      phase: "challenge",
      challengeIndex: 2,
      solved: 2,
      intensity: 2,
      lastVariantId: "zoom",
    });
    expect(
      transition(state, {
        type: "ANSWER_INCORRECT",
        index: 2,
        variantId: "blackout",
      }),
    ).toEqual({
      ...state,
      phase: "scaring",
      pendingVariantId: "blackout",
      lastVariantId: "blackout",
    });
  });

  it("scaring + RETRY -> challenge at the same index, incrementing only that attempt count (Req 6.2)", () => {
    const state = stateWith({
      phase: "scaring",
      challengeIndex: 2,
      solved: 2,
      intensity: 2,
      attempts: [1, 0, 3, 0],
      lastVariantId: "entity",
      pendingVariantId: "entity",
    });
    expect(transition(state, { type: "RETRY" })).toEqual({
      ...state,
      phase: "challenge",
      attempts: [1, 0, 4, 0],
      pendingVariantId: null,
    });
  });

  it.each(["descent", "challenge", "scaring", "complete"] as const)(
    "%s + EXIT -> exited, preserving progress and clearing the pending variant",
    (phase) => {
      const state = stateWith({
        phase,
        challengeIndex: 1,
        solved: 1,
        intensity: 1,
        attempts: [1, 0, 0, 0],
        lastVariantId: "face",
        pendingVariantId: phase === "scaring" ? "face" : null,
      });
      expect(transition(state, { type: "EXIT" })).toEqual({
        ...state,
        phase: "exited",
        pendingVariantId: null,
      });
    },
  );

  it("exited + RETURN_TO_ENTRANCE -> entrance with reset fields (Req 11.3)", () => {
    const state = stateWith({
      phase: "exited",
      challengeIndex: 2,
      solved: 2,
      intensity: 2,
      attempts: [1, 2, 0, 0],
      lastVariantId: "face",
    });
    expect(transition(state, { type: "RETURN_TO_ENTRANCE" })).toEqual(
      createInitialState(4),
    );
  });

  it("complete + REPLAY -> challenge(0) with reset fields (Req 10)", () => {
    const state = stateWith({
      phase: "complete",
      challengeIndex: 4,
      solved: 4,
      intensity: 4,
      attempts: [0, 1, 2, 3],
      lastVariantId: "zoom",
    });
    expect(transition(state, { type: "REPLAY" })).toEqual({
      ...createInitialState(4),
      phase: "challenge",
    });
  });
});

describe("no-op cells return the input state unchanged", () => {
  it.each(ANSWER_EVENTS)(
    "ignores $type while scaring (Req 5.6, 7.5)",
    (event) => {
      const state = stateWith({
        phase: "scaring",
        lastVariantId: "face",
        pendingVariantId: "face",
      });
      expect(transition(state, event)).toBe(state);
    },
  );

  it.each(["entrance", "complete", "exited"] as const)(
    "ignores answers while %s (Req 5.11)",
    (phase) => {
      const state = stateWith({ phase });
      for (const event of ANSWER_EVENTS) {
        expect(transition(state, event)).toBe(state);
      }
    },
  );

  it("ignores answers whose index is not the current challenge (Req 5.7, 5.11)", () => {
    const state = stateWith({
      phase: "challenge",
      challengeIndex: 2,
      solved: 2,
      intensity: 2,
    });
    expect(transition(state, { type: "ANSWER_CORRECT", index: 1 })).toBe(state);
    expect(transition(state, { type: "ANSWER_CORRECT", index: 3 })).toBe(state);
    expect(
      transition(state, { type: "ANSWER_INCORRECT", index: 0, variantId: "x" }),
    ).toBe(state);
  });

  it("ignores descent answers for any challenge other than the first", () => {
    const state = stateWith({ phase: "descent" });
    expect(transition(state, { type: "ANSWER_CORRECT", index: 1 })).toBe(state);
    expect(
      transition(state, { type: "ANSWER_INCORRECT", index: 2, variantId: "x" }),
    ).toBe(state);
  });

  it.each(["entrance", "descent", "challenge", "scaring", "exited"] as const)(
    "ignores REPLAY while %s",
    (phase) => {
      const state = stateWith({ phase });
      expect(transition(state, { type: "REPLAY" })).toBe(state);
    },
  );

  it.each(["entrance", "descent", "challenge", "scaring", "complete"] as const)(
    "ignores RETURN_TO_ENTRANCE while %s",
    (phase) => {
      const state = stateWith({ phase });
      expect(transition(state, { type: "RETURN_TO_ENTRANCE" })).toBe(state);
    },
  );

  it("ignores a second START once the descent has begun (Req 2.10)", () => {
    const descent = transition(stateWith({}), { type: "START" });
    expect(transition(frozen(descent), { type: "START" })).toBe(descent);
  });

  it("ignores EXIT while in entrance or already exited", () => {
    for (const phase of ["entrance", "exited"] as const) {
      const state = stateWith({ phase });
      expect(transition(state, { type: "EXIT" })).toBe(state);
    }
  });

  it("processes only the first of duplicate RETRY events (Req 6.8)", () => {
    const scaring = stateWith({
      phase: "scaring",
      lastVariantId: "face",
      pendingVariantId: "face",
    });
    const once = transition(scaring, { type: "RETRY" });
    const twice = transition(frozen(once), { type: "RETRY" });
    expect(twice).toBe(once);
    expect(twice.attempts).toEqual([1, 0, 0, 0]);
    expect(twice.phase).toBe("challenge");
  });

  it("processes only the first of duplicate EXIT events", () => {
    const scaring = stateWith({ phase: "scaring", pendingVariantId: "face" });
    const once = transition(scaring, { type: "EXIT" });
    expect(transition(frozen(once), { type: "EXIT" })).toBe(once);
  });

  it("ignores REACH_FIRST_CHALLENGE outside descent and RETRY outside scaring", () => {
    for (const phase of ["entrance", "challenge", "complete"] as const) {
      const state = stateWith({ phase });
      expect(transition(state, { type: "REACH_FIRST_CHALLENGE" })).toBe(state);
      expect(transition(state, { type: "RETRY" })).toBe(state);
    }
  });
});

describe("full run", () => {
  it("plays a complete run with one scare and keeps solved === challengeIndex === intensity", () => {
    const end = run(createInitialState(4), [
      { type: "START" },
      { type: "REACH_FIRST_CHALLENGE" },
      { type: "ANSWER_CORRECT", index: 0 },
      { type: "ANSWER_INCORRECT", index: 1, variantId: "face" },
      { type: "RETRY" },
      { type: "ANSWER_CORRECT", index: 1 },
      { type: "ANSWER_CORRECT", index: 2 },
      { type: "ANSWER_CORRECT", index: 3 },
    ]);
    expect(end).toEqual({
      phase: "complete",
      total: 4,
      challengeIndex: 4,
      solved: 4,
      intensity: 4,
      attempts: [0, 1, 0, 0],
      lastVariantId: "face",
      pendingVariantId: null,
    });
  });
});
