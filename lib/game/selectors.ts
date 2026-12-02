// Pure selectors over GameState. Each returns a primitive, or an object that
// is memoized per state identity, so `useSyncExternalStore` sees a stable
// snapshot and never loops or tears.
import type { GameState, Phase } from "./types";

export interface Progress {
  readonly solved: number;
  readonly total: number;
}

export const selectPhase = (state: GameState): Phase => state.phase;

export const selectSolved = (state: GameState): number => state.solved;

export const selectTotal = (state: GameState): number => state.total;

export const selectIntensity = (state: GameState): number => state.intensity;

export const selectPendingVariantId = (state: GameState): string | null =>
  state.pendingVariantId;

const progressCache = new WeakMap<GameState, Progress>();

/**
 * "Solved X of N" for the Progress_Indicator. Memoized per state identity;
 * components that must skip re-renders when only other fields change should
 * select `selectSolved` and `selectTotal` separately.
 */
export function selectProgress(state: GameState): Progress {
  let progress = progressCache.get(state);
  if (!progress) {
    progress = Object.freeze({ solved: state.solved, total: state.total });
    progressCache.set(state, progress);
  }
  return progress;
}
