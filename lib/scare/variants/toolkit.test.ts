/**
 * Unit tests for the shared scare toolkit.
 *
 * Timeline tests use real GSAP in jsdom. Each built timeline is paused right
 * away and driven with `totalTime()`, which renders synchronously and fires
 * callbacks, so no test depends on the ticker or wall-clock time. The
 * fast-check checks below are unit-level properties of the toolkit, not the
 * numbered design properties (Property 7 lives in task 8.11).
 */
import fc from "fast-check";
import gsap from "gsap";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isFlashSafe,
  maxFlashesPerSecond,
  maxRedFraction,
  type LuminanceKeyframe,
} from "@/lib/safety/luminance";
import {
  MIN_OPPOSING_GAP_MS,
  ScareBuildError,
  animatedProperties,
  buildScareTimeline,
  clampTrack,
  createSvgRoot,
  opacityForLuminance,
  reducedReveal,
  scaleByIntensity,
  svg,
  trackDuration,
  veilLuminance,
  type ScareTimeline,
  type ScareTimelineOptions,
} from "./toolkit";

const kf = (t: number, luminance: number, redFraction = 0) => ({
  t,
  luminance,
  redFraction,
});

/* -------------------------------------------------------------------------- */
/* clampTrack                                                                 */
/* -------------------------------------------------------------------------- */

const scalar = (min: number, max: number) =>
  fc.oneof(
    { weight: 9, arbitrary: fc.double({ min, max, noNaN: true }) },
    {
      weight: 1,
      arbitrary: fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY),
    },
  );

/** Arbitrary keyframes: any order, ties, out-of-range and non-finite values. */
const looseTrack = fc.array(
  fc.record({
    t: scalar(-100, 4000),
    luminance: scalar(-0.5, 1.5),
    redFraction: scalar(-0.5, 1.5),
  }),
  { maxLength: 40 },
);

/** Dense strobes: alternating extremes 0–120 ms apart, the worst case. */
const strobeTrack = fc
  .array(
    fc.tuple(fc.integer({ min: 0, max: 120 }), fc.double({ min: 0, max: 1 })),
    { minLength: 2, maxLength: 40 },
  )
  .map((steps) => {
    let t = 0;
    return steps.map(([gap, value], i) => {
      t += gap;
      return kf(t, i % 2 === 0 ? value : 1 - value, value);
    });
  });

const anyTrack = fc.oneof(looseTrack, strobeTrack);

/** Times of the turning points (plateau ends) of a sorted track. */
function extremaTimes(track: readonly LuminanceKeyframe[]): number[] {
  const times: number[] = [];
  let direction = 0;
  track.forEach((point, i) => {
    const previous = track[i - 1];
    if (previous === undefined) return;
    const step = Math.sign(point.luminance - previous.luminance);
    if (step !== 0 && step !== direction) {
      times.push(previous.t);
      direction = step;
    }
  });
  return times;
}

describe("clampTrack", () => {
  it("unit-level check: any track comes out flash-safe (≤ 3 flashes/s, red ≤ 0.25)", () => {
    fc.assert(
      fc.property(anyTrack, (track) => {
        const clamped = clampTrack(track);
        expect(maxFlashesPerSecond(clamped)).toBeLessThanOrEqual(3);
        expect(maxRedFraction(clamped)).toBeLessThanOrEqual(0.25);
        expect(isFlashSafe(clamped).ok).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("unit-level check: is idempotent", () => {
    fc.assert(
      fc.property(anyTrack, (track) => {
        const once = clampTrack(track);
        expect(clampTrack(once)).toEqual(once);
      }),
      { numRuns: 200 },
    );
  });

  it("spaces a 50 ms strobe so opposing extrema sit ≥ 334 ms apart", () => {
    const strobe = Array.from({ length: 10 }, (_, i) =>
      kf(i * 50, i % 2 === 0 ? 0 : 1),
    );
    expect(maxFlashesPerSecond(strobe)).toBeGreaterThan(3);

    const clamped = clampTrack(strobe);

    expect(maxFlashesPerSecond(clamped)).toBeLessThanOrEqual(3);
    const ends = clamped.map((k) => k.t);
    for (let i = 1; i < ends.length; i += 1) {
      expect((ends[i] ?? 0) - (ends[i - 1] ?? 0)).toBeGreaterThanOrEqual(
        MIN_OPPOSING_GAP_MS - 1e-6,
      );
    }
  });

  it("keeps every pair of consecutive extrema ≥ 334 ms apart", () => {
    fc.assert(
      fc.property(strobeTrack, (track) => {
        const times = extremaTimes(clampTrack(track));
        for (let i = 1; i < times.length; i += 1) {
          expect((times[i] ?? 0) - (times[i - 1] ?? 0)).toBeGreaterThanOrEqual(
            MIN_OPPOSING_GAP_MS - 1e-6,
          );
        }
      }),
      { numRuns: 200 },
    );
  });

  it("sorts, drops non-finite times, and clamps luminance and red", () => {
    const clamped = clampTrack([
      kf(500, 1.4, 0.9),
      kf(Number.NaN, 0.5),
      kf(-20, -1, Number.NaN),
      kf(900, Number.NaN, 0.1),
    ]);
    expect(clamped).toEqual([kf(0, 0, 0), kf(500, 1, 0.25), kf(900, 0, 0.1)]);
  });

  it("leaves a compliant track unchanged", () => {
    const track = [kf(0, 0), kf(400, 0.3, 0.1), kf(800, 0.3), kf(1300, 0.05)];
    expect(clampTrack(track)).toEqual(track);
    expect(trackDuration(track)).toBe(1300);
    expect(trackDuration([])).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* scaleByIntensity                                                           */
/* -------------------------------------------------------------------------- */

describe("scaleByIntensity", () => {
  const bounds = fc.tuple(
    fc.double({ min: -5000, max: 5000, noNaN: true }),
    fc.double({ min: -5000, max: 5000, noNaN: true }),
  );

  it("unit-level check: is non-decreasing and stays within [min, max]", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8 }),
        fc.double({ min: -3, max: 12, noNaN: true }),
        fc.double({ min: -3, max: 12, noNaN: true }),
        bounds,
        (total, a, b, [min, max]) => {
          const [lowLevel, highLevel] = a <= b ? [a, b] : [b, a];
          const low = scaleByIntensity(lowLevel, total, min, max);
          const high = scaleByIntensity(highLevel, total, min, max);
          expect(low).toBeLessThanOrEqual(high);
          for (const value of [low, high]) {
            expect(value).toBeGreaterThanOrEqual(Math.min(min, max));
            expect(value).toBeLessThanOrEqual(Math.max(min, max));
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it("gives min at level 0, max at N − 1 and N, strictly growing in between", () => {
    const total = 5;
    expect(scaleByIntensity(0, total, 1200, 2400)).toBe(1200);
    expect(scaleByIntensity(total - 1, total, 1200, 2400)).toBe(2400);
    expect(scaleByIntensity(total, total, 1200, 2400)).toBe(2400);
    const levels = [0, 1, 2, 3, 4].map((k) =>
      scaleByIntensity(k, total, 1200, 2400),
    );
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i] ?? 0).toBeGreaterThan(levels[i - 1] ?? 0);
    }
  });

  it("handles NaN levels, tiny totals, and rejects non-finite bounds", () => {
    expect(scaleByIntensity(Number.NaN, 5, 0.2, 0.8)).toBe(0.2);
    expect(scaleByIntensity(0, 1, 0.2, 0.8)).toBe(0.2);
    expect(scaleByIntensity(1, 1, 0.2, 0.8)).toBe(0.8);
    expect(scaleByIntensity(3, 0, 0.2, 0.8)).toBe(0.8);
    expect(scaleByIntensity(2, 5, 0.8, 0.2)).toBe(0.5);
    expect(() => scaleByIntensity(1, 5, 0, Number.NaN)).toThrow(RangeError);
  });
});

/* -------------------------------------------------------------------------- */
/* Luminance binding                                                          */
/* -------------------------------------------------------------------------- */

describe("opacityForLuminance", () => {
  const lo = veilLuminance(0);
  const hi = veilLuminance(1);

  it("unit-level check: a bone veil at that opacity reproduces the luminance", () => {
    fc.assert(
      fc.property(fc.double({ min: lo, max: hi, noNaN: true }), (luminance) => {
        expect(veilLuminance(opacityForLuminance(luminance))).toBeCloseTo(
          luminance,
          9,
        );
      }),
      { numRuns: 200 },
    );
  });

  it("clamps outside the reachable range", () => {
    expect(opacityForLuminance(0)).toBe(0);
    expect(opacityForLuminance(Number.NaN)).toBe(0);
    expect(opacityForLuminance(1)).toBe(1);
    expect(opacityForLuminance(0.1)).toBeLessThan(opacityForLuminance(0.3));
  });
});

/* -------------------------------------------------------------------------- */
/* buildScareTimeline                                                         */
/* -------------------------------------------------------------------------- */

interface StubMedia {
  setReduce(next: boolean): void;
  listenerCount(): number;
}

function stubMatchMedia(initialReduce: boolean): StubMedia {
  let reduce = initialReduce;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return query.includes("reduce") && reduce;
    },
    addListener: (fn: () => void) => listeners.add(fn),
    removeListener: (fn: () => void) => listeners.delete(fn),
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
  return {
    setReduce(next) {
      reduce = next;
      listeners.forEach((fn) => fn());
    },
    listenerCount: () => listeners.size,
  };
}

const TRACK = [kf(0, 0), kf(400, 0.2), kf(800, 0.02)];

const built: ScareTimeline[] = [];

function play(overrides: Partial<ScareTimelineOptions> = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const requestCue = vi.fn<(id: string) => void>();
  const onComplete = vi.fn<() => void>();
  const full = vi.fn<NonNullable<ScareTimelineOptions["full"]>>();
  const reduced = vi.fn<NonNullable<ScareTimelineOptions["reduced"]>>();
  const scare = buildScareTimeline(root, TRACK, {
    variantId: "test-variant",
    requestCue,
    onComplete,
    reducedMotion: false,
    full,
    reduced,
    ...overrides,
  });
  scare.timeline.pause();
  built.push(scare);
  return { root, scare, requestCue, onComplete, full, reduced };
}

function veilOpacity(root: Element): number {
  const veil = root.querySelector<HTMLElement>("[data-scare-veil]");
  return Number.parseFloat(veil?.style.opacity ?? "NaN");
}

afterEach(() => {
  built.splice(0).forEach((scare) => scare.stop());
  Reflect.deleteProperty(window, "matchMedia");
  document.body.innerHTML = "";
});

describe("buildScareTimeline", () => {
  it("requests the cue exactly once, on the first tick, not at build", () => {
    const { scare, requestCue } = play();
    expect(requestCue).not.toHaveBeenCalled();

    scare.timeline.totalTime(0.05);
    expect(requestCue).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledWith("test-variant");

    scare.timeline.totalTime(0.6);
    scare.timeline.progress(1);
    expect(requestCue).toHaveBeenCalledTimes(1);
  });

  it("calls onComplete once at the end of the main sequence", () => {
    const { scare, onComplete } = play();
    scare.timeline.totalTime(0.5);
    expect(onComplete).not.toHaveBeenCalled();

    scare.timeline.progress(1);
    scare.timeline.progress(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("keeps playing when the cue request throws", () => {
    const { scare, onComplete } = play({
      requestCue: () => {
        throw new Error("no audio");
      },
    });
    expect(() => scare.timeline.totalTime(0.05)).not.toThrow();
    scare.timeline.progress(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("drives a bone veil's opacity from the luminance track", () => {
    const { root, scare } = play();
    expect(veilOpacity(root)).toBeCloseTo(opacityForLuminance(0), 4);

    scare.timeline.totalTime(0.4);
    expect(veilOpacity(root)).toBeCloseTo(opacityForLuminance(0.2), 4);

    scare.timeline.totalTime(0.8);
    expect(veilOpacity(root)).toBeCloseTo(opacityForLuminance(0.02), 4);
  });

  it("binds the track to a caller's lumaTarget instead of creating a veil", () => {
    const art = document.createElement("div");
    const { root, scare } = play({ lumaTarget: art });
    expect(root.querySelector("[data-scare-veil]")).toBeNull();

    scare.timeline.totalTime(0.4);
    expect(Number.parseFloat(art.style.opacity)).toBeCloseTo(
      opacityForLuminance(0.2),
      4,
    );
  });

  it("stop() kills the sequence, removes the veil, and is idempotent", () => {
    const { root, scare, onComplete, requestCue } = play();
    scare.stop();

    expect(root.querySelector("[data-scare-veil]")).toBeNull();
    expect(scare.timeline.isActive()).toBe(false);
    expect(() => scare.stop()).not.toThrow();
    scare.timeline.progress(1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(requestCue).not.toHaveBeenCalled();
  });

  it("builds the full branch by default and pads it to 1200 ms", () => {
    const { scare, full, reduced } = play();
    expect(scare.reduced).toBe(false);
    expect(full).toHaveBeenCalledTimes(1);
    expect(reduced).not.toHaveBeenCalled();
    expect(scare.durationMs).toBeGreaterThanOrEqual(1200);
  });

  it("builds the reduced branch when the controller flag is set", () => {
    const { scare, full, reduced } = play({ reducedMotion: true });
    expect(scare.reduced).toBe(true);
    expect(reduced).toHaveBeenCalledTimes(1);
    expect(full).not.toHaveBeenCalled();
  });

  it("builds the reduced branch when the media query matches at play time", () => {
    stubMatchMedia(true);
    const { scare, full, reduced } = play();
    expect(scare.reduced).toBe(true);
    expect(reduced).toHaveBeenCalledTimes(1);
    expect(full).not.toHaveBeenCalled();
  });

  it("ignores media changes during a scare and applies them to the next play", () => {
    const media = stubMatchMedia(false);
    const first = play();
    expect(media.listenerCount()).toBe(0);

    media.setReduce(true);
    expect(first.full).toHaveBeenCalledTimes(1);
    expect(first.reduced).not.toHaveBeenCalled();
    first.scare.timeline.totalTime(0.4);
    expect(veilOpacity(first.root)).toBeCloseTo(opacityForLuminance(0.2), 4);

    const next = play();
    expect(next.scare.reduced).toBe(true);
  });

  it("keeps a reduced reveal opacity-only and within 300–1000 ms", () => {
    const { scare } = play({
      reducedMotion: true,
      reduced: (tl, { root }) => {
        const art = root.appendChild(document.createElement("div"));
        reducedReveal(tl, art, 600);
      },
    });
    const props = animatedProperties(scare.timeline);
    for (const moved of ["x", "y", "scale", "rotation"]) {
      expect(props.has(moved)).toBe(false);
    }
    expect(props).toEqual(new Set(["opacity", "autoAlpha"]));
    expect(scare.durationMs).toBeGreaterThanOrEqual(300);
    expect(scare.durationMs).toBeLessThanOrEqual(1000);
  });

  it("clamps reducedReveal durations into 300–1000 ms", () => {
    const tl = gsapTimelineForTest();
    const target = document.createElement("div");
    expect(reducedReveal(tl, target, 50)).toBe(300);
    expect(reducedReveal(tl, target, 5000)).toBe(1000);
    expect(reducedReveal(tl, target, Number.NaN)).toBe(300);
    tl.kill();
  });

  it("reports full-branch motion through animatedProperties", () => {
    const { scare } = play({
      full: (tl, { root }) => {
        const art = root.appendChild(document.createElement("div"));
        tl.to(art, { scale: 1.08, x: 10, duration: 1.5 }, 0);
      },
    });
    const props = animatedProperties(scare.timeline);
    expect(props.has("scale")).toBe(true);
    expect(props.has("x")).toBe(true);
    expect(scare.durationMs).toBeCloseTo(1500, 5);
  });

  it("throws ScareBuildError and cleans up when the branch throws", () => {
    const root = document.createElement("div");
    const onComplete = vi.fn();
    const attempt = () =>
      buildScareTimeline(root, TRACK, {
        variantId: "broken",
        requestCue: vi.fn(),
        onComplete,
        reducedMotion: false,
        full: () => {
          throw new Error("bad art");
        },
      });

    expect(attempt).toThrow(ScareBuildError);
    expect(root.querySelector("[data-scare-veil]")).toBeNull();
    expect(onComplete).not.toHaveBeenCalled();
  });
});

function gsapTimelineForTest() {
  return gsap.timeline({ paused: true });
}

/* -------------------------------------------------------------------------- */
/* SVG builders                                                               */
/* -------------------------------------------------------------------------- */

describe("svg builders", () => {
  it("creates a decorative SVG root with SVG-namespace children", () => {
    const parent = document.createElement("div");
    const root = createSvgRoot(parent, "0 0 100 100");
    root.append(svg("path", { d: "M0 0L10 10", stroke: "currentColor" }));

    expect(parent.firstChild).toBe(root);
    expect(root.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.getAttribute("focusable")).toBe("false");
    expect(root.getAttribute("viewBox")).toBe("0 0 100 100");
    const path = root.querySelector("path");
    expect(path?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(path?.getAttribute("d")).toBe("M0 0L10 10");
  });
});
