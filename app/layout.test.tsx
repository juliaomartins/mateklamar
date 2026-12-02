import { isValidElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { color, font } from "@/lib/design/tokens";

type LoaderName =
  "Imbue" | "Atkinson_Hyperlegible_Next" | "Atkinson_Hyperlegible_Mono";

// Plain arrays record the loader options at import time, so the record does
// not depend on mock state that the runner may clear between tests.
const loaderCalls = vi.hoisted(() => {
  const calls: Record<LoaderName, unknown[]> = {
    Imbue: [],
    Atkinson_Hyperlegible_Next: [],
    Atkinson_Hyperlegible_Mono: [],
  };
  return calls;
});

vi.mock("next/font/google", () => {
  const loader = (name: LoaderName, slug: string) => (options: unknown) => {
    loaderCalls[name].push(options);
    return {
      className: `${slug}-class`,
      variable: `${slug}-variable`,
      style: { fontFamily: slug },
    };
  };
  return {
    Imbue: loader("Imbue", "imbue"),
    Atkinson_Hyperlegible_Next: loader(
      "Atkinson_Hyperlegible_Next",
      "atkinson-next",
    ),
    Atkinson_Hyperlegible_Mono: loader(
      "Atkinson_Hyperlegible_Mono",
      "atkinson-mono",
    ),
  };
});

const { default: RootLayout, metadata, viewport } = await import("./layout");

describe("root layout metadata", () => {
  it("titles the page MATEKLAMAR", () => {
    expect(typeof metadata.title).toBe("string");
    expect(String(metadata.title)).toContain("MATEKLAMAR");
  });

  it("has a 50-160 character description that names MATEKLAMAR", () => {
    const description = metadata.description;
    expect(typeof description).toBe("string");
    const text = String(description);
    expect(text.length).toBeGreaterThanOrEqual(50);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toContain("MATEKLAMAR");
  });

  it("sets the abyss theme color and covers the safe area", () => {
    expect(viewport.themeColor).toBe(color.abyss);
    expect(viewport.viewportFit).toBe("cover");
  });
});

describe("root layout fonts", () => {
  // next/font accepts only literal options, so the layout repeats the token
  // values. These cases keep the literals equal to the tokens.
  it.each([
    ["Imbue", font.display],
    ["Atkinson_Hyperlegible_Next", font.body],
    ["Atkinson_Hyperlegible_Mono", font.utility],
  ] as const)(
    "loads %s once with swap, latin, and the token variable and fallback",
    (name, token) => {
      const calls = loaderCalls[name];
      expect(calls).toHaveLength(1);
      expect(calls[0]).toEqual(
        expect.objectContaining({
          subsets: ["latin"],
          display: "swap",
          variable: token.variable,
          fallback: [...token.fallback],
        }),
      );
    },
  );

  it("applies all three font variables to <html>", () => {
    const element = RootLayout({
      children: null,
      params: Promise.resolve({}),
    });
    expect(isValidElement<{ className?: string }>(element)).toBe(true);
    const className = String(
      (element.props as { className?: string }).className,
    );
    expect(className).toContain("imbue-variable");
    expect(className).toContain("atkinson-next-variable");
    expect(className).toContain("atkinson-mono-variable");
  });
});
