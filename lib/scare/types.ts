/**
 * Scare_Engine contracts (design.md "Scare registry and selection types").
 *
 * Type-only module: it declares no values, so importing it pulls no code into
 * any layer. `ScareContext.root` names the DOM `HTMLElement` type only; the
 * element itself is supplied by the overlay at play time.
 */
import type { LuminanceKeyframe } from "@/lib/safety/luminance";

/** A random source returning values in [0, 1), like `Math.random`. */
export type Rng = () => number;

/** What the engine hands a variant when its main sequence starts. */
export interface ScareContext {
  /** Overlay container, already focus-trapped. */
  readonly root: HTMLElement;
  /** Current Intensity_Level, 0..N. */
  readonly intensity: number;
  readonly reducedMotion: boolean;
  readonly soundEnabled: boolean;
  /** Asks the Audio_Manager, through the controller, for this variant's stinger. */
  requestCue(variantId: string): void;
  /** Tells the engine the main sequence ended so it can show the retry control. */
  onMainSequenceEnd(): void;
}

/** Releases every timer, timeline, and audio node a running scare created. */
export interface ScareHandle {
  stop(): void;
}

/** One self-registering jump scare. */
export interface ScareVariant {
  /** Unique across the registry. */
  readonly id: string;
  /** Idle-time asset build; resolves when ready, rejects on failure. */
  prepare(): Promise<void>;
  readonly assetsReady: boolean;
  /** Starts the main sequence and returns its teardown handle. */
  play(ctx: ScareContext): ScareHandle;
  /** The keyframes that drive the animation and are checked for flash safety. */
  luminanceTrack(
    intensity: number,
    reducedMotion: boolean,
  ): LuminanceKeyframe[];
}
