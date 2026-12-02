import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  hexToHsl,
  hexToRgb,
  relativeLuminance,
} from "@/lib/design/color";
import { color } from "@/lib/design/tokens";

const round = (n: number, digits = 0) => Number(n.toFixed(digits));

describe("hexToRgb", () => {
  it("parses six- and three-digit hex in either case", () => {
    expect(hexToRgb("#E63950")).toEqual({ r: 230, g: 57, b: 80 });
    expect(hexToRgb("#e63950")).toEqual({ r: 230, g: 57, b: 80 });
    expect(hexToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("rejects malformed input", () => {
    for (const bad of ["", "E63950", "#E6395", "#GGGGGG", "#E63950FF"]) {
      expect(() => hexToRgb(bad)).toThrow(/Invalid hex color/);
    }
  });
});

describe("hexToHsl", () => {
  it("handles pure grays and primaries", () => {
    expect(hexToHsl("#000000")).toEqual({ h: 0, s: 0, l: 0 });
    expect(hexToHsl("#FFFFFF")).toEqual({ h: 0, s: 0, l: 100 });
    expect(hexToHsl("#FF0000")).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl("#00FF00")).toEqual({ h: 120, s: 100, l: 50 });
    expect(hexToHsl("#0000FF")).toEqual({ h: 240, s: 100, l: 50 });
  });

  it("matches the HSL column of the design.md color table", () => {
    const expected: Record<keyof typeof color, [number, number, number]> = {
      abyss: [240, 25, 3],
      bgDoor: [270, 9, 4],
      bgWhisper: [200, 16, 4],
      bgVisitor: [320, 18, 3],
      bgWarning: [0, 20, 4],
      bgFinal: [330, 25, 3],
      scrim: [240, 11, 7],
      bone: [43, 12, 88],
      ash: [38, 9, 64],
      ashDim: [38, 7, 54],
      blood: [352, 78, 56],
      crimsonDeep: [354, 69, 28],
      ochre: [38, 44, 38],
      bloodVeil: [353, 62, 86],
    };
    for (const [name, [h, s, l]] of Object.entries(expected)) {
      const hsl = hexToHsl(color[name as keyof typeof color]);
      expect([round(hsl.h), round(hsl.s), round(hsl.l)], name).toEqual([
        h,
        s,
        l,
      ]);
    }
  });
});

describe("relativeLuminance", () => {
  it("is 0 for black and 1 for white", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1, 10);
  });

  it("weights green above red above blue", () => {
    expect(relativeLuminance("#00FF00")).toBeCloseTo(0.7152, 4);
    expect(relativeLuminance("#FF0000")).toBeCloseTo(0.2126, 4);
    expect(relativeLuminance("#0000FF")).toBeCloseTo(0.0722, 4);
  });
});

describe("contrastRatio", () => {
  it("is 21:1 for white on black and 1:1 for identical colors", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 10);
    expect(contrastRatio(color.bone, color.bone)).toBe(1);
  });

  it("is symmetric", () => {
    expect(contrastRatio(color.abyss, color.bone)).toBe(
      contrastRatio(color.bone, color.abyss),
    );
  });

  it("matches the design.md contrast table to two decimals", () => {
    const pairs: [keyof typeof color, keyof typeof color, number][] = [
      ["bone", "abyss", 15.77],
      ["bone", "scrim", 14.8],
      ["ash", "abyss", 8.27],
      ["ashDim", "scrim", 5.69],
      ["blood", "scrim", 4.58],
      ["blood", "abyss", 4.88],
      ["ochre", "scrim", 3.9],
      ["bone", "crimsonDeep", 8.34],
      ["bloodVeil", "abyss", 13.31],
    ];
    for (const [fg, bg, ratio] of pairs) {
      expect(
        round(contrastRatio(color[fg], color[bg]), 2),
        `${fg} on ${bg}`,
      ).toBe(ratio);
    }
  });
});
