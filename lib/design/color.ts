/**
 * Pure color math for the Design_Tokens (WCAG 2.2 definitions).
 * No React, DOM, or GSAP imports: safe in tests, server code, and the domain core.
 */

export type Rgb = {
  readonly r: number;
  readonly g: number;
  readonly b: number;
};

/** Hue in degrees [0, 360); saturation and lightness in percent [0, 100]. */
export type Hsl = {
  readonly h: number;
  readonly s: number;
  readonly l: number;
};

/** WCAG 2.2 minimum contrast for normal-size text (SC 1.4.3). */
export const MIN_TEXT_CONTRAST = 4.5;

/** WCAG 2.2 minimum contrast for non-text UI and graphics (SC 1.4.11, 2.4.13). */
export const MIN_NON_TEXT_CONTRAST = 3;

const HEX_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parses `#RGB` or `#RRGGBB` into 0–255 channels. Throws on any other input. */
export function hexToRgb(hex: string): Rgb {
  if (!HEX_PATTERN.test(hex)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const digits =
    hex.length === 4
      ? hex
          .slice(1)
          .split("")
          .map((d) => d + d)
          .join("")
      : hex.slice(1);
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

/** Converts a hex color to HSL (h in degrees, s and l in percent), unrounded. */
export function hexToHsl(hex: string): Hsl {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l: l * 100 };
  }

  const s = delta / (1 - Math.abs(2 * l - 1));

  let h: number;
  if (max === rn) {
    h = ((gn - bn) / delta) % 6;
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }
  h *= 60;
  if (h < 0) h += 360;

  return { h, s: s * 100, l: l * 100 };
}

/** Linearizes one 0–255 sRGB channel per WCAG 2.2. */
function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.2 relative luminance in [0, 1]. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** WCAG 2.2 contrast ratio in [1, 21]; symmetric in its arguments. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}
