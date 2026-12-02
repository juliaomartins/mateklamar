import { MAX_INTENSITY_LEVEL } from "@/lib/design/tokens";

// Which suspense layers play, and how loud, at each Intensity_Level (Req 9.4).
// Pure data and one pure lookup: no audio code, so it is testable on its own.

/** The suspense beds, in the order they enter. Voices live in voices.ts. */
export const SUSPENSE_LAYER_IDS = [
  "sub-pulse",
  "tension-strings",
  "breath-swell",
  "high-whine",
] as const;

export type SuspenseLayerId = (typeof SUSPENSE_LAYER_IDS)[number];

export interface SuspenseLayerPlan {
  readonly id: SuspenseLayerId;
  /** Layer gain before the suspense bus; the limiter sits after the mix. */
  readonly gain: number;
}

export interface SuspensePlan {
  /** The level actually applied, after clamping. */
  readonly level: number;
  readonly layers: readonly SuspenseLayerPlan[];
}

/**
 * One step per level: levels 1-4 each add a layer, level 5 raises the sub
 * pulse. Every step therefore adds a layer or raises a shared one (Property
 * 14). Gains stay at or below 0.16 so the full stack sums under 0.5.
 *
 * | Level | sub-pulse | tension-strings | breath-swell | high-whine |
 * | ----- | --------- | --------------- | ------------ | ---------- |
 * | 0     | -         | -               | -            | -          |
 * | 1     | 0.10      | -               | -            | -          |
 * | 2     | 0.10      | 0.07            | -            | -          |
 * | 3     | 0.10      | 0.07            | 0.06         | -          |
 * | 4     | 0.10      | 0.07            | 0.06         | 0.035      |
 * | 5     | 0.16      | 0.07            | 0.06         | 0.035      |
 */
const PLANS: readonly SuspensePlan[] = [
  { level: 0, layers: [] },
  { level: 1, layers: [{ id: "sub-pulse", gain: 0.1 }] },
  {
    level: 2,
    layers: [
      { id: "sub-pulse", gain: 0.1 },
      { id: "tension-strings", gain: 0.07 },
    ],
  },
  {
    level: 3,
    layers: [
      { id: "sub-pulse", gain: 0.1 },
      { id: "tension-strings", gain: 0.07 },
      { id: "breath-swell", gain: 0.06 },
    ],
  },
  {
    level: 4,
    layers: [
      { id: "sub-pulse", gain: 0.1 },
      { id: "tension-strings", gain: 0.07 },
      { id: "breath-swell", gain: 0.06 },
      { id: "high-whine", gain: 0.035 },
    ],
  },
  {
    level: 5,
    layers: [
      { id: "sub-pulse", gain: 0.16 },
      { id: "tension-strings", gain: 0.07 },
      { id: "breath-swell", gain: 0.06 },
      { id: "high-whine", gain: 0.035 },
    ],
  },
];

/**
 * Clamps any number to a valid level: NaN and anything below 0 become 0,
 * fractions round down, and anything above the top level becomes the top
 * level (`MAX_INTENSITY_LEVEL`, or the last authored plan if that is lower).
 */
function clampLevel(level: number): number {
  const top = Math.min(MAX_INTENSITY_LEVEL, PLANS.length - 1);
  if (Number.isNaN(level)) return 0;
  return Math.min(top, Math.max(0, Math.floor(level)));
}

/** The suspense layers and gains for an Intensity_Level (clamped, see above). */
export function suspensePlan(level: number): SuspensePlan {
  return PLANS[clampLevel(level)];
}
