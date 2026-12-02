import { useSyncExternalStore } from "react";
import type { GameStore } from "@/lib/game/store";
import type { GameState } from "@/lib/game/types";

/**
 * Subscribes a component to one slice of the game store.
 *
 * The store is passed as an argument for now. Task 7.1 adds
 * `ExperienceContext`, which can wrap this hook to read the store from
 * context instead.
 *
 * `select` must return a primitive, or an object memoized per state identity
 * (as `selectProgress` does). A selector that builds a new object on every
 * call makes `useSyncExternalStore` re-render forever.
 *
 * The server snapshot is the store's cached initial `entrance` state, so the
 * prerendered shell and the first client render always agree.
 */
export function useGameSelector<T>(
  store: GameStore,
  select: (state: GameState) => T,
): T {
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.getState()),
    () => select(store.getInitialState()),
  );
}
