import { describe, expect, it } from "vitest";
import { relativeLuminance } from "@/lib/design/color";
import { intensityTier } from "@/lib/design/tokens";
import { resolveIntensityTier } from "@/lib/motion/intensity";

/**
 * Exhaustive check of the intensity mapping for both catalog sizes.
 * Validates: Requirements 9.3, 9.7, 9.8, 13.1
 */

const TOTALS = [4, 5] as const;

function levels(total: number): number[] {
  return Array.from({ length: total + 1 }, (_, level) => level);
}

describe("resolveIntensityTier", () => {
  describe.each(TOTALS)("with N = %i", (total) => {
    const tiers = levels(total).map((level) =>
      resolveIntensityTier(level, total),
    );

    it("returns the level-0 tier at level 0", () => {
      const base = intensityTier[0];
      expect(tiers[0]).toEqual({
        index: 0,
        background: base.background,
        displacementScale: base.distortionScale,
        fogOpacity: base.fogOpacity,
        dustDensity: base.dustDensity,
      });
    });

    it("maps level N to the highest tier", () => {
      expect(tiers[total]?.index).toBe(intensityTier.length - 1);
    });

    it("strictly darkens and strictly intensifies at each step up", () => {
      for (let level = 1; level <= total; level += 1) {
        const prev = tiers[level - 1];
        const next = tiers[level];
        if (prev === undefined || next === undefined) {
          throw new Error(`missing tier for level ${level}`);
        }
        expect(relativeLuminance(next.background)).toBeLessThan(
          relativeLuminance(prev.background),
        );
        expect(next.displacementScale).toBeGreaterThan(prev.displacementScale);
        expect(next.fogOpacity).toBeGreaterThan(prev.fogOpacity);
        expect(next.dustDensity).toBeGreaterThan(prev.dustDensity);
      }
    });

    it("returns only values authored in tokens.ts, from one tier", () => {
      for (const tier of tiers) {
        const authored = intensityTier[tier.index];
        expect(authored).toBeDefined();
        expect(tier.background).toBe(authored.background);
        expect(tier.displacementScale).toBe(authored.distortionScale);
        expect(tier.fogOpacity).toBe(authored.fogOpacity);
        expect(tier.dustDensity).toBe(authored.dustDensity);
      }
    });
  });

  it("clamps levels outside 0..N", () => {
    expect(resolveIntensityTier(-3, 5).index).toBe(0);
    expect(resolveIntensityTier(9, 5).index).toBe(intensityTier.length - 1);
  });

  it("returns tier 0 for a non-positive or non-finite total or level", () => {
    expect(resolveIntensityTier(2, 0).index).toBe(0);
    expect(resolveIntensityTier(2, -4).index).toBe(0);
    expect(resolveIntensityTier(2, Number.NaN).index).toBe(0);
    expect(resolveIntensityTier(Number.NaN, 5).index).toBe(0);
  });
});
