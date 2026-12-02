/**
 * Unit tests for the `entity-whisper` Scare_Variant.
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
  ENTITY_MOTION_PX,
  ENTITY_WHISPER_ID,
  entityWhisper,
  entityWhisperDurationMs,
  whisperLayers,
  type EntityWhisperHandle,
} from "@/lib/scare/variants/entity-whisper";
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

const handles: EntityWhisperHandle[] = [];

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
  const handle = entityWhisper.play(ctx);
  handle.timeline.pause();
  handles.push(handle);
  return { root, handle, requestCue, onMainSequenceEnd };
}

function part(root: Element, name: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(
    `[data-entity-whisper="${name}"]`,
  );
  if (element === null) throw new Error(`${name} layer missing`);
  return element;
}

const yOf = (target: Element) => Number(gsap.getProperty(target, "y"));
const opacityOf = (target: HTMLElement) =>
  Number.parseFloat(target.style.opacity);

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  media.reduce = false;
  document.body.innerHTML = "";
});

describe("entity-whisper variant", () => {
  it("registers under its id and is ready after prepare()", async () => {
    expect(entityWhisper.id).toBe(ENTITY_WHISPER_ID);
    expect(getScareVariants()).toContain(entityWhisper);
    await entityWhisper.prepare();
    expect(entityWhisper.assetsReady).toBe(true);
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

  it("requests its cue once on the first tick and ends once", () => {
    const { handle, onMainSequenceEnd, requestCue } = start();
    handle.timeline.totalTime(0.05);
    expect(requestCue).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledWith(ENTITY_WHISPER_ID);

    handle.timeline.totalTime(1);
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
    const figure = part(root, "figure");
    handle.timeline.totalTime(0.6);
    handle.stop();

    expect(handle.timeline.isActive()).toBe(false);
    expect(gsap.getTweensOf(figure)).toHaveLength(0);
    expect(root.querySelector("svg")).toBeNull();
    expect(() => handle.stop()).not.toThrow();
    handle.timeline.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
  });

  it("floats the figure up out of the fog by y alone", () => {
    const level = N - 1;
    const { root, handle } = start({ intensity: level });
    const figure = part(root, "figure");

    expect(handle.reduced).toBe(false);
    expect(handle.durationMs).toBeCloseTo(
      entityWhisperDurationMs(level, false),
      5,
    );
    expect(yOf(figure)).toBeCloseTo(ENTITY_MOTION_PX.rise, 4);
    expect(opacityOf(figure)).toBe(0);
    handle.timeline.progress(0.6);
    expect(yOf(figure)).toBeCloseTo(0, 4);
    expect(opacityOf(figure)).toBeCloseTo(1, 4);
    handle.timeline.progress(1);
    expect(yOf(figure)).toBeCloseTo(-ENTITY_MOTION_PX.float, 4);

    const props = animatedProperties(handle.timeline);
    expect(props.has("y")).toBe(true);
    expect([...props].every((key) => key === "y" || key === "opacity")).toBe(
      true,
    );
  });

  it("draws one breath trail per whisper layer", () => {
    for (const level of [0, N - 1]) {
      const { root } = start({ intensity: level });
      expect(root.querySelectorAll('[data-part="wisp"]')).toHaveLength(
        whisperLayers(level),
      );
    }
  });

  it("drives the art wrapper from the declared track, inside 1200–3000 ms", () => {
    for (const level of LEVELS) {
      const { root, handle } = start({ intensity: level });
      const track = entityWhisper.luminanceTrack(level, false);
      expect(handle.durationMs).toBeCloseTo(trackDuration(track), 5);
      expect(handle.durationMs).toBeGreaterThanOrEqual(
        SEQUENCE_BOUNDS_MS.full.min,
      );
      expect(handle.durationMs).toBeLessThanOrEqual(
        SEQUENCE_BOUNDS_MS.full.max,
      );

      const peak = Math.max(...track.map((k) => k.luminance));
      handle.timeline.progress(0.7);
      expect(opacityOf(part(root, "art"))).toBeCloseTo(
        opacityForLuminance(peak),
        4,
      );
    }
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
    "builds an opacity-only reveal of the same figure under $label",
    ({ overrides, reduceQuery }) => {
      media.reduce = reduceQuery;
      const { root, handle } = start(overrides);
      const figure = part(root, "figure");

      expect(handle.reduced).toBe(true);
      const track = entityWhisper.luminanceTrack(0, true);
      expect(handle.durationMs).toBeCloseTo(trackDuration(track), 5);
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
      expect(root.querySelectorAll('[data-part="wisp"]').length).toBe(
        whisperLayers(0),
      );
      expect(yOf(figure)).toBe(0);
      handle.timeline.progress(1);
      expect(yOf(figure)).toBe(0);
      expect(opacityOf(figure)).toBe(1);
      expect(opacityOf(part(root, "art"))).toBeCloseTo(
        opacityForLuminance(Math.max(...track.map((k) => k.luminance))),
        4,
      );
    },
  );

  it("declares a clamped, flash-safe track at every level in both modes", () => {
    for (const reducedMotion of [false, true]) {
      const bounds = reducedMotion
        ? SEQUENCE_BOUNDS_MS.reduced
        : SEQUENCE_BOUNDS_MS.full;
      for (const level of LEVELS) {
        const track = entityWhisper.luminanceTrack(level, reducedMotion);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
        expect(trackDuration(track)).toBeGreaterThanOrEqual(bounds.min);
        expect(trackDuration(track)).toBeLessThanOrEqual(bounds.max);
      }
    }
  });

  it("scales duration and whisper layering up with intensity", () => {
    const scaled: ((level: number) => number)[] = [
      (level) => entityWhisperDurationMs(level, false),
      (level) => entityWhisperDurationMs(level, true),
      whisperLayers,
    ];
    for (const value of scaled) {
      const values = LEVELS.map((level) => value(level));
      for (let i = 1; i < values.length; i += 1) {
        expect(values[i] ?? 0).toBeGreaterThanOrEqual(values[i - 1] ?? 0);
      }
      expect(value(N - 1)).toBeGreaterThan(value(0));
    }
  });
});
