import gsap from "gsap";
import { intensityTier, MAX_INTENSITY_LEVEL } from "@/lib/design/tokens";

/**
 * Maps an Intensity_Level (0..N) onto the authored intensity tiers in
 * `lib/design/tokens.ts` (design.md "Intensity mapping").
 *
 * The caller applies the result once per level as a token swap. Nothing here
 * tweens: a level change replaces the tier, it never animates between tiers
 * (Req 9.3, 9.7).
 */

/** The token values for one Intensity_Level, copied verbatim from `intensityTier`. */
export interface ResolvedIntensityTier {
  /** Tier index 0..5 in `intensityTier`. */
  readonly index: number;
  /** Background color; strictly darker at each higher tier. */
  readonly background: string;
  /** Display-heading SVG displacement `scale`; strictly higher at each higher tier. */
  readonly displacementScale: number;
  /** Fog layer opacity; strictly higher at each higher tier. */
  readonly fogOpacity: number;
  /** Dust mote count; strictly higher at each higher tier. */
  readonly dustDensity: number;
}

/**
 * Resolves the tier for `level` in a Run of `total` Challenges.
 *
 * `level` is clamped to 0..total and mapped linearly onto 0..5, then rounded
 * to a tier index. With `total` of 4 or 5 the slope is at least 1, so each
 * step up in level lands on a strictly higher tier. Level 0 always resolves
 * to tier 0. A non-positive or non-finite `total`, or a non-finite `level`,
 * resolves to tier 0.
 */
export function resolveIntensityTier(
  level: number,
  total: number,
): ResolvedIntensityTier {
  const index =
    Number.isFinite(total) && total > 0 && Number.isFinite(level)
      ? Math.round(
          gsap.utils.mapRange(
            0,
            total,
            0,
            MAX_INTENSITY_LEVEL,
            gsap.utils.clamp(0, total, level),
          ),
        )
      : 0;
  const tier = intensityTier[gsap.utils.clamp(0, MAX_INTENSITY_LEVEL, index)];
  return {
    index: tier.level,
    background: tier.background,
    displacementScale: tier.distortionScale,
    fogOpacity: tier.fogOpacity,
    dustDensity: tier.dustDensity,
  };
}
