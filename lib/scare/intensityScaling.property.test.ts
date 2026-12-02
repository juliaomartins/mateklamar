/**
 * Feature: mateklamar-horror-experience, Property 9: Scare intensity scaling is monotonic and strictly grows
 *
 * For any Scare_Variant, the parameter it scales with Intensity_Level
 * (duration, distortion, or gain) is non-decreasing as the level rises from 0
 * to N, is strictly greater at level N − 1 than at level 0, and at every level
 * stays within the duration bounds of the current motion mode and the
 * flash/area limits of Property 7.
 *
 * **Validates: Requirements 7.4, 9.10**
 *
 * Only pure functions are called (scaled parameters and luminance tracks), so
 * no timeline plays and no `matchMedia` stub is needed.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import {
  MAX_FLASHES_PER_SECOND,
  MAX_RED_FRACTION,
  maxFlashesPerSecond,
  maxRedFraction,
} from "@/lib/safety/luminance";
import "@/lib/scare/variants";
import { getScareVariants } from "@/lib/scare/registry";
import type { ScareVariant } from "@/lib/scare/types";
import {
  holdDurationMs,
  sequenceDurationMs,
} from "@/lib/scare/variants/blackout-reveal";
import {
  entityWhisperDurationMs,
  whisperLayers,
} from "@/lib/scare/variants/entity-whisper";
import { glitchDistortion } from "@/lib/scare/variants/glitch-silhouette";
import { revenantFaceParams } from "@/lib/scare/variants/revenant-face";
import {
  rushStingerGain,
  rushZoomDistance,
} from "@/lib/scare/variants/rush-zoom";
import { sigilDrawMs } from "@/lib/scare/variants/the-dark";
import {
  SEQUENCE_BOUNDS_MS,
  trackDuration,
} from "@/lib/scare/variants/toolkit";

/** N, the Challenge count; Intensity_Level runs 0..N. */
const N = CHALLENGES.length;

interface ScaledParameter {
  readonly name: string;
  readonly at: (level: number, reducedMotion: boolean) => number;
  /** True when the value is the main-sequence length, bounded per mode. */
  readonly sequenceLength: boolean;
}

/** Every variant's intensity-scaled parameter(s), keyed by variant id. */
const SCALING: Readonly<Record<string, readonly ScaledParameter[]>> = {
  "revenant-face": [
    {
      name: "durationMs",
      at: (level, reduced) => revenantFaceParams(level, reduced).durationMs,
      sequenceLength: true,
    },
    {
      name: "eyeGlowGain",
      at: (level, reduced) => revenantFaceParams(level, reduced).eyeGlowGain,
      sequenceLength: false,
    },
  ],
  "glitch-silhouette": [
    {
      name: "distortion",
      at: (level) => glitchDistortion(level),
      sequenceLength: false,
    },
  ],
  "rush-zoom": [
    {
      name: "zoomDistance",
      at: (level) => rushZoomDistance(level),
      sequenceLength: false,
    },
    {
      name: "stingerGain",
      at: (level) => rushStingerGain(level),
      sequenceLength: false,
    },
  ],
  "blackout-reveal": [
    {
      name: "holdDurationMs",
      at: (level, reduced) => holdDurationMs(level, reduced),
      sequenceLength: false,
    },
    {
      name: "sequenceDurationMs",
      at: (level, reduced) => sequenceDurationMs(level, reduced),
      sequenceLength: true,
    },
  ],
  "entity-whisper": [
    {
      name: "durationMs",
      at: (level, reduced) => entityWhisperDurationMs(level, reduced),
      sequenceLength: true,
    },
    {
      name: "whisperLayers",
      at: (level) => whisperLayers(level),
      sequenceLength: false,
    },
  ],
  "the-dark": [
    {
      name: "sigilDrawMs",
      at: (level, reduced) => sigilDrawMs(level, reduced),
      sequenceLength: false,
    },
  ],
};

interface Case {
  readonly variant: ScareVariant;
  readonly parameter: ScaledParameter;
}

const CASES: readonly Case[] = getScareVariants().flatMap((variant) =>
  (SCALING[variant.id] ?? []).map((parameter) => ({ variant, parameter })),
);

/** Two levels in 0..N with `low <= high`, valid by construction. */
const levelPair = fc
  .tuple(fc.integer({ min: 0, max: N }), fc.integer({ min: 0, max: N }))
  .map(([a, b]): readonly [number, number] => (a <= b ? [a, b] : [b, a]));

function within(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

/** Throws a descriptive error when any part of Property 9 fails. */
function checkScaling(
  { variant, parameter }: Case,
  low: number,
  high: number,
  reduced: boolean,
): void {
  const label = `${variant.id}.${parameter.name} (reduced=${reduced})`;
  const bounds = reduced ? SEQUENCE_BOUNDS_MS.reduced : SEQUENCE_BOUNDS_MS.full;

  const atLow = parameter.at(low, reduced);
  const atHigh = parameter.at(high, reduced);
  if (!(atLow <= atHigh)) {
    throw new Error(
      `${label} decreases: ${atLow} at level ${low} > ${atHigh} at level ${high}`,
    );
  }

  const atZero = parameter.at(0, reduced);
  const atTop = parameter.at(N - 1, reduced);
  if (!(atTop > atZero)) {
    throw new Error(
      `${label} does not grow: ${atTop} at level ${N - 1} <= ${atZero} at level 0`,
    );
  }

  if (parameter.sequenceLength && !within(atHigh, bounds.min, bounds.max)) {
    throw new Error(
      `${label} is ${atHigh} ms at level ${high}, outside ${bounds.min}..${bounds.max}`,
    );
  }

  const track = variant.luminanceTrack(high, reduced);
  const duration = trackDuration(track);
  if (!within(duration, bounds.min, bounds.max)) {
    throw new Error(
      `${variant.id} track lasts ${duration} ms at level ${high} (reduced=${reduced}), ` +
        `outside ${bounds.min}..${bounds.max}`,
    );
  }
  const flashes = maxFlashesPerSecond(track);
  const red = maxRedFraction(track);
  if (flashes > MAX_FLASHES_PER_SECOND || red > MAX_RED_FRACTION) {
    throw new Error(
      `${variant.id} track at level ${high} (reduced=${reduced}) has ` +
        `${flashes} flashes/s and red fraction ${red}`,
    );
  }
}

describe("Property 9: scare intensity scaling", () => {
  it("has a scaling entry for exactly the registered variants", () => {
    const registered = getScareVariants().map((variant) => variant.id);

    expect([...registered].sort()).toEqual(Object.keys(SCALING).sort());
    expect(N).toBeGreaterThanOrEqual(2);
  });

  it("is non-decreasing, strictly grows to N − 1, and stays in bounds", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...CASES),
        levelPair,
        fc.boolean(),
        (testCase, [low, high], reduced) => {
          checkScaling(testCase, low, high, reduced);
        },
      ),
      { numRuns: 200 },
    );
  });
});
