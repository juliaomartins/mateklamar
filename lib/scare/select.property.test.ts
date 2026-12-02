import fc from "fast-check";

import { describe, expect, it } from "vitest";

import { FALLBACK_VARIANT_ID, selectVariant } from "@/lib/scare/select";
import type { Rng } from "@/lib/scare/types";

/** The six real Scare_Variant ids, including the fallback. */
const REAL_IDS = [
  "revenant-face",
  "glitch-silhouette",
  "rush-zoom",
  "blackout-reveal",
  "entity-whisper",
  "the-dark",
] as const;

// Small random ids from a tiny alphabet, so generated sets collide often and
// contain duplicates.
const smallIdArb = fc.string({
  unit: fc.constantFrom("a", "b", "x"),
  minLength: 1,
  maxLength: 2,
});

const idArb = fc.oneof(fc.constantFrom(...REAL_IDS), smallIdArb);

// Usable sets: empty, one distinct id (possibly repeated), or a general mix
// of real and small ids with duplicates.
const usableArb: fc.Arbitrary<string[]> = fc.oneof(
  { weight: 1, arbitrary: fc.constant<string[]>([]) },
  {
    weight: 2,
    arbitrary: fc
      .tuple(idArb, fc.integer({ min: 1, max: 3 }))
      .map(([id, count]) => Array.from({ length: count }, () => id)),
  },
  { weight: 5, arbitrary: fc.array(idArb, { minLength: 1, maxLength: 8 }) },
);

// No real or small id starts with "absent-", so these are never usable.
const absentIdArb = smallIdArb.map((s) => `absent-${s}`);

// The previous variant: none, one of the usable ids, or an id outside the set.
const caseArb = usableArb.chain((usable) =>
  fc.record({
    usable: fc.constant(usable),
    lastId:
      usable.length > 0
        ? fc.oneof(fc.constant(null), fc.constantFrom(...usable), absentIdArb)
        : fc.oneof(fc.constant(null), absentIdArb),
  }),
);

const rngValueArb = fc.double({
  min: 0,
  max: 1,
  maxExcluded: true,
  noNaN: true,
});

const rngStreamArb = fc.array(rngValueArb, { minLength: 1, maxLength: 20 });

/** Replays `values` in order, counting draws and failing if overdrawn. */
function replay(values: readonly number[]): { rng: Rng; draws: () => number } {
  let i = 0;
  return {
    rng: () => {
      if (i >= values.length) throw new Error("rng overdrawn");
      return values[i++];
    },
    draws: () => i,
  };
}

/**
 * Simulates successive scares in one Run: each pick becomes the next
 * previous variant, as the reducer records it in `lastVariantId`.
 */
function chain(
  usable: readonly string[],
  lastId: string | null,
  values: readonly number[],
): string[] {
  const { rng } = replay(values);
  const picks: string[] = [];
  let previous = lastId;
  for (let step = 0; step < values.length; step++) {
    previous = selectVariant(usable, previous, rng);
    picks.push(previous);
  }
  return picks;
}

describe("selectVariant properties", () => {
  // Feature: mateklamar-horror-experience, Property 6: For any generated
  // random-number stream and any set of Usable_Scare_Variants, selectVariant
  // returns a variant from the usable set that differs from the immediately
  // previous variant whenever at least 2 usable variants exist; returns the
  // previous variant only when it is the sole usable variant; returns the
  // fallback id when the usable set is empty; and always returns the same
  // variant for the same (usable, previous, rngValue) input.
  // **Validates: Requirements 7.2, 7.7, 7.9, 7.12, 20.3**
  it("excludes the previous variant and falls back safely", () => {
    fc.assert(
      fc.property(caseArb, rngStreamArb, ({ usable, lastId }, stream) => {
        const unique = [...new Set(usable)];

        // One selection with the first rng value.
        const single = replay(stream);
        const result = selectVariant(usable, lastId, single.rng);

        if (unique.length === 0) {
          // Empty set: the fallback, with no rng draw (Req 7.12).
          expect(result).toBe(FALLBACK_VARIANT_ID);
          expect(single.draws()).toBe(0);
        } else if (unique.length === 1) {
          // Sole usable variant: chosen even when it was the previous one.
          expect(result).toBe(unique[0]);
          expect(single.draws()).toBe(1);
        } else {
          // 2 or more usable: a usable variant other than the previous one
          // (Req 7.2, 7.9).
          expect(unique).toContain(result);
          expect(result).not.toBe(lastId);
          expect(single.draws()).toBe(1);
        }

        // Same (usable, previous, rngValue) gives the same variant (Req 7.7).
        const value = stream[0];
        expect(selectVariant(usable, lastId, () => value)).toBe(
          selectVariant(usable, lastId, () => value),
        );

        // Same rng sequence gives the same sequence of variants (Req 7.7).
        const picks = chain(usable, lastId, stream);
        expect(chain(usable, lastId, stream)).toEqual(picks);

        // Within a chain, every pick is usable (or the fallback when nothing
        // is) and no pick repeats the one before it while 2 or more variants
        // are usable (Req 7.2).
        let previous = lastId;
        for (const pick of picks) {
          if (unique.length === 0) {
            expect(pick).toBe(FALLBACK_VARIANT_ID);
          } else {
            expect(unique).toContain(pick);
          }
          if (unique.length >= 2) {
            expect(pick).not.toBe(previous);
          }
          previous = pick;
        }

        // Uniformity (Req 7.2): an evenly spaced sweep of [0, 1) lands on
        // every eligible candidate exactly the same number of times.
        if (unique.length > 0) {
          const candidates =
            unique.length > 1 ? unique.filter((id) => id !== lastId) : unique;
          const perCandidate = 20;
          const steps = candidates.length * perCandidate;
          const counts = new Map<string, number>();
          for (let i = 0; i < steps; i++) {
            const v = (i + 0.5) / steps;
            const pick = selectVariant(usable, lastId, () => v);
            counts.set(pick, (counts.get(pick) ?? 0) + 1);
          }
          expect([...counts.keys()].sort()).toEqual([...candidates].sort());
          for (const count of counts.values()) {
            expect(count).toBe(perCandidate);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
