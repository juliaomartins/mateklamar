// External game store (design.md "Store and selectors"). It wraps the pure
// `transition` reducer and notifies subscribers only when the state identity
// changes, so a no-op event causes zero re-renders (Req 17.4). Pure: no React,
// DOM, GSAP, or audio code.
import { createInitialState, transition } from "./transition";
import type { GameEvent, GameState } from "./types";

export interface GameStore {
  getState(): GameState;
  /**
   * The `entrance` state the store was created with. It is created once and
   * never replaced, so it is a stable server snapshot for hydration.
   */
  getInitialState(): GameState;
  /** Applies `transition`; notifies subscribers only if the state changed. */
  dispatch(event: GameEvent): void;
  /** Registers a listener and returns an idempotent unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/**
 * Creates a store for a catalog of `total` Challenges. Throws a RangeError
 * unless `total` is a positive integer. The returned methods are closures, so
 * they stay correct when passed around detached from the store object.
 */
export function createGameStore(total: number): GameStore {
  const initialState = createInitialState(total);
  let state = initialState;
  const listeners = new Set<() => void>();

  return {
    getState: () => state,
    getInitialState: () => initialState,
    dispatch(event) {
      const next = transition(state, event);
      if (next === state) return;
      state = next;
      // Iterate over a copy so a listener that unsubscribes (or subscribes)
      // during notification does not change who hears this update.
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
