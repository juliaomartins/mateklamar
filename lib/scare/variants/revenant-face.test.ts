/**
 * Unit tests for the `revenant-face` Scare_Variant.
 *
 * Real GSAP in jsdom. Each test finds the timeline `play()` added to the
 * global timeline, pauses it, and drives it with `progress()`, which renders
 * synchronously and fires callbacks, so nothing waits on the ticker.
 */
import gsap from "gsap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { color } from "@/lib/design/tokens";
import { isFlashSafe } from "@/lib/safety/luminance";
import { getScareVariants } from "@/lib/scare/registry";
import type { ScareContext, ScareHandle } from "@/lib/scare/types";
import {
  REVENANT_FACE_BOUNDS,
  revenantFace,
  revenantFaceParams,
} from "@/lib/scare/variants/revenant-face";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  clampTrack,
  trackDuration,
} from "@/lib/scare/variants/toolkit";

// jsdom has no matchMedia; GSAP's matchMedia reads it at play time. A test
// flips `media.reduce` to make only the reduce query match.
const media = vi.hoisted(() => {
  const state = { reduce: false };
  window.matchMedia = (query: string): MediaQueryList => ({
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
  });
  return state;
});

const N = CHALLENGES.length;
const handles: ScareHandle[] = [];

function play(overrides: Partial<ScareContext> = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const onMainSequenceEnd = vi.fn<() => void>();
  const requestCue = vi.fn<(id: string) => void>();
  const before = new Set(gsap.globalTimeline.getChildren(false, false, true));
  const handle = revenantFace.play({
    root,
    intensity: 0,
    reducedMotion: false,
    soundEnabled: true,
    requestCue,
    onMainSequenceEnd,
    ...overrides,
  });
  handles.push(handle);
  const added = gsap.globalTimeline
    .getChildren(false, false, true)
    .filter((child) => !before.has(child));
  const timeline = added[0];
  if (!(timeline instanceof gsap.core.Timeline)) {
    throw new Error("play() did not start a timeline");
  }
  timeline.pause();
  return { root, handle, timeline, onMainSequenceEnd, requestCue };
}

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  document.body.innerHTML = "";
  media.reduce = false;
});

describe("revenant-face play()", () => {
  it("builds decorative SVG art with the face, fragments, and two eye masks", () => {
    const { root } = play();
    const art = root.querySelector<HTMLElement>("[data-scare-art]");
    const stage = root.querySelector("svg");

    expect(art?.getAttribute("aria-hidden")).toBe("true");
    expect(stage?.getAttribute("aria-hidden")).toBe("true");
    expect(stage?.getAttribute("focusable")).toBe("false");
    expect(root.querySelectorAll('[data-part="fragment"]').length).toBe(8);
    expect(root.querySelectorAll("mask").length).toBe(2);
    expect(root.querySelectorAll('[data-part="eye"]').length).toBe(2);
    expect(root.querySelector("button, a, [tabindex]")).toBeNull();
  });

  it("calls onMainSequenceEnd once and requests its cue once", () => {
    const { timeline, onMainSequenceEnd, requestCue } = play();
    timeline.progress(0.5);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();

    timeline.progress(1);
    timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledWith("revenant-face");
  });

  it("stop() kills the timeline so the sequence never ends", () => {
    const { handle, timeline, onMainSequenceEnd } = play();
    handle.stop();

    expect(timeline.isActive()).toBe(false);
    timeline.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
    expect(() => handle.stop()).not.toThrow();
  });

  it("runs the full sequence for the intensity-scaled duration and moves the face", () => {
    const { timeline } = play({ intensity: N - 1 });
    expect(timeline.duration() * 1000).toBeCloseTo(
      revenantFaceParams(N - 1, false).durationMs,
      5,
    );
    const props = animatedProperties(timeline);
    for (const moved of ["scale", "x", "y", "scaleY", "filter", "opacity"]) {
      expect(props.has(moved)).toBe(true);
    }
  });

  it("reduced motion reveals by opacity only within 300–1000 ms", () => {
    const { root, timeline } = play({ reducedMotion: true, intensity: 2 });
    const props = animatedProperties(timeline);

    expect(props).toEqual(new Set(["opacity"]));
    const ms = timeline.duration() * 1000;
    expect(ms).toBeGreaterThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.min);
    expect(ms).toBeLessThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.max);
    const glow = root.querySelector('[data-part="eye-glow"]');
    expect(Number(glow?.getAttribute("opacity"))).toBeCloseTo(
      revenantFaceParams(2, true).eyeGlowGain,
      9,
    );
  });

  it("uses the reduced track and art when only the media query asks for reduced motion", () => {
    media.reduce = true;
    const { root, timeline, onMainSequenceEnd } = play({
      reducedMotion: false,
      intensity: N - 1,
    });

    expect(animatedProperties(timeline)).toEqual(new Set(["opacity"]));
    expect(timeline.duration() * 1000).toBeCloseTo(
      trackDuration(revenantFace.luminanceTrack(N - 1, true)),
      5,
    );
    const glow = root.querySelector('[data-part="eye-glow"]');
    expect(Number(glow?.getAttribute("opacity"))).toBeCloseTo(
      revenantFaceParams(N - 1, true).eyeGlowGain,
      9,
    );
    timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });
});

describe("revenant-face contract", () => {
  it("is registered and reports ready after prepare()", async () => {
    expect(getScareVariants()).toContain(revenantFace);
    await expect(revenantFace.prepare()).resolves.toBeUndefined();
    expect(revenantFace.assetsReady).toBe(true);
  });

  it("declares clamped, flash-safe tracks inside the mode bounds", () => {
    for (const reduced of [false, true]) {
      const bounds = reduced
        ? SEQUENCE_BOUNDS_MS.reduced
        : SEQUENCE_BOUNDS_MS.full;
      for (let level = 0; level <= N; level += 1) {
        const track = revenantFace.luminanceTrack(level, reduced);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
        expect(trackDuration(track)).toBeGreaterThanOrEqual(bounds.min);
        expect(trackDuration(track)).toBeLessThanOrEqual(bounds.max);
      }
    }
  });

  it("scales duration and eye-glow gain up with intensity", () => {
    for (const reduced of [false, true]) {
      const levels = Array.from({ length: N + 1 }, (_, k) =>
        revenantFaceParams(k, reduced),
      );
      levels.slice(1).forEach((current, k) => {
        const previous = levels[k];
        expect(current.durationMs).toBeGreaterThanOrEqual(
          previous?.durationMs ?? Infinity,
        );
        expect(current.eyeGlowGain).toBeGreaterThanOrEqual(
          previous?.eyeGlowGain ?? Infinity,
        );
      });
      const low = revenantFaceParams(0, reduced);
      const high = revenantFaceParams(N - 1, reduced);
      expect(high.durationMs).toBeGreaterThan(low.durationMs);
      expect(high.eyeGlowGain).toBeGreaterThan(low.eyeGlowGain);
      expect(high.eyeGlowGain).toBe(REVENANT_FACE_BOUNDS.eyeGlowGain.max);
    }
  });

  it("draws only with palette colors", () => {
    const { root } = play();
    const palette = new Set<string>(Object.values(color));
    const painted = Array.from(root.querySelectorAll("[fill], [stroke]"))
      .flatMap((el) => [el.getAttribute("fill"), el.getAttribute("stroke")])
      .filter((value): value is string => value !== null && value !== "none");
    expect(painted.length).toBeGreaterThan(0);
    for (const value of painted) expect(palette.has(value)).toBe(true);
  });
});
