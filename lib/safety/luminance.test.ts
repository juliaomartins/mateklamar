import { describe, expect, it } from "vitest";
import {
  assertFlashSafe,
  isFlashSafe,
  MAX_FLASHES_PER_SECOND,
  MAX_RED_FRACTION,
  maxFlashesPerSecond,
  maxRedFraction,
  type LuminanceKeyframe,
} from "./luminance";

function kf(t: number, luminance: number, redFraction = 0): LuminanceKeyframe {
  return { t, luminance, redFraction };
}

// One flash per entry in `times`: a short triangular pulse from `low` up to
// `high` and back, starting at the given time.
function pulses(
  times: readonly number[],
  { low = 0, high = 1, width = 20 } = {},
): LuminanceKeyframe[] {
  return times.flatMap((t) => [
    kf(t, low),
    kf(t + width / 2, high),
    kf(t + width, low),
  ]);
}

// A zero-duration spike: three keyframes sharing one timestamp.
function spikes(times: readonly number[]): LuminanceKeyframe[] {
  return times.flatMap((t) => [kf(t, 0), kf(t, 1), kf(t, 0)]);
}

describe("constants", () => {
  it("match the WCAG 2.2 limits in Requirements 7.14, 8.1 and 8.2", () => {
    expect(MAX_FLASHES_PER_SECOND).toBe(3);
    expect(MAX_RED_FRACTION).toBe(0.25);
  });
});

describe("maxFlashesPerSecond", () => {
  it("passes 3 flashes inside one second", () => {
    const track = pulses([0, 300, 600]);
    expect(maxFlashesPerSecond(track)).toBe(3);
    expect(isFlashSafe(track).ok).toBe(true);
  });

  it("fails 4 flashes inside one second", () => {
    const track = pulses([0, 250, 500, 750]);
    expect(maxFlashesPerSecond(track)).toBe(4);
    expect(isFlashSafe(track).ok).toBe(false);
  });

  it("does not count a 0.09 change as a Flash", () => {
    expect(
      maxFlashesPerSecond(pulses([0, 100, 200, 300], { high: 0.09 })),
    ).toBe(0);
  });

  it("counts a change of exactly 0.1 as a Flash, despite float rounding", () => {
    expect(maxFlashesPerSecond(pulses([0, 300], { high: 0.1 }))).toBe(2);
    // 0.3 - 0.2 === 0.09999999999999998 in IEEE 754
    expect(maxFlashesPerSecond(pulses([0, 300], { low: 0.2, high: 0.3 }))).toBe(
      2,
    );
  });

  it("ignores jitter below 0.1 around a level", () => {
    const track = Array.from({ length: 200 }, (_, i) =>
      kf(i * 5, i % 2 === 0 ? 0.5 : 0.59),
    );
    expect(maxFlashesPerSecond(track)).toBe(0);
  });

  it("finds a 0.1 change hidden behind sub-threshold jitter", () => {
    // 0.45 -> 0.56 is a rise of 0.11 even though neither value is 0.1 from 0.5.
    const track = [kf(0, 0.5), kf(10, 0.45), kf(20, 0.56), kf(30, 0.45)];
    expect(maxFlashesPerSecond(track)).toBe(1);
  });

  it("gives 0 flashes for monotonic ramps", () => {
    const up = Array.from({ length: 11 }, (_, i) => kf(i * 10, i / 10));
    const down = [...up].reverse().map((k, i) => kf(i * 10, k.luminance));
    expect(maxFlashesPerSecond(up)).toBe(0);
    expect(maxFlashesPerSecond(down)).toBe(0);
  });

  it("counts a slow fade up followed by a hard cut as one Flash", () => {
    expect(maxFlashesPerSecond([kf(0, 0), kf(3000, 1), kf(3000, 0)])).toBe(1);
  });

  it("gives 0 flashes for an empty track and a single keyframe", () => {
    expect(maxFlashesPerSecond([])).toBe(0);
    expect(maxFlashesPerSecond([kf(0, 1)])).toBe(0);
  });

  it("sorts unsorted keyframes by time before analysis", () => {
    const sorted = pulses([0, 250, 500, 750]);
    const shuffled = [...sorted].reverse();
    expect(maxFlashesPerSecond(shuffled)).toBe(maxFlashesPerSecond(sorted));
  });

  it("treats keyframes sharing a timestamp as an instant step, in input order", () => {
    expect(
      maxFlashesPerSecond([kf(0, 0), kf(100, 0), kf(100, 1), kf(100, 0)]),
    ).toBe(1);
  });

  it("counts flashes exactly 1000 ms apart in the same window", () => {
    expect(maxFlashesPerSecond(spikes([0, 1000]))).toBe(2);
    expect(maxFlashesPerSecond(spikes([0, 333, 666, 1000]))).toBe(4);
  });

  it("separates flashes more than 1000 ms apart", () => {
    expect(maxFlashesPerSecond(spikes([0, 1001]))).toBe(1);
    expect(maxFlashesPerSecond(spikes([0, 333, 666, 1001]))).toBe(3);
  });

  it("finds the worst window in a long track", () => {
    const track = [
      ...spikes([0, 2000, 4000]),
      ...spikes([6000, 6200, 6400, 6600]),
    ];
    expect(maxFlashesPerSecond(track)).toBe(4);
  });

  it("reports an invalid track as unsafe", () => {
    expect(maxFlashesPerSecond([kf(0, 0), kf(Number.NaN, 1)])).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(maxFlashesPerSecond([kf(0, 0), kf(10, 1.5)])).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(maxFlashesPerSecond([kf(0, -0.2)])).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("maxRedFraction", () => {
  it("returns the largest red fraction in the track", () => {
    expect(
      maxRedFraction([kf(0, 0, 0.1), kf(10, 0, 0.2), kf(20, 0, 0.05)]),
    ).toBe(0.2);
  });

  it("returns 0 for an empty track", () => {
    expect(maxRedFraction([])).toBe(0);
  });

  it("passes a red fraction of 0.25", () => {
    expect(isFlashSafe([kf(0, 0, 0.25)]).ok).toBe(true);
  });

  it("fails a red fraction of 0.26", () => {
    expect(isFlashSafe([kf(0, 0, 0.26)]).ok).toBe(false);
  });

  it("reports an invalid red fraction as unsafe", () => {
    expect(maxRedFraction([kf(0, 0, -0.1)])).toBe(Number.POSITIVE_INFINITY);
    expect(maxRedFraction([kf(0, 0, Number.NaN)])).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});

describe("isFlashSafe and assertFlashSafe", () => {
  it("reports both measurements", () => {
    expect(isFlashSafe([...pulses([0, 300]), kf(1000, 0, 0.2)])).toEqual({
      ok: true,
      maxFlashes: 2,
      maxRed: 0.2,
    });
  });

  it("assertFlashSafe returns quietly for a safe track", () => {
    expect(() => assertFlashSafe(pulses([0, 300, 600]))).not.toThrow();
  });

  it("assertFlashSafe throws with the label and measurements for an unsafe track", () => {
    expect(() =>
      assertFlashSafe(pulses([0, 250, 500, 750]), "rush-zoom"),
    ).toThrow(/rush-zoom.*4 flashes/);
    expect(() => assertFlashSafe([kf(0, 0, 0.26)], "the-dark")).toThrow(
      /the-dark.*0\.26/,
    );
  });
});
