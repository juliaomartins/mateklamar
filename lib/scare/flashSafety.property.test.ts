/**
 * Property 7: every registered Scare_Variant is flash-safe at every
 * Intensity_Level in both motion modes, and its reduced-motion timeline is a
 * 300–1000 ms reveal that moves nothing.
 *
 * Real code throughout: the variants self-register through
 * `@/lib/scare/variants`, tracks go through the real analyzer in
 * `@/lib/safety/luminance`, and each reduced-motion case plays the variant
 * with real GSAP in jsdom. The timeline the toolkit builds is captured with a
 * call-through spy on `gsap.timeline` (every variant builds its main sequence
 * through `buildScareTimeline`, which calls it first) and paused at once, so
 * nothing waits on the ticker.
 *
 * Per-iteration checks return a violation message instead of calling
 * `expect`, which keeps the property cheap and lets the mutation test below
 * feed the same predicate a track with an extra Flash.
 */
import fc from "fast-check";
import gsap from "gsap";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import {
  MAX_FLASHES_PER_SECOND,
  MAX_RED_FRACTION,
  maxFlashesPerSecond,
  maxRedFraction,
  type LuminanceKeyframe,
} from "@/lib/safety/luminance";
import { getScareVariants } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID } from "@/lib/scare/select";
import type { ScareHandle, ScareVariant } from "@/lib/scare/types";
import "@/lib/scare/variants";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  trackDuration,
} from "@/lib/scare/variants/toolkit";

// jsdom has no matchMedia; GSAP's matchMedia reads it when a scare plays.
// The query never matches, so the `reducedMotion` flag alone picks the mode.
vi.hoisted(() => {
  window.matchMedia = (query: string): MediaQueryList => ({
    media: query,
    matches: false,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
});

/** N, the Challenge count; Intensity_Level runs 0..N. */
const N = CHALLENGES.length;

/** The six variant ids design.md names, including the fallback. */
const EXPECTED_IDS = [
  "revenant-face",
  "glitch-silhouette",
  "rush-zoom",
  "blackout-reveal",
  "entity-whisper",
  FALLBACK_VARIANT_ID,
];

/**
 * Properties that would change position, scale, or rotation (Req 8.3).
 * `transformOrigin` and other static transform settings are not motion.
 */
const MOVEMENT =
  /^(x|y|z|xPercent|yPercent|left|top|right|bottom|transform|translate\w*|scale\w*|rotat\w*|skew\w*)$/;

/** Float slack when comparing a timeline duration with its track, in ms. */
const DURATION_SLACK_MS = 1e-6;

type TrackSource = (
  variant: ScareVariant,
  level: number,
  reducedMotion: boolean,
) => readonly LuminanceKeyframe[];

const realTrack: TrackSource = (variant, level, reducedMotion) =>
  variant.luminanceTrack(level, reducedMotion);

/** Why `track` breaks the flash or red-area limit, or `null` when it is safe. */
function trackViolation(track: readonly LuminanceKeyframe[]): string | null {
  const flashes = maxFlashesPerSecond(track);
  if (!(flashes <= MAX_FLASHES_PER_SECOND)) {
    return `${flashes} flashes in one second (limit ${MAX_FLASHES_PER_SECOND})`;
  }
  const red = maxRedFraction(track);
  if (!(red <= MAX_RED_FRACTION)) {
    return `saturated red covers ${red} of the viewport (limit ${MAX_RED_FRACTION})`;
  }
  return null;
}

const handles: ScareHandle[] = [];

/** Plays `variant` in reduced motion and returns its paused main timeline. */
function playReduced(variant: ScareVariant, level: number) {
  const root = document.createElement("div");
  document.body.append(root);
  const timelineSpy = vi.spyOn(gsap, "timeline");
  try {
    const handle = variant.play({
      root,
      intensity: level,
      reducedMotion: true,
      soundEnabled: false,
      requestCue: () => undefined,
      onMainSequenceEnd: () => undefined,
    });
    handles.push(handle);
    const timeline: unknown = timelineSpy.mock.results[0]?.value;
    if (!(timeline instanceof gsap.core.Timeline)) {
      throw new Error(`${variant.id} built no timeline`);
    }
    timeline.pause();
    return { root, handle, timeline };
  } finally {
    timelineSpy.mockRestore();
  }
}

/**
 * Why the reduced-motion sequence breaks Req 8.3 (duration outside
 * 300–1000 ms, a movement tween, or a timeline that does not match its
 * declared track), or `null` when it is a still, opacity-only reveal.
 */
function reducedTimelineViolation(
  variant: ScareVariant,
  level: number,
): string | null {
  const { root, handle, timeline } = playReduced(variant, level);
  try {
    const ms = timeline.duration() * 1000;
    const { min, max } = SEQUENCE_BOUNDS_MS.reduced;
    if (!(ms >= min && ms <= max)) {
      return `reduced reveal lasts ${ms} ms (allowed ${min}–${max} ms)`;
    }
    const moved = [...animatedProperties(timeline)].filter((key) =>
      MOVEMENT.test(key),
    );
    if (moved.length > 0) {
      return `reduced reveal animates ${moved.join(", ")}`;
    }
    const trackMs = trackDuration(variant.luminanceTrack(level, true));
    if (Math.abs(trackMs - ms) > DURATION_SLACK_MS) {
      return `reduced timeline lasts ${ms} ms but its track lasts ${trackMs} ms`;
    }
    return null;
  } finally {
    handle.stop();
    root.remove();
  }
}

/**
 * Property 7 over `trackOf`, which is the real `luminanceTrack` in the main
 * test and an edited track in the mutation test.
 */
function flashSafetyProperty(trackOf: TrackSource) {
  return fc.property(
    fc.constantFrom(...getScareVariants()),
    fc.integer({ min: 0, max: N }),
    fc.boolean(),
    (variant, level, reducedMotion) => {
      const label = `${variant.id} at level ${level}, ${reducedMotion ? "reduced" : "full"} motion`;
      const trackProblem = trackViolation(
        trackOf(variant, level, reducedMotion),
      );
      if (trackProblem !== null) throw new Error(`${label}: ${trackProblem}`);
      if (reducedMotion) {
        const motionProblem = reducedTimelineViolation(variant, level);
        if (motionProblem !== null) {
          throw new Error(`${label}: ${motionProblem}`);
        }
      }
    },
  );
}

/**
 * Appends eight opposing keyframes 100 ms apart after the end of `track`:
 * eight changes of at least 0.5 inside 800 ms, which is four Flashes in one
 * second. Deliberately not passed through `clampTrack`.
 */
function withExtraFlashes(
  track: readonly LuminanceKeyframe[],
): LuminanceKeyframe[] {
  const end = trackDuration(track);
  const last = track.reduce<LuminanceKeyframe | undefined>(
    (latest, k) => (latest === undefined || k.t >= latest.t ? k : latest),
    undefined,
  );
  const lastLuminance = last?.luminance ?? 0;
  const startHigh = lastLuminance < 0.5;
  const injected = Array.from({ length: 8 }, (_, i) => ({
    t: end + (i + 1) * 100,
    luminance: (i % 2 === 0) === startHigh ? 0.9 : 0,
    redFraction: 0,
  }));
  return [...track, ...injected];
}

beforeEach(() => {
  // jsdom has no 2D canvas; return what it offers without its warning.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("scare flash safety", () => {
  it("generates from all six registered variants, including the fallback", () => {
    const ids = getScareVariants().map((variant) => variant.id);
    expect([...ids].sort()).toEqual([...EXPECTED_IDS].sort());
    expect(ids).toContain(FALLBACK_VARIANT_ID);
  });

  // Feature: mateklamar-horror-experience, Property 7: Every scare is
  // flash-safe at every intensity and mode. For any registered Scare_Variant
  // (including the fallback), any Intensity_Level from 0 to N, and either
  // motion mode, the variant's luminance track produces at most 3 Flashes in
  // any 1-second window and at most 25% saturated-red viewport area; and for
  // any variant in reduced-motion mode, the reveal lasts 300–1000 ms with
  // zero change to position, scale, or rotation.
  // **Validates: Requirements 7.14, 8.1, 8.2, 8.3, 10.3**
  it("every variant is flash-safe at every intensity and mode", () => {
    fc.assert(flashSafetyProperty(realTrack), { numRuns: 100 });
  });

  it("rejects a real track edited to hold a fourth Flash inside one second", () => {
    const edited: TrackSource = (variant, level, reducedMotion) =>
      withExtraFlashes(variant.luminanceTrack(level, reducedMotion));

    for (const variant of getScareVariants()) {
      const original = variant.luminanceTrack(0, false);
      expect(maxFlashesPerSecond(original)).toBeLessThanOrEqual(
        MAX_FLASHES_PER_SECOND,
      );
      const injected = withExtraFlashes(original);
      expect(maxFlashesPerSecond(injected)).toBeGreaterThan(
        MAX_FLASHES_PER_SECOND,
      );
      expect(trackViolation(injected)).not.toBeNull();
    }

    const result = fc.check(flashSafetyProperty(edited), { numRuns: 100 });
    expect(result.failed).toBe(true);
  });
});
