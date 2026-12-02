import { describe, expect, it } from "vitest";
import { FALLBACK_VARIANT_ID, selectVariant } from "@/lib/scare/select";
import type { Rng } from "@/lib/scare/types";

/** An Rng that always returns `value`. */
const fixed =
  (value: number): Rng =>
  () =>
    value;

/** An Rng that replays `values` in order, then fails loudly if overdrawn. */
function sequence(values: readonly number[]): Rng {
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error("rng overdrawn");
    return values[i++];
  };
}

const IDS = ["a", "b", "c", "d"] as const;

describe("FALLBACK_VARIANT_ID", () => {
  it("is the asset-free fallback 'the-dark'", () => {
    expect(FALLBACK_VARIANT_ID).toBe("the-dark");
  });
});

describe("selectVariant", () => {
  it("returns the fallback when no variant is usable", () => {
    expect(selectVariant([], null, fixed(0.5))).toBe(FALLBACK_VARIANT_ID);
    expect(selectVariant([], "a", fixed(0.5))).toBe(FALLBACK_VARIANT_ID);
  });

  it("does not draw from the rng when no variant is usable", () => {
    expect(selectVariant([], null, sequence([]))).toBe(FALLBACK_VARIANT_ID);
  });

  it("returns the previous variant when it is the sole usable one", () => {
    expect(selectVariant(["a"], "a", fixed(0))).toBe("a");
    expect(selectVariant(["a"], "a", fixed(0.99))).toBe("a");
  });

  it("returns the sole usable variant when there is no previous one", () => {
    expect(selectVariant(["a"], null, fixed(0.7))).toBe("a");
  });

  it("maps fixed rng values onto the candidates uniformly by index", () => {
    // 4 candidates: [0, .25) -> a, [.25, .5) -> b, [.5, .75) -> c, [.75, 1) -> d
    expect(selectVariant(IDS, null, fixed(0))).toBe("a");
    expect(selectVariant(IDS, null, fixed(0.2499))).toBe("a");
    expect(selectVariant(IDS, null, fixed(0.25))).toBe("b");
    expect(selectVariant(IDS, null, fixed(0.5))).toBe("c");
    expect(selectVariant(IDS, null, fixed(0.75))).toBe("d");
    expect(selectVariant(IDS, null, fixed(0.9999))).toBe("d");
  });

  it("excludes the previous variant and draws over the rest", () => {
    // Candidates without "b": [a, c, d], each a third of [0, 1).
    expect(selectVariant(IDS, "b", fixed(0))).toBe("a");
    expect(selectVariant(IDS, "b", fixed(0.34))).toBe("c");
    expect(selectVariant(IDS, "b", fixed(0.67))).toBe("d");
    expect(selectVariant(IDS, "b", fixed(0.9999))).toBe("d");
  });

  it("never returns the previous variant when another is usable", () => {
    for (const value of [0, 0.1, 0.5, 0.9, 0.9999]) {
      expect(selectVariant(["a", "b"], "a", fixed(value))).toBe("b");
      expect(selectVariant(["a", "b"], "b", fixed(value))).toBe("a");
    }
  });

  it("ignores a previous id that is not in the usable set", () => {
    expect(selectVariant(["a", "b"], "gone", fixed(0))).toBe("a");
    expect(selectVariant(["a", "b"], "gone", fixed(0.5))).toBe("b");
  });

  it("draws exactly one rng value per selection", () => {
    const rng = sequence([0.1, 0.6, 0.9]);
    const picks = [
      selectVariant(IDS, null, rng),
      selectVariant(IDS, "a", rng),
      selectVariant(IDS, "c", rng),
    ];
    expect(picks).toEqual(["a", "c", "d"]);
  });

  it("returns the same sequence of variants for the same rng sequence", () => {
    const values = [0.42, 0.05, 0.77, 0.31, 0.98];
    const run = () => {
      const rng = sequence(values);
      let last: string | null = null;
      const picks: string[] = [];
      for (let i = 0; i < values.length; i++) {
        last = selectVariant(IDS, last, rng);
        picks.push(last);
      }
      return picks;
    };
    expect(run()).toEqual(run());
  });

  it("dedupes usable ids so duplicates cannot bias the draw", () => {
    // Deduped candidates are [a, b]; without dedupe 0.6 would land on "a".
    expect(selectVariant(["a", "a", "a", "b"], null, fixed(0.6))).toBe("b");
    // A duplicated previous id is still the sole distinct variant.
    expect(selectVariant(["a", "a"], "a", fixed(0.9))).toBe("a");
  });

  it("clamps rng values outside [0, 1) to the nearest candidate", () => {
    expect(selectVariant(IDS, null, fixed(1))).toBe("d");
    expect(selectVariant(IDS, null, fixed(1.5))).toBe("d");
    expect(selectVariant(IDS, null, fixed(Infinity))).toBe("d");
    expect(selectVariant(IDS, null, fixed(-0.1))).toBe("a");
    expect(selectVariant(IDS, null, fixed(-Infinity))).toBe("a");
  });

  it("treats a NaN rng value as 0", () => {
    expect(selectVariant(IDS, null, fixed(Number.NaN))).toBe("a");
    expect(selectVariant(IDS, "a", fixed(Number.NaN))).toBe("b");
  });

  it("does not mutate the usable array", () => {
    const usable = ["a", "b", "a", "c"];
    selectVariant(usable, "b", fixed(0.5));
    expect(usable).toEqual(["a", "b", "a", "c"]);
  });
});
