import fc from "fast-check";

import { describe, expect, it } from "vitest";

import { suspensePlan, type SuspensePlan } from "@/lib/audio/suspensePlan";
import { MAX_INTENSITY_LEVEL } from "@/lib/design/tokens";

type PlanFn = (level: number) => SuspensePlan;

/** N: the top Intensity_Level, so adjacent pairs are (k, k+1) for 0 <= k < N. */
const N = MAX_INTENSITY_LEVEL;

const kArb = fc.integer({ min: 0, max: N - 1 });

/**
 * Checks one adjacent step k -> k+1 of `plan` and returns the first broken
 * rule, or null when the step is sound. The rules: plan(k+1) adds a layer id
 * absent from plan(k) or strictly raises a shared layer's gain; no layer at k
 * disappears at k+1; and no shared layer's gain decreases.
 */
function growthViolation(plan: PlanFn, k: number): string | null {
  const before = new Map(plan(k).layers.map((l) => [l.id, l.gain]));
  const after = new Map(plan(k + 1).layers.map((l) => [l.id, l.gain]));

  for (const id of before.keys()) {
    if (!after.has(id)) return `layer ${id} disappears at level ${k + 1}`;
  }

  let grew = false;
  for (const [id, gain] of after) {
    const previous = before.get(id);
    if (previous === undefined) {
      grew = true;
    } else if (gain < previous) {
      return `layer ${id} gain drops from ${previous} to ${gain} at level ${k + 1}`;
    } else if (gain > previous) {
      grew = true;
    }
  }

  return grew
    ? null
    : `level ${k + 1} neither adds a layer nor raises a shared gain`;
}

function growthProperty(plan: PlanFn) {
  return fc.property(kArb, (k) => growthViolation(plan, k) === null);
}

/** A plan edited so level `at + 1` repeats level `at`. */
function repeatLevel(at: number): PlanFn {
  return (level) => (level === at + 1 ? suspensePlan(at) : suspensePlan(level));
}

/** A plan edited so level `at + 1` halves the gain of one layer shared with `at`. */
function lowerSharedGain(at: number): PlanFn {
  return (level) => {
    const plan = suspensePlan(level);
    if (level !== at + 1) return plan;
    const shared = new Set(suspensePlan(at).layers.map((l) => l.id));
    const target = plan.layers.find((l) => shared.has(l.id));
    return {
      ...plan,
      layers: plan.layers.map((l) =>
        l === target ? { ...l, gain: l.gain / 2 } : l,
      ),
    };
  };
}

describe("suspense plan properties", () => {
  // Feature: mateklamar-horror-experience, Property 14: For any two adjacent
  // Intensity_Levels k and k+1 (0 ≤ k < N) while the Sound_Preference is
  // `enabled`, `suspensePlan(k+1)` either contains a suspense-layer id absent
  // from `suspensePlan(k)` or assigns some shared layer a strictly higher gain
  // than at level k.
  // **Validates: Requirements 9.4**
  it("adds a layer or raises a shared gain at every adjacent level, never dropping or lowering one", () => {
    fc.assert(
      fc.property(kArb, (k) => {
        expect(growthViolation(suspensePlan, k)).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  it("fails against a plan that repeats one level", () => {
    for (let at = 0; at < N; at++) {
      const result = fc.check(growthProperty(repeatLevel(at)), {
        numRuns: 100,
      });
      expect(result.failed).toBe(true);
      expect(result.counterexample).toEqual([at]);
    }
  });

  it("fails against a plan that lowers a shared gain", () => {
    // From level 1 up, level k already has a layer that k+1 shares.
    for (let at = 1; at < N; at++) {
      const result = fc.check(growthProperty(lowerSharedGain(at)), {
        numRuns: 100,
      });
      expect(result.failed).toBe(true);
      expect(result.counterexample).toEqual([at]);
    }
  });
});
