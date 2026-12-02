/**
 * Flash-safety analysis for luminance tracks (Requirements 7.14, 8.1, 8.2).
 *
 * Every animated sequence that can light the viewport (scare variants, the
 * final reveal) declares a luminance track. The same track drives the
 * animation and is checked here, so the proof binds the real animation.
 *
 * Domain core: pure functions only. No React, DOM, GSAP, or audio imports.
 *
 * ## Counting rule (deliberately conservative)
 *
 * WCAG 2.2 defines a Flash as "a pair of opposing changes in relative
 * luminance of 10% or more of the maximum relative luminance". This module
 * counts them as follows:
 *
 * 1. **Normalize.** Keyframes are stably sorted by `t`. Keyframes sharing a
 *    timestamp keep their input order and are treated as an instant step
 *    through every value, so a zero-duration spike still counts.
 * 2. **Changes.** The track is reduced to alternating luminance extrema with
 *    a 0.1 hysteresis: a turn is confirmed only when luminance moves at least
 *    0.1 back from the running extremum. Each excursion between consecutive
 *    extrema is one change, and every change is at least 0.1. Jitter below
 *    0.1 is ignored, but a 0.1 move hidden behind jitter is still found
 *    because the running low/high are tracked. A float tolerance of 1e-9
 *    makes changes of exactly 0.1 count (0.3 - 0.2 is 0.0999…98 in IEEE 754).
 * 3. **Timing.** A change occupies the closed interval from the last time
 *    the track sat at its starting extremum to the first time it reaches its
 *    ending extremum. This covers both linear and stepped interpolation.
 * 4. **Windows.** A change counts toward every closed 1000 ms window that its
 *    interval touches, so events exactly 1000 ms apart share a window. A
 *    change straddling a window edge counts in full.
 * 5. **Flashes.** Consecutive changes always alternate direction, so `m`
 *    changes in a window contain `floor(m / 2)` disjoint opposing pairs. That
 *    is the Flash count for the window, maximised over every window.
 *
 * Simplifications that only ever over-count: the WCAG exemption for changes
 * whose darker state is at or above 0.80 luminance is not applied, and
 * partial overlap at window edges counts in full (at most +1 Flash).
 *
 * Saturated red is checked as the maximum simultaneous viewport fraction at
 * any keyframe, whether or not that red is flashing, which is stricter than
 * the WCAG red-flash threshold.
 *
 * Invalid input (non-finite values, or luminance / redFraction outside
 * 0..1) is reported as `Infinity` so it can never pass a safety check.
 */

/** One sample of a sequence's area-weighted viewport light over time. */
export interface LuminanceKeyframe {
  /** Time in milliseconds from the start of the sequence. */
  readonly t: number;
  /** Area-weighted WCAG relative luminance of the viewport, 0..1. */
  readonly luminance: number;
  /** Fraction of the viewport covered by saturated red, 0..1. */
  readonly redFraction: number;
}

export interface FlashSafetyReport {
  readonly ok: boolean;
  readonly maxFlashes: number;
  readonly maxRed: number;
}

/** WCAG 2.2: no more than 3 Flashes in any 1-second period. */
export const MAX_FLASHES_PER_SECOND = 3;
/** Requirement 8.2: saturated red covers at most 25% of the viewport. */
export const MAX_RED_FRACTION = 0.25;
/** A change of at least 10% of maximum relative luminance (1.0). */
export const FLASH_LUMINANCE_THRESHOLD = 0.1;
export const FLASH_WINDOW_MS = 1000;

const EPSILON = 1e-9;
const THRESHOLD = FLASH_LUMINANCE_THRESHOLD - EPSILON;

interface LuminanceChange {
  readonly start: number;
  readonly end: number;
}

function isUnitInterval(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function sortByTime(
  track: readonly LuminanceKeyframe[],
): readonly LuminanceKeyframe[] {
  // Array.prototype.sort is stable, so same-t keyframes keep input order.
  return [...track].sort((a, b) => a.t - b.t);
}

/** Step 2 and 3 of the counting rule: alternating changes of ≥ 0.1. */
function luminanceChanges(
  track: readonly LuminanceKeyframe[],
): LuminanceChange[] {
  const points = sortByTime(track);
  const first = points[0];
  if (first === undefined) return [];

  const changes: LuminanceChange[] = [];
  let direction: -1 | 0 | 1 = 0;

  // While direction is unknown: running low and high, with the last time seen.
  let low = first.luminance;
  let lowLast = first.t;
  let high = first.luminance;
  let highLast = first.t;

  // Once direction is known: the extremum we left, and the running candidate.
  let departedAt = first.t;
  let candidate = first.luminance;
  let candidateFirst = first.t;
  let candidateLast = first.t;

  const startRun = (dir: 1 | -1, from: number, value: number, t: number) => {
    direction = dir;
    departedAt = from;
    candidate = value;
    candidateFirst = t;
    candidateLast = t;
  };

  for (const { t, luminance: value } of points.slice(1)) {
    if (direction === 0) {
      if (value - low >= THRESHOLD) startRun(1, lowLast, value, t);
      else if (high - value >= THRESHOLD) startRun(-1, highLast, value, t);
      else {
        if (value <= low) [low, lowLast] = [value, t];
        if (value >= high) [high, highLast] = [value, t];
      }
      continue;
    }

    const extends_ = direction === 1 ? value > candidate : value < candidate;
    if (extends_) {
      candidate = value;
      candidateFirst = t;
      candidateLast = t;
    } else if (value === candidate) {
      candidateLast = t;
    } else if (Math.abs(candidate - value) >= THRESHOLD) {
      changes.push({ start: departedAt, end: candidateFirst });
      startRun(direction === 1 ? -1 : 1, candidateLast, value, t);
    }
    // Otherwise: a reversal smaller than the threshold, ignored as jitter.
  }

  if (direction !== 0) changes.push({ start: departedAt, end: candidateFirst });
  return changes;
}

/**
 * The largest number of Flashes in any closed 1000 ms window of the track,
 * using the counting rule documented at the top of this module.
 */
export function maxFlashesPerSecond(
  track: readonly LuminanceKeyframe[],
): number {
  const valid = track.every(
    (k) => Number.isFinite(k.t) && isUnitInterval(k.luminance),
  );
  if (!valid) return Number.POSITIVE_INFINITY;

  // Change intervals are sorted and interior-disjoint, so the changes touching
  // a window form a contiguous run i..j, feasible when start[j] - end[i] is at
  // most the window length. Two pointers find the longest such run.
  const changes = luminanceChanges(track);
  let maxChanges = 0;
  let j = 0;
  for (let i = 0; i < changes.length; i += 1) {
    const windowEnd = (changes[i]?.end ?? 0) + FLASH_WINDOW_MS;
    if (j < i) j = i;
    while (
      j + 1 < changes.length &&
      (changes[j + 1]?.start ?? 0) <= windowEnd
    ) {
      j += 1;
    }
    maxChanges = Math.max(maxChanges, j - i + 1);
  }
  return Math.floor(maxChanges / 2);
}

/** The largest simultaneous saturated-red viewport fraction in the track. */
export function maxRedFraction(track: readonly LuminanceKeyframe[]): number {
  let max = 0;
  for (const { redFraction } of track) {
    if (!isUnitInterval(redFraction)) return Number.POSITIVE_INFINITY;
    max = Math.max(max, redFraction);
  }
  return max;
}

export function isFlashSafe(
  track: readonly LuminanceKeyframe[],
): FlashSafetyReport {
  const maxFlashes = maxFlashesPerSecond(track);
  const maxRed = maxRedFraction(track);
  return {
    ok: maxFlashes <= MAX_FLASHES_PER_SECOND && maxRed <= MAX_RED_FRACTION,
    maxFlashes,
    maxRed,
  };
}

/** Throws a descriptive error when the track breaks either limit. */
export function assertFlashSafe(
  track: readonly LuminanceKeyframe[],
  label = "luminance track",
): void {
  const { ok, maxFlashes, maxRed } = isFlashSafe(track);
  if (ok) return;
  throw new Error(
    `${label} is not flash-safe: ${maxFlashes} flashes in one second ` +
      `(limit ${MAX_FLASHES_PER_SECOND}), saturated red ${maxRed} of the ` +
      `viewport (limit ${MAX_RED_FRACTION})`,
  );
}
