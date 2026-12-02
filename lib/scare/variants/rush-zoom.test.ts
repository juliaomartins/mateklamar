/**
 * Unit tests for the `rush-zoom` Scare_Variant.
 *
 * Real GSAP in jsdom. Each timeline is paused right after `play()` and driven
 * with `totalTime()` / `progress()`, which render synchronously, so no test
 * waits on the ticker or wall-clock time. `matchMedia` is stubbed before GSAP
 * loads so the reduced-motion query can be flipped per test.
 */
import gsap from "gsap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { isFlashSafe } from "@/lib/safety/luminance";
import { getScareVariants } from "@/lib/scare/registry";
import type { ScareContext } from "@/lib/scare/types";
import {
  RUSH_ZOOM_ID,
  rushStingerGain,
  rushZoom,
  rushZoomDistance,
  type RushZoomHandle,
} from "@/lib/scare/variants/rush-zoom";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  clampTrack,
  opacityForLuminance,
  trackDuration,
} from "@/lib/scare/variants/toolkit";

const media = vi.hoisted(() => {
  const state = { reduce: false };
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return query.includes("reduce") && state.reduce;
    },
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return state;
});

const N = CHALLENGES.length;
const LEVELS = Array.from({ length: N + 1 }, (_, level) => level);

const handles: RushZoomHandle[] = [];

function start(overrides: Partial<ScareContext> = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const requestCue = vi.fn<(id: string) => void>();
  const onMainSequenceEnd = vi.fn<() => void>();
  const ctx: ScareContext = {
    root,
    intensity: 0,
    reducedMotion: false,
    soundEnabled: true,
    requestCue,
    onMainSequenceEnd,
    ...overrides,
  };
  const handle = rushZoom.play(ctx);
  handle.timeline.pause();
  handles.push(handle);
  return { root, handle, requestCue, onMainSequenceEnd };
}

function figureOf(root: Element): HTMLElement {
  const figure = root.querySelector<HTMLElement>('[data-rush-zoom="figure"]');
  if (figure === null) throw new Error("figure layer missing");
  return figure;
}

const scaleOf = (target: Element) => Number(gsap.getProperty(target, "scale"));

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  media.reduce = false;
  document.body.innerHTML = "";
});

describe("rush-zoom variant", () => {
  it("registers under its id and is ready after prepare()", async () => {
    expect(rushZoom.id).toBe(RUSH_ZOOM_ID);
    expect(getScareVariants()).toContain(rushZoom);
    await rushZoom.prepare();
    expect(rushZoom.assetsReady).toBe(true);
  });

  it("builds decorative SVG art with aria-hidden and nothing focusable", () => {
    const { root } = start();
    const svgs = root.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThan(0);
    svgs.forEach((element) => {
      expect(element.getAttribute("aria-hidden")).toBe("true");
      expect(element.getAttribute("focusable")).toBe("false");
    });
    expect(root.querySelector("path")).not.toBeNull();
    expect(
      root.querySelector("button, a, input, [tabindex]:not([tabindex='-1'])"),
    ).toBeNull();
  });

  it("calls onMainSequenceEnd once and requests its cue once", () => {
    const { handle, onMainSequenceEnd, requestCue } = start();
    handle.timeline.totalTime(0.05);
    expect(requestCue).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledWith(RUSH_ZOOM_ID);

    handle.timeline.totalTime(1.5);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();

    handle.timeline.progress(1);
    handle.timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledTimes(1);
  });

  it("requests no cue with sound off and keeps the same timing", () => {
    const withSound = start();
    const silent = start({ soundEnabled: false });
    silent.handle.timeline.totalTime(0.05);
    silent.handle.timeline.progress(1);

    expect(silent.requestCue).not.toHaveBeenCalled();
    expect(silent.onMainSequenceEnd).toHaveBeenCalledTimes(1);
    expect(silent.handle.durationMs).toBe(withSound.handle.durationMs);
  });

  it("stop() kills the timeline, removes the art, and is idempotent", () => {
    const { root, handle, onMainSequenceEnd } = start();
    const figure = figureOf(root);
    handle.timeline.totalTime(0.6);
    handle.stop();

    expect(handle.timeline.isActive()).toBe(false);
    expect(gsap.getTweensOf(figure)).toHaveLength(0);
    expect(root.querySelector("svg")).toBeNull();
    expect(() => handle.stop()).not.toThrow();
    handle.timeline.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
  });

  it("rushes the figure from 1 / zoom distance to its near size", () => {
    const level = N - 1;
    const { root, handle } = start({ intensity: level });
    const figure = figureOf(root);

    expect(handle.reduced).toBe(false);
    expect(scaleOf(figure)).toBeCloseTo(1 / rushZoomDistance(level), 4);
    handle.timeline.totalTime(1.3);
    expect(scaleOf(figure)).toBeCloseTo(1, 4);
    handle.timeline.progress(1);
    expect(scaleOf(figure)).toBeGreaterThan(1);
    expect(scaleOf(figure)).toBeLessThanOrEqual(1.05);

    const props = animatedProperties(handle.timeline);
    expect(props.has("scale")).toBe(true);
    for (const forbidden of ["x", "y", "left", "top", "width", "height"]) {
      expect(props.has(forbidden)).toBe(false);
    }
  });

  it("drives the haze from the declared track, inside 1200–3000 ms", () => {
    const { root, handle } = start();
    const haze = root.querySelector<HTMLElement>('[data-rush-zoom="haze"]');
    const track = rushZoom.luminanceTrack(0, false);

    expect(handle.durationMs).toBeCloseTo(trackDuration(track), 5);
    expect(handle.durationMs).toBeGreaterThanOrEqual(
      SEQUENCE_BOUNDS_MS.full.min,
    );
    expect(handle.durationMs).toBeLessThanOrEqual(SEQUENCE_BOUNDS_MS.full.max);

    const peak = Math.max(...track.map((k) => k.luminance));
    handle.timeline.totalTime(1.3);
    expect(Number.parseFloat(haze?.style.opacity ?? "NaN")).toBeCloseTo(
      opacityForLuminance(peak),
      4,
    );
  });

  const reducedCases: {
    label: string;
    overrides: Partial<ScareContext>;
    reduceQuery: boolean;
  }[] = [
    {
      label: "the controller flag",
      overrides: { reducedMotion: true },
      reduceQuery: false,
    },
    { label: "the media query at play time", overrides: {}, reduceQuery: true },
  ];

  it.each(reducedCases)(
    "builds an opacity-only reveal at the near position under $label",
    ({ overrides, reduceQuery }) => {
      media.reduce = reduceQuery;
      const { root, handle } = start(overrides);
      const figure = figureOf(root);

      expect(handle.reduced).toBe(true);
      expect(handle.durationMs).toBeGreaterThanOrEqual(
        SEQUENCE_BOUNDS_MS.reduced.min,
      );
      expect(handle.durationMs).toBeLessThanOrEqual(
        SEQUENCE_BOUNDS_MS.reduced.max,
      );
      const props = animatedProperties(handle.timeline);
      for (const moved of ["x", "y", "scale", "rotation", "filter"]) {
        expect(props.has(moved)).toBe(false);
      }
      expect(scaleOf(figure)).toBe(1);
      handle.timeline.progress(1);
      expect(scaleOf(figure)).toBe(1);
      expect(Number.parseFloat(figure.style.opacity)).toBe(1);
    },
  );

  it("declares a clamped, flash-safe track at every level in both modes", () => {
    for (const reducedMotion of [false, true]) {
      for (const level of LEVELS) {
        const track = rushZoom.luminanceTrack(level, reducedMotion);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
      }
    }
  });

  it("scales zoom distance and stinger gain up with intensity", () => {
    for (const scaled of [rushZoomDistance, rushStingerGain]) {
      const values = LEVELS.map((level) => scaled(level));
      for (let i = 1; i < values.length; i += 1) {
        expect(values[i] ?? 0).toBeGreaterThanOrEqual(values[i - 1] ?? 0);
      }
      expect(scaled(N - 1)).toBeGreaterThan(scaled(0));
    }
  });
});
