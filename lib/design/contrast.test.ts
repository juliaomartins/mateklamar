import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  MIN_NON_TEXT_CONTRAST,
  MIN_TEXT_CONTRAST,
  contrastRatio,
  relativeLuminance,
} from "@/lib/design/color";
import {
  type ColorToken,
  MAX_INTENSITY_LEVEL,
  color,
  focusRing,
  intensityTier,
} from "@/lib/design/tokens";

/** The six personality tints: the base `abyss` plus one per Challenge. */
const personalityTints = [
  "abyss",
  "bgDoor",
  "bgWhisper",
  "bgVisitor",
  "bgWarning",
  "bgFinal",
] as const satisfies readonly ColorToken[];

/**
 * Backgrounds a text block, icon, or focus ring can sit on at Intensity_Level k:
 * that level's tier background, every personality tint, and the content scrim
 * (every text block renders on the scrim at >= 92% alpha).
 */
function surfacesAt(level: number): string[] {
  return [
    intensityTier[level].background,
    ...personalityTints.map((name) => color[name]),
    color.scrim,
  ];
}

type ContrastPair = {
  /** What the pair covers, used in failure messages. */
  role: string;
  foreground: string;
  minimum: number;
  backgroundsAt: (level: number) => string[];
};

/**
 * The pairs design.md claims ("Design System > Color tokens" and Property 16).
 * Ochre is claimed only on the scrim, the focus veil only on the level's abyss,
 * and the crimson-deep fill only behind bone control labels.
 */
const pairs: readonly ContrastPair[] = [
  ...(["bone", "ash", "ashDim"] as const).map((name) => ({
    role: `${name} text`,
    foreground: color[name],
    minimum: MIN_TEXT_CONTRAST,
    backgroundsAt: surfacesAt,
  })),
  {
    role: "blood text and markers",
    foreground: color.blood,
    minimum: MIN_TEXT_CONTRAST,
    backgroundsAt: surfacesAt,
  },
  {
    role: "blood focus ring and icons",
    foreground: color[focusRing.color],
    minimum: MIN_NON_TEXT_CONTRAST,
    backgroundsAt: surfacesAt,
  },
  {
    role: "ochre motif",
    foreground: color.ochre,
    minimum: MIN_NON_TEXT_CONTRAST,
    backgroundsAt: () => [color.scrim],
  },
  {
    role: "blood-veil focus veil",
    foreground: color.bloodVeil,
    minimum: MIN_NON_TEXT_CONTRAST,
    backgroundsAt: (level) => [intensityTier[level].background],
  },
  {
    role: "bone control label on crimson-deep fill",
    foreground: color.bone,
    minimum: MIN_TEXT_CONTRAST,
    backgroundsAt: () => [color.crimsonDeep],
  },
];

describe("text and focus contrast across intensity", () => {
  // Feature: mateklamar-horror-experience, Property 16: Text contrast holds at every intensity level
  // **Validates: Requirements 9.6, 13.9, 15.3**
  it("keeps text >= 4.5:1 and focus/motif tokens >= 3:1 at every level", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: MAX_INTENSITY_LEVEL }),
        fc.constantFrom(...pairs),
        (level, pair) => {
          for (const background of pair.backgroundsAt(level)) {
            const ratio = contrastRatio(pair.foreground, background);
            expect(
              ratio,
              `${pair.role} on ${background} at level ${level}: ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(pair.minimum);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("starts at abyss and strictly darkens the background as the level rises", () => {
    expect(intensityTier[0].background).toBe(color.abyss);
    for (let level = 1; level <= MAX_INTENSITY_LEVEL; level += 1) {
      expect(
        relativeLuminance(intensityTier[level].background),
        `level ${level} vs ${level - 1}`,
      ).toBeLessThan(relativeLuminance(intensityTier[level - 1].background));
    }
  });
});
