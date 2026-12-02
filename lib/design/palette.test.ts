import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { hexToHsl, type Hsl } from "@/lib/design/color";
import {
  color,
  colorCategory,
  type ColorCategory,
  type ColorToken,
} from "@/lib/design/tokens";

/** Req 13.2 thresholds, in degrees and percent. */
const BACKGROUND_MAX_LIGHTNESS = 12;
const TEXT_MAX_SATURATION = 15;
const VIVID_SATURATION = 70;
const OCHRE = { hueMin: 30, hueMax: 45, maxSaturation: 45, maxLightness: 40 };

const tokenNames = Object.keys(color) as ColorToken[];

/** Crimson or blood-red hue: 340°–360° or 0°–10°. */
function isCrimsonHue(h: number): boolean {
  return (h >= 340 && h <= 360) || (h >= 0 && h <= 10);
}

/** The category rule of Req 13.2, checked against unrounded HSL. */
function obeysCategoryRule(category: ColorCategory, { h, s, l }: Hsl): boolean {
  switch (category) {
    case "background":
      return l <= BACKGROUND_MAX_LIGHTNESS;
    case "text":
      return s <= TEXT_MAX_SATURATION;
    case "accent":
      return isCrimsonHue(h);
    case "motif":
      return (
        h >= OCHRE.hueMin &&
        h <= OCHRE.hueMax &&
        s <= OCHRE.maxSaturation &&
        l <= OCHRE.maxLightness
      );
  }
}

describe("palette identity (Req 13.2)", () => {
  // Feature: mateklamar-horror-experience, Property 15: For any color token in
  // the Design_Tokens, its HSL satisfies its category rule — every background
  // has lightness ≤ 12%; every accent is a crimson/blood-red hue (340–360° or
  // 0–10°) except the single ochre (hue 30–45°, saturation ≤ 45%, lightness
  // ≤ 40%); every text color is a gray with saturation ≤ 15% — and across the
  // whole palette exactly one token has saturation above 70%.
  // **Validates: Requirements 13.2**
  it("Property 15: every color token obeys its category rule", () => {
    const vividTokens = tokenNames.filter(
      (name) => hexToHsl(color[name]).s > VIVID_SATURATION,
    );

    fc.assert(
      fc.property(fc.constantFrom(...tokenNames), (name) => {
        const category = colorCategory[name];
        const hsl = hexToHsl(color[name]);
        expect(
          obeysCategoryRule(category, hsl),
          `${name} (${category}) ${color[name]} → h=${hsl.h} s=${hsl.s} l=${hsl.l}`,
        ).toBe(true);
        expect(vividTokens).toHaveLength(1);
      }),
      { numRuns: 100 },
    );
  });

  it("has exactly one ochre motif token", () => {
    const motifs = tokenNames.filter((name) => colorCategory[name] === "motif");
    expect(motifs).toEqual(["ochre"]);
  });

  it("has exactly one token above 70% saturation, and it is blood", () => {
    const vividTokens = tokenNames.filter(
      (name) => hexToHsl(color[name]).s > VIVID_SATURATION,
    );
    expect(vividTokens).toEqual(["blood"]);
  });
});
