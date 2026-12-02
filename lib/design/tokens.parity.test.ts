import { readFileSync } from "node:fs";
import { join } from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  atmosphereGradient,
  atmosphereOpacity,
  color,
  focusRing,
  font,
  intensityTier,
  layout,
  motionDuration,
  motionEase,
  radius,
  space,
  typeScale,
  zLayer,
} from "@/lib/design/tokens";

// Read from the project root. `import.meta.url` is not a file URL under jsdom.
const GLOBALS_CSS = readFileSync(
  join(process.cwd(), "app", "globals.css"),
  "utf8",
);

/** CSS generic families, which must never be quoted in a font stack. */
const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "math",
  "emoji",
  "fangsong",
]);

/** camelCase -> kebab-case (bgDoor -> bg-door). */
function kebab(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
}

/** Quote a family only if it contains a space, and never a generic family. */
function family(name: string): string {
  if (GENERIC_FAMILIES.has(name) || !name.includes(" ")) return name;
  return `"${name}"`;
}

/**
 * Normalize a value for comparison, per the globals.css header comment:
 * lowercase hex, collapse whitespace runs, and drop whitespace right after
 * "(" and right before ")".
 */
function normalize(value: string): string {
  return value
    .replace(/#[0-9a-fA-F]+\b/g, (hex) => hex.toLowerCase())
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}

/** The expected CSS custom properties, built mechanically from tokens.ts. */
function expectedTokens(): Map<string, string> {
  const out = new Map<string, string>();
  const put = (name: string, value: string | number) =>
    out.set(name, normalize(String(value)));

  for (const [key, value] of Object.entries(color)) {
    put(`--color-${kebab(key)}`, value);
  }
  for (const [key, f] of Object.entries(font)) {
    put(
      `--font-${key}`,
      [`var(${f.variable})`, ...f.fallback.map(family)].join(", "),
    );
  }
  for (const [key, value] of Object.entries(typeScale)) {
    put(`--text-${key}`, value);
  }
  for (const [key, value] of Object.entries(space)) {
    put(`--spacing-${key}`, value);
  }
  for (const [key, value] of Object.entries(radius)) {
    put(`--radius-${key}`, value);
  }
  for (const [key, value] of Object.entries(layout)) {
    put(`--layout-${kebab(key)}`, value);
  }
  put("--focus-ring-width", focusRing.width);
  put("--focus-ring-offset", focusRing.offset);
  put("--focus-ring-color", `var(--color-${kebab(focusRing.color)})`);
  for (const [key, value] of Object.entries(motionDuration)) {
    put(`--motion-${key}`, `${value}ms`);
  }
  for (const [key, ease] of Object.entries(motionEase)) {
    put(`--ease-${key}`, ease.css);
  }
  for (const [key, value] of Object.entries(zLayer)) {
    put(`--z-${kebab(key)}`, value);
  }
  for (const [key, value] of Object.entries(atmosphereGradient)) {
    put(`--gradient-${kebab(key)}`, value);
  }
  for (const [key, value] of Object.entries(atmosphereOpacity)) {
    put(`--opacity-${key}`, value);
  }
  for (const tier of intensityTier) {
    put(`--intensity-bg-${tier.level}`, tier.background);
    put(`--distortion-${tier.level}`, tier.distortionScale);
    put(`--fog-${tier.level}`, tier.fogOpacity);
    put(`--dust-${tier.level}`, tier.dustDensity);
    put(`--tint-darken-${tier.level}`, tier.tintDarken);
  }
  return out;
}

interface ParsedTheme {
  tokens: Map<string, string>;
  duplicates: string[];
}

/**
 * Parse every `@theme ... { }` block in a stylesheet into custom properties.
 * Comments are stripped first; `--<ns>-*: initial` namespace resets are skipped.
 */
function parseTheme(css: string): ParsedTheme {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = new Map<string, string>();
  const duplicates: string[] = [];
  const opener = /@theme[^{]*\{/g;

  for (let match = opener.exec(source); match; match = opener.exec(source)) {
    let depth = 1;
    let end = opener.lastIndex;
    while (end < source.length && depth > 0) {
      if (source[end] === "{") depth += 1;
      if (source[end] === "}") depth -= 1;
      end += 1;
    }
    const body = source.slice(opener.lastIndex, end - 1);

    for (const declaration of body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      const name = declaration.slice(0, colon).trim();
      if (!name.startsWith("--") || name.endsWith("-*")) continue;
      if (tokens.has(name)) duplicates.push(name);
      tokens.set(name, normalize(declaration.slice(colon + 1)));
    }
  }
  return { tokens, duplicates };
}

/** Every disagreement between tokens.ts and a stylesheet, in both directions. */
function parityIssues(css: string): string[] {
  const expected = expectedTokens();
  const { tokens: actual, duplicates } = parseTheme(css);
  const issues = duplicates.map((name) => `duplicate ${name}`);

  for (const [name, value] of expected) {
    const found = actual.get(name);
    if (found === undefined) issues.push(`missing ${name}`);
    else if (found !== value) {
      issues.push(`mismatch ${name}: css "${found}" != tokens "${value}"`);
    }
  }
  for (const name of actual.keys()) {
    if (!expected.has(name)) issues.push(`stray ${name}`);
  }
  return issues;
}

/** Replace the value of one declaration in raw CSS text. */
function withValue(css: string, name: string, value: string): string {
  const escaped = name.replace(/[-]/g, "\\-");
  const declaration = new RegExp(`(?<![\\w-])(${escaped}\\s*:)[^;]*;`);
  expect(declaration.test(css)).toBe(true);
  return css.replace(declaration, `$1 ${value};`);
}

const EXPECTED = expectedTokens();
const EXPECTED_NAMES = [...EXPECTED.keys()];
const PARSED = parseTheme(GLOBALS_CSS);

describe("design token parity between tokens.ts and globals.css", () => {
  it("covers every token group", () => {
    // 14 colors, 3 fonts, 6 type steps, 10 spacing steps, 4 radii, 6 layout,
    // 3 focus ring, 5 durations, 3 eases, 9 z layers, 4 gradients,
    // 3 opacities, 6 tiers x 5.
    expect(EXPECTED_NAMES).toHaveLength(100);
  });

  // Feature: mateklamar-horror-experience, Property 17: Design tokens agree between TypeScript and CSS
  // **Validates: Requirements 13.1**
  it("Property 17: any drawn token has the same value in tokens.ts and the @theme block", () => {
    fc.assert(
      fc.property(fc.constantFrom(...EXPECTED_NAMES), (name) => {
        expect(PARSED.tokens.get(name)).toBe(EXPECTED.get(name));
      }),
      { numRuns: 100 },
    );
  });

  it("the full @theme map equals the expected map, with no stray CSS-only tokens", () => {
    expect(PARSED.duplicates).toEqual([]);
    expect(Object.fromEntries(PARSED.tokens)).toEqual(
      Object.fromEntries(EXPECTED),
    );
    expect(parityIssues(GLOBALS_CSS)).toEqual([]);
  });

  it("reports a mismatch when one @theme value is edited", () => {
    const mutated = GLOBALS_CSS.replace(
      "--color-blood: #e63950;",
      "--color-blood: #e63951;",
    );
    expect(mutated).not.toBe(GLOBALS_CSS);
    expect(parityIssues(mutated)).toEqual([
      'mismatch --color-blood: css "#e63951" != tokens "#e63950"',
    ]);
  });

  it("reports a mismatch for an edit to any single token", () => {
    for (const name of EXPECTED_NAMES) {
      const issues = parityIssues(withValue(GLOBALS_CSS, name, "mutated"));
      expect(issues, name).toEqual([
        `mismatch ${name}: css "mutated" != tokens "${EXPECTED.get(name)}"`,
      ]);
    }
  });

  it("reports a missing token when a line is removed", () => {
    const mutated = GLOBALS_CSS.replace(
      /^[ \t]*--z-control-bar: 110;\r?\n/m,
      "",
    );
    expect(mutated).not.toBe(GLOBALS_CSS);
    expect(parityIssues(mutated)).toEqual(["missing --z-control-bar"]);
  });

  it("reports a stray CSS-only token", () => {
    const mutated = GLOBALS_CSS.replace(
      "  --z-control-bar: 110;",
      "  --z-control-bar: 110;\n  --z-stray: 999;",
    );
    expect(parityIssues(mutated)).toEqual(["stray --z-stray"]);
  });
});
