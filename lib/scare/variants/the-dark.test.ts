/**
 * Unit tests for the fallback Scare_Variant `the-dark`.
 *
 * Real GSAP in jsdom. Each timeline is paused right after `play()` and driven
 * with `totalTime()` / `progress()`, which render synchronously. `matchMedia`
 * is stubbed before GSAP loads so the reduced-motion query can be flipped.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { color } from "@/lib/design/tokens";
import { isFlashSafe } from "@/lib/safety/luminance";
import { createScareEngine } from "@/lib/scare/engine";
import { getScareVariants } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID, selectVariant } from "@/lib/scare/select";
import type { ScareContext } from "@/lib/scare/types";
import {
  sigilDrawMs,
  theDark,
  type TheDarkHandle,
} from "@/lib/scare/variants/the-dark";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  clampTrack,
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

const handles: TheDarkHandle[] = [];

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
  const handle = theDark.play(ctx);
  handle.timeline.pause();
  handles.push(handle);
  return { root, handle, requestCue, onMainSequenceEnd };
}

const strokesOf = (root: Element) =>
  Array.from(root.querySelectorAll("svg [stroke-dashoffset]"));

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  media.reduce = false;
  document.body.innerHTML = "";
});

describe("the-dark fallback variant", () => {
  it("is ready before any prepare() call and registers as the fallback", async () => {
    expect(theDark.assetsReady).toBe(true);
    expect(theDark.id).toBe(FALLBACK_VARIANT_ID);
    expect(getScareVariants()).toContain(theDark);
    await expect(theDark.prepare()).resolves.toBeUndefined();
    expect(theDark.assetsReady).toBe(true);
  });

  it("plays for an empty usable set and ends in onMainSequenceEnd once", () => {
    const engine = createScareEngine();
    const usable = engine.usableIds();
    expect(usable).toEqual([]);
    const id = selectVariant(usable, null, () => 0.5);
    expect(id).toBe(FALLBACK_VARIANT_ID);
    expect(engine.resolve(id)).toBe(theDark);

    const { handle, onMainSequenceEnd } = start();
    handle.timeline.totalTime(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
    handle.timeline.progress(1);
    handle.timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });

  it("fills abyss and draws a bone sigil with stroke-dashoffset", () => {
    const { root, handle } = start();
    const stage = root.querySelector<HTMLElement>(
      `[data-scare-variant="${FALLBACK_VARIANT_ID}"]`,
    );
    expect(stage?.style.backgroundColor).not.toBe("");
    const svgEl = root.querySelector("svg");
    expect(svgEl?.getAttribute("aria-hidden")).toBe("true");
    expect(svgEl?.getAttribute("focusable")).toBe("false");
    expect(root.querySelector("g")?.getAttribute("stroke")).toBe(color.bone);
    expect(
      root.querySelector("button, a, input, [tabindex]:not([tabindex='-1'])"),
    ).toBeNull();

    const strokes = strokesOf(root);
    expect(strokes.some((el) => el.tagName === "path")).toBe(true);
    strokes.forEach((el) =>
      expect(Number(el.getAttribute("stroke-dashoffset"))).toBe(1),
    );
    handle.timeline.progress(1);
    strokes.forEach((el) =>
      expect(Number(el.getAttribute("stroke-dashoffset"))).toBeCloseTo(0, 5),
    );
    expect(animatedProperties(handle.timeline).has("attr")).toBe(true);
  });

  it("requests the scrape once with sound on and never with sound off", () => {
    const loud = start();
    loud.handle.timeline.totalTime(0.05);
    loud.handle.timeline.progress(1);
    expect(loud.requestCue).toHaveBeenCalledTimes(1);
    expect(loud.requestCue).toHaveBeenCalledWith(FALLBACK_VARIANT_ID);

    const silent = start({ soundEnabled: false });
    silent.handle.timeline.totalTime(0.05);
    silent.handle.timeline.progress(1);
    expect(silent.requestCue).not.toHaveBeenCalled();
    expect(silent.onMainSequenceEnd).toHaveBeenCalledTimes(1);
    expect(silent.handle.durationMs).toBe(loud.handle.durationMs);
  });

  it("stop() kills the timeline, removes the art, and is idempotent", () => {
    const { root, handle, onMainSequenceEnd } = start();
    handle.timeline.totalTime(0.6);
    handle.stop();
    expect(handle.timeline.isActive()).toBe(false);
    expect(root.querySelector("svg")).toBeNull();
    expect(() => handle.stop()).not.toThrow();
    handle.timeline.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
  });

  it("lasts 1200–3000 ms in full motion at every level", () => {
    for (const intensity of LEVELS) {
      const { handle } = start({ intensity });
      expect(handle.reduced).toBe(false);
      expect(handle.durationMs).toBeGreaterThanOrEqual(
        SEQUENCE_BOUNDS_MS.full.min,
      );
      expect(handle.durationMs).toBeLessThanOrEqual(
        SEQUENCE_BOUNDS_MS.full.max,
      );
      expect(handle.durationMs).toBeCloseTo(
        trackDuration(theDark.luminanceTrack(intensity, false)),
        5,
      );
    }
  });

  it.each([
    { label: "the controller flag", reducedMotion: true, reduceQuery: false },
    { label: "the media query", reducedMotion: false, reduceQuery: true },
  ])(
    "reveals the drawn sigil opacity-only under $label",
    ({ reducedMotion, reduceQuery }) => {
      media.reduce = reduceQuery;
      for (const intensity of LEVELS) {
        const { root, handle } = start({ intensity, reducedMotion });
        expect(handle.reduced).toBe(true);
        expect(handle.durationMs).toBeGreaterThanOrEqual(
          SEQUENCE_BOUNDS_MS.reduced.min,
        );
        expect(handle.durationMs).toBeLessThanOrEqual(
          SEQUENCE_BOUNDS_MS.reduced.max,
        );
        expect(handle.durationMs).toBeCloseTo(
          trackDuration(theDark.luminanceTrack(intensity, true)),
          5,
        );
        expect([...animatedProperties(handle.timeline)]).toEqual(["opacity"]);
        strokesOf(root).forEach((el) =>
          expect(el.getAttribute("stroke-dashoffset")).toBe("0"),
        );
      }
    },
  );

  it("declares clamped, flash-safe tracks inside the mode bounds", () => {
    for (const reducedMotion of [false, true]) {
      const bounds = reducedMotion
        ? SEQUENCE_BOUNDS_MS.reduced
        : SEQUENCE_BOUNDS_MS.full;
      for (const level of LEVELS) {
        const track = theDark.luminanceTrack(level, reducedMotion);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
        expect(trackDuration(track)).toBeGreaterThanOrEqual(bounds.min);
        expect(trackDuration(track)).toBeLessThanOrEqual(bounds.max);
      }
    }
  });

  it("scales the draw time up with intensity in both modes", () => {
    for (const reducedMotion of [false, true]) {
      const values = LEVELS.map((level) => sigilDrawMs(level, reducedMotion));
      for (let i = 1; i < values.length; i += 1) {
        expect(values[i] ?? 0).toBeGreaterThanOrEqual(values[i - 1] ?? 0);
      }
      expect(sigilDrawMs(N - 1, reducedMotion)).toBeGreaterThan(
        sigilDrawMs(0, reducedMotion),
      );
    }
  });
});
