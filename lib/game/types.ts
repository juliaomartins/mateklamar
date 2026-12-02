// Pure gameplay types for the Game_State_Machine (design.md "Data Models").
// This module imports nothing: no React, DOM, GSAP, audio, or catalog code.

export type Phase =
  "entrance" | "descent" | "challenge" | "scaring" | "complete" | "exited";

export interface GameState {
  readonly phase: Phase;
  /** N, the Challenge_Catalog length; never changes. */
  readonly total: number;
  /** 0..N, the current Challenge. */
  readonly challengeIndex: number;
  /** Invariant: solved === challengeIndex after every transition. */
  readonly solved: number;
  /** 0..N. Invariant: intensity === solved during a Run. */
  readonly intensity: number;
  /** Length N; retries per Challenge. */
  readonly attempts: readonly number[];
  /** Last Scare_Variant played this Run, for the no-repeat rule. */
  readonly lastVariantId: string | null;
  /** Variant to render while phase === "scaring". */
  readonly pendingVariantId: string | null;
}

// Events are plain data. Answer correctness and option existence are resolved
// against the catalog before dispatch, and the scare variant is chosen by the
// injected RNG before dispatch, so the reducer stays deterministic.
export type GameEvent =
  | { readonly type: "START" }
  | { readonly type: "REACH_FIRST_CHALLENGE" }
  | { readonly type: "ANSWER_CORRECT"; readonly index: number }
  | {
      readonly type: "ANSWER_INCORRECT";
      readonly index: number;
      readonly variantId: string;
    }
  | { readonly type: "RETRY" }
  | { readonly type: "EXIT" }
  | { readonly type: "RETURN_TO_ENTRANCE" }
  | { readonly type: "REPLAY" };
