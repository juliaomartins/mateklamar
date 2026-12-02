// Shared fast-check arbitraries for Game_State_Machine property tests
// (Properties 1, 3, 4, 5, and the Scroll_Gate property). Pure: imports only
// fast-check and the gameplay core.
import fc, { type Arbitrary } from "fast-check";

import { createInitialState, transition } from "../transition";
import type { GameEvent, GameState, Phase } from "../types";

export const PHASES: readonly Phase[] = [
  "entrance",
  "descent",
  "challenge",
  "scaring",
  "complete",
  "exited",
];

/** N, the Challenge count; the catalog holds 4 or 5 Challenges. */
export const totalArb: Arbitrary<number> = fc.integer({ min: 4, max: 5 });

/** A small set so the no-repeat bookkeeping sees repeats and changes. */
export const variantIdArb: Arbitrary<string> = fc.constantFrom(
  "revenant-face",
  "glitch-silhouette",
  "the-dark",
);

/** Every Game_Event kind except the two Run resets, valid or not. */
function withinRunEventArbs(total: number): Arbitrary<GameEvent>[] {
  const index = fc.integer({ min: -1, max: total + 1 });
  return [
    fc.constant<GameEvent>({ type: "START" }),
    fc.constant<GameEvent>({ type: "REACH_FIRST_CHALLENGE" }),
    index.map<GameEvent>((i) => ({ type: "ANSWER_CORRECT", index: i })),
    fc.tuple(index, variantIdArb).map<GameEvent>(([i, variantId]) => ({
      type: "ANSWER_INCORRECT",
      index: i,
      variantId,
    })),
    fc.constant<GameEvent>({ type: "RETRY" }),
    fc.constant<GameEvent>({ type: "EXIT" }),
  ];
}

/**
 * Any Game_Event, valid or not: indices run from -1 to total + 1 so
 * out-of-range answers occur, and every event type can land in any phase.
 */
export function eventArb(total: number): Arbitrary<GameEvent> {
  return fc.oneof(
    ...withinRunEventArbs(total),
    fc.constant<GameEvent>({ type: "RETURN_TO_ENTRANCE" }),
    fc.constant<GameEvent>({ type: "REPLAY" }),
  );
}

/**
 * Any Game_Event except the Run resets `REPLAY` and `RETURN_TO_ENTRANCE`,
 * built from the allowed kinds rather than filtered. GameEvent has no
 * separate recovery-reset event: the Req 18.2 recovery control resets outside
 * the reducer, so excluding these two covers every reset.
 */
export function withinRunEventArb(total: number): Arbitrary<GameEvent> {
  return fc.oneof(...withinRunEventArbs(total));
}

/** One generation step: either a progress-biased event or an arbitrary one. */
type Step =
  | {
      readonly kind: "guided";
      readonly pick: number;
      readonly variantId: string;
    }
  | { readonly kind: "random"; readonly event: GameEvent };

/**
 * The progress-biased event for `state`. `pick` (0..99) chooses between the
 * valid moves of the phase, weighted toward finishing the Run.
 */
export function guidedEvent(
  state: GameState,
  pick: number,
  variantId: string,
): GameEvent {
  const index = state.challengeIndex;
  switch (state.phase) {
    case "entrance":
      return { type: "START" };
    case "descent":
      // Answering the first Challenge during the descent is valid (Req 5.14).
      if (pick < 70) return { type: "REACH_FIRST_CHALLENGE" };
      return pick < 85
        ? { type: "ANSWER_CORRECT", index: 0 }
        : { type: "ANSWER_INCORRECT", index: 0, variantId };
    case "challenge":
      if (pick < 65) return { type: "ANSWER_CORRECT", index };
      if (pick < 95) return { type: "ANSWER_INCORRECT", index, variantId };
      return { type: "EXIT" };
    case "scaring":
      return pick < 85 ? { type: "RETRY" } : { type: "EXIT" };
    case "complete":
      return pick < 60 ? { type: "REPLAY" } : { type: "EXIT" };
    case "exited":
      return { type: "RETURN_TO_ENTRANCE" };
  }
}

/**
 * `guidedEvent` without the Run resets: `complete` and `exited` have no
 * in-Run progress, so they get EXIT (valid from `complete`, a no-op from
 * `exited`).
 */
export function guidedWithinRunEvent(
  state: GameState,
  pick: number,
  variantId: string,
): GameEvent {
  return state.phase === "complete" || state.phase === "exited"
    ? { type: "EXIT" }
    : guidedEvent(state, pick, variantId);
}

type Guide = (state: GameState, pick: number, variantId: string) => GameEvent;

function stepArb(randomEventArb: Arbitrary<GameEvent>): Arbitrary<Step> {
  return fc.oneof(
    {
      weight: 3,
      arbitrary: fc
        .tuple(fc.integer({ min: 0, max: 99 }), variantIdArb)
        .map<Step>(([pick, variantId]) => ({
          kind: "guided",
          pick,
          variantId,
        })),
    },
    {
      weight: 1,
      arbitrary: randomEventArb.map<Step>((event) => ({
        kind: "random",
        event,
      })),
    },
  );
}

function streamArb(
  total: number,
  maxLength: number,
  guide: Guide,
  randomEventArb: Arbitrary<GameEvent>,
): Arbitrary<readonly GameEvent[]> {
  return fc
    .array(stepArb(randomEventArb), { maxLength, size: "max" })
    .map((steps) => {
      let state = createInitialState(total);
      return steps.map((step) => {
        const event =
          step.kind === "guided"
            ? guide(state, step.pick, step.variantId)
            : step.event;
        state = transition(state, event);
        return event;
      });
    });
}

/**
 * Event streams of 0..maxLength events from the `entrance` state. About three
 * in four events are valid progress for the current phase (tracked by
 * replaying the stream through `transition`); the rest are arbitrary, so
 * no-op cells are exercised too.
 */
export function eventStreamArb(
  total: number,
  { maxLength = 200 }: { maxLength?: number } = {},
): Arbitrary<readonly GameEvent[]> {
  return streamArb(total, maxLength, guidedEvent, eventArb(total));
}

/**
 * Like `eventStreamArb`, but one Run only: no event in the stream is
 * `REPLAY` or `RETURN_TO_ENTRANCE`, by construction.
 */
export function withinRunEventStreamArb(
  total: number,
  { maxLength = 200 }: { maxLength?: number } = {},
): Arbitrary<readonly GameEvent[]> {
  return streamArb(
    total,
    maxLength,
    guidedWithinRunEvent,
    withinRunEventArb(total),
  );
}

/** Folds events through a reducer (the real `transition` by default). */
export function applyEvents(
  state: GameState,
  events: readonly GameEvent[],
  reducer: (s: GameState, e: GameEvent) => GameState = transition,
): GameState {
  return events.reduce(reducer, state);
}

/** A reachable state for a given N: a generated stream applied to `entrance`. */
export function reachableStateForArb(total: number): Arbitrary<GameState> {
  return eventStreamArb(total).map((events) =>
    applyEvents(createInitialState(total), events),
  );
}

/** A reachable state for N in the catalog range. */
export const reachableStateArb: Arbitrary<GameState> =
  totalArb.chain(reachableStateForArb);

/** Drives any state to `complete` with valid events only. */
export function finishRun(state: GameState): GameState {
  let current = state;
  while (current.phase !== "complete") {
    current = transition(current, guidedEvent(current, 0, "the-dark"));
  }
  return current;
}

/** A reachable `complete` state, built by finishing a generated Run. */
export const completeStateArb: Arbitrary<GameState> =
  reachableStateArb.map(finishRun);

/**
 * True when the design.md transition table has no cell for `event` in the
 * state's phase (or the answer index guard fails), so `transition` must
 * return the input state unchanged.
 */
export function isNoOpEvent(state: GameState, event: GameEvent): boolean {
  switch (event.type) {
    case "START":
      return state.phase !== "entrance";
    case "REACH_FIRST_CHALLENGE":
      return state.phase !== "descent";
    case "ANSWER_CORRECT":
    case "ANSWER_INCORRECT":
      if (state.phase === "descent") return event.index !== 0;
      return (
        state.phase !== "challenge" || event.index !== state.challengeIndex
      );
    case "RETRY":
      return state.phase !== "scaring";
    case "EXIT":
      return state.phase === "entrance" || state.phase === "exited";
    case "RETURN_TO_ENTRANCE":
      return state.phase !== "exited";
    case "REPLAY":
      return state.phase !== "complete";
  }
}
