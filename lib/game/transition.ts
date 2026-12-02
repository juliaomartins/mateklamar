// The Game_State_Machine reducer (design.md "Transition table"). Pure: it
// imports no React, DOM, GSAP, audio, or catalog code, never mutates its
// input, and returns the input state itself for every no-op cell so the store
// can skip notifying subscribers.
import type { GameEvent, GameState } from "./types";

/**
 * Builds the `entrance` state for a catalog of `total` Challenges.
 * Throws a RangeError unless `total` is a positive integer.
 */
export function createInitialState(total: number): GameState {
  if (!Number.isInteger(total) || total < 1) {
    throw new RangeError(
      `createInitialState: total must be a positive integer, got ${total}`,
    );
  }
  return {
    phase: "entrance",
    total,
    challengeIndex: 0,
    solved: 0,
    intensity: 0,
    attempts: new Array<number>(total).fill(0),
    lastVariantId: null,
    pendingVariantId: null,
  };
}

/** "Reset fields" from the transition table, keeping `total`. */
function resetFields(state: GameState, phase: GameState["phase"]): GameState {
  return { ...createInitialState(state.total), phase };
}

function reachFirstChallenge(state: GameState): GameState {
  return {
    ...state,
    phase: "challenge",
    challengeIndex: 0,
    solved: 0,
    intensity: 0,
  };
}

export function transition(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "START":
      return state.phase === "entrance"
        ? { ...state, phase: "descent" }
        : state;

    case "REACH_FIRST_CHALLENGE":
      return state.phase === "descent" ? reachFirstChallenge(state) : state;

    case "ANSWER_CORRECT":
    case "ANSWER_INCORRECT": {
      // Req 5.14: answering the first Challenge during the descent first
      // enters the challenge phase, then processes the answer.
      if (state.phase === "descent" && event.index === 0) {
        return transition(reachFirstChallenge(state), event);
      }
      if (state.phase !== "challenge" || event.index !== state.challengeIndex) {
        return state;
      }
      if (event.type === "ANSWER_INCORRECT") {
        return {
          ...state,
          phase: "scaring",
          pendingVariantId: event.variantId,
          lastVariantId: event.variantId,
        };
      }
      const solved = state.solved + 1;
      if (solved === state.total) {
        return {
          ...state,
          phase: "complete",
          challengeIndex: state.total,
          solved: state.total,
          intensity: state.total,
        };
      }
      return {
        ...state,
        challengeIndex: state.challengeIndex + 1,
        solved,
        intensity: state.intensity + 1,
      };
    }

    case "RETRY": {
      if (state.phase !== "scaring") return state;
      const attempts = state.attempts.map((count, i) =>
        i === state.challengeIndex ? count + 1 : count,
      );
      return {
        ...state,
        phase: "challenge",
        attempts,
        pendingVariantId: null,
      };
    }

    case "EXIT":
      return state.phase === "entrance" || state.phase === "exited"
        ? state
        : { ...state, phase: "exited", pendingVariantId: null };

    case "RETURN_TO_ENTRANCE":
      return state.phase === "exited" ? resetFields(state, "entrance") : state;

    case "REPLAY":
      return state.phase === "complete"
        ? resetFields(state, "challenge")
        : state;

    default: {
      const unhandled: never = event;
      void unhandled;
      return state;
    }
  }
}
