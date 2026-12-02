/**
 * Challenge_Catalog types. Pure data shapes with no runtime code, so this
 * module sits in the content layer and imports nothing.
 */

/** One Answer_Option. `id` and `label` are unique within their Challenge. */
export interface AnswerOption {
  id: string;
  label: string;
}

/** Per-Challenge background tint and accent emphasis (Design System palette). */
export type PaletteShiftToken =
  "bg-door" | "bg-whisper" | "bg-visitor" | "bg-warning" | "bg-final";

/** Display-heading SVG displacement profile. */
export type DistortionToken =
  | "low-slow-warp"
  | "horizontal-shear-jitter"
  | "vertical-stretch"
  | "heavy-displacement"
  | "max-displacement";

/** Which Audio_Manager ambient bed a Challenge selects. */
export type AmbientLayerId =
  | "drone-low"
  | "whisper-bed"
  | "heartbeat-pulse"
  | "alarm-drone"
  | "choir-void";

/** Entrance transition for a Challenge section. */
export type TransitionToken =
  | "doors-part-wipe"
  | "lateral-parallax-drift"
  | "slow-push-in-zoom"
  | "hard-cut-grain-surge"
  | "iris-reveal";

export interface ChallengePersonality {
  paletteShift: PaletteShiftToken;
  typographyDistortion: DistortionToken;
  ambientLayer: AmbientLayerId;
  transitionStyle: TransitionToken;
}

/**
 * Exactly 3 or 4 Answer_Options. A tuple, so a Challenge with any other count
 * fails the TypeScript type check (Req 19.8).
 */
export type AnswerOptions =
  | readonly [AnswerOption, AnswerOption, AnswerOption]
  | readonly [AnswerOption, AnswerOption, AnswerOption, AnswerOption];

export interface Challenge {
  /** Unique across the catalog, non-empty. */
  id: string;
  /** 1–60 characters. */
  title: string;
  /** 1–600 characters. */
  scenario: string;
  /** 1–200 characters. */
  question: string;
  options: AnswerOptions;
  /** Must match exactly one option id. */
  correctOptionId: string;
  personality: ChallengePersonality;
}

/**
 * A Challenge whose option count is not enforced by the type system. This is
 * the input type of `validateCatalog`, so the runtime check can also cover
 * catalogs built outside the `Challenge` type. Every `Challenge` is assignable
 * to it.
 */
export type UncheckedChallenge = Omit<Challenge, "options"> & {
  options: readonly AnswerOption[];
};

/** Result of classifying a selected option against a Challenge. */
export type AnswerResolution = "correct" | "incorrect" | "invalid";
