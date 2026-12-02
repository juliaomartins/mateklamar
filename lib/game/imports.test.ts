import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Import-graph check (Req 19.4): the gameplay core must stay pure, so no file
// in lib/game may import React, the browser, GSAP, Next.js, or the audio
// engine, or reference browser globals. The scan is static: it reads source
// text, so it also covers files no test happens to import.

// Vitest runs from the project root. `import.meta.url` is not a file URL under
// the jsdom environment, so the folder is resolved from the working directory.
const GAME_DIR = resolve(process.cwd(), "lib", "game");
const SELF = "imports.test.ts";

const FORBIDDEN_SPECIFIERS: readonly RegExp[] = [
  /^react(\/|$)/,
  /^react-dom(\/|$)/,
  /^gsap(\/|$)/,
  /^@gsap\//,
  /^next(\/|$)/,
  /(^|\/)lib\/audio(\/|$)/,
  /^(\.\.\/)+audio(\/|$)/,
];

const FORBIDDEN_GLOBALS = /\b(document|window|AudioContext)\b/;

function listTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listTsFiles(full);
    return entry.name.endsWith(".ts") ? [full] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

/** Every module specifier in static imports, re-exports, `import()`, and `require()`. */
function importSpecifiers(source: string): string[] {
  const code = stripComments(source);
  const patterns = [
    /\b(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  return patterns.flatMap((pattern) =>
    [...code.matchAll(pattern)].map((match) => match[1]),
  );
}

function violations(source: string): string[] {
  const found = importSpecifiers(source)
    .filter((spec) => FORBIDDEN_SPECIFIERS.some((rule) => rule.test(spec)))
    .map((spec) => `imports "${spec}"`);
  const global = stripComments(source).match(FORBIDDEN_GLOBALS);
  if (global) found.push(`references ${global[1]}`);
  return found;
}

describe("lib/game import graph", () => {
  const files = listTsFiles(GAME_DIR).filter((f) => basename(f) !== SELF);

  it("scans the gameplay modules", () => {
    const names = files.map((f) => relative(GAME_DIR, f).replace(/\\/g, "/"));

    expect(names).toEqual(
      expect.arrayContaining([
        "types.ts",
        "transition.ts",
        "store.ts",
        "selectors.ts",
      ]),
    );
  });

  it("contains no React, DOM, GSAP, Next.js, or audio dependency", () => {
    const report = files.flatMap((file) =>
      violations(readFileSync(file, "utf8")).map(
        (problem) => `${relative(GAME_DIR, file)} ${problem}`,
      ),
    );

    expect(report).toEqual([]);
  });

  it("detects each forbidden import form and global", () => {
    const samples = [
      'import { useState } from "react";',
      "import type { Root } from 'react-dom/client';",
      'import "gsap";',
      'export { useGSAP } from "@gsap/react";',
      'const m = await import("next/navigation");',
      'const a = require("@/lib/audio");',
      'import { x } from "../audio/HorrorAudioManager";',
      "const el = document.body;",
      "const w = window.innerWidth;",
      "const c = new AudioContext();",
    ];

    for (const sample of samples) {
      expect(violations(sample), sample).not.toEqual([]);
    }
    expect(
      violations('import { transition } from "./transition"; // window'),
    ).toEqual([]);
  });
});
