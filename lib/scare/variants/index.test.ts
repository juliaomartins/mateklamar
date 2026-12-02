/**
 * Importing the variants entry point registers exactly the six design.md
 * Scare_Variants, once each (Requirement 19.6, task 8.10).
 */
import { describe, expect, it } from "vitest";
import "@/lib/scare/variants";
import { getScareVariants } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID } from "@/lib/scare/select";

const DESIGN_VARIANT_IDS = [
  "revenant-face",
  "glitch-silhouette",
  "rush-zoom",
  "blackout-reveal",
  "entity-whisper",
  "the-dark",
];

describe("scare variants entry point", () => {
  it("registers exactly the six design.md variants with no duplicates", () => {
    const ids = getScareVariants().map((variant) => variant.id);

    expect(ids).toHaveLength(DESIGN_VARIANT_IDS.length);
    expect(new Set(ids)).toEqual(new Set(DESIGN_VARIANT_IDS));
  });

  it("registers the fallback under FALLBACK_VARIANT_ID", () => {
    const ids = getScareVariants().map((variant) => variant.id);

    expect(FALLBACK_VARIANT_ID).toBe("the-dark");
    expect(ids).toContain(FALLBACK_VARIANT_ID);
  });
});
