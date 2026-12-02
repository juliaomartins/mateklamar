/**
 * Unit tests for the `glitch-silhouette` scare variant.
 *
 * Real GSAP in jsdom. The timeline the toolkit builds is captured through a
 * call-through spy on `gsap.timeline`, paused at once, and driven with
 * `totalTime()` / `progress()`, so nothing waits on the ticker or the clock.
 * The ticker callback is captured through a call-through spy on
 * `gsap.ticker.add` and invoked by hand. jsdom has no 2D canvas context, so
 * `getContext` is stubbed: `null` (what jsdom offers, without its warning)
 * or a small recording context where drawing is under test.
 */
import gsap from "gsap";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { getScareVariants } from "@/lib/scare/registry";
import type { ScareContext, ScareHandle } from "@/lib/scare/types";
import { isFlashSafe } from "@/lib/safety/luminance";
import {
  GLITCH_LIMITS,
  GLITCH_SILHOUETTE_ID,
  SLICE_BANDS,
  glitchDistortion,
  glitchOffsets,
  glitchSilhouette,
} from "./glitch-silhouette";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  clampTrack,
  opacityForLuminance,
} from "./toolkit";

// jsdom has no matchMedia; GSAP's matchMedia reads it at play time.
vi.hoisted(() => {
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: false,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const N = CHALLENGES.length;

/** Records the destination x of every 9-argument `drawImage` (a band copy). */
function recordingContext() {
  const bandShifts: number[] = [];
  const state = new Map<PropertyKey, unknown>();
  const context = new Proxy(
    {},
    {
      get(_, key) {
        if (key === "drawImage") {
          return (...args: unknown[]) => {
            const dx = args[5];
            if (args.length === 9 && typeof dx === "number") {
              bandShifts.push(dx);
            }
          };
        }
        return state.has(key) ? state.get(key) : () => undefined;
      },
      set(_, key, value) {
        state.set(key, value);
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { context, bandShifts };
}

const handles: ScareHandle[] = [];

function start(overrides: Partial<ScareContext> = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const onMainSequenceEnd = vi.fn<() => void>();
  const requestCue = vi.fn<(id: string) => void>();
  const timelineSpy = vi.spyOn(gsap, "timeline");
  const handle = glitchSilhouette.play({
    root,
    intensity: 0,
    reducedMotion: false,
    soundEnabled: true,
    requestCue,
    onMainSequenceEnd,
    ...overrides,
  });
  handles.push(handle);
  const timeline = timelineSpy.mock.results.at(-1)?.value;
  timelineSpy.mockRestore();
  if (!(timeline instanceof gsap.core.Timeline)) {
    throw new Error("play() built no timeline");
  }
  timeline.pause();
  const canvas = root.querySelector("canvas");
  if (canvas === null) throw new Error("play() drew no canvas");
  return { root, canvas, handle, timeline, onMainSequenceEnd, requestCue };
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("glitch-silhouette play()", () => {
  it("builds hidden canvas art, ends the main sequence once, and lasts 1200–3000 ms", () => {
    const { canvas, timeline, onMainSequenceEnd, requestCue } = start();

    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    const ms = timeline.duration() * 1000;
    expect(ms).toBeGreaterThanOrEqual(SEQUENCE_BOUNDS_MS.full.min);
    expect(ms).toBeLessThanOrEqual(SEQUENCE_BOUNDS_MS.full.max);

    timeline.totalTime(0.05);
    expect(requestCue).toHaveBeenCalledWith(GLITCH_SILHOUETTE_ID);
    timeline.progress(1);
    timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });

  it("drives the canvas opacity from its own luminance track", () => {
    const { canvas, timeline } = start({ intensity: 2 });
    const track = glitchSilhouette.luminanceTrack(2, false);
    const peak = track.reduce((a, b) => (b.luminance > a.luminance ? b : a));

    timeline.totalTime(peak.t / 1000);
    expect(Number.parseFloat(canvas.style.opacity)).toBeCloseTo(
      opacityForLuminance(peak.luminance),
      4,
    );
  });

  it("requests no cue when sound is off", () => {
    const { timeline, requestCue, onMainSequenceEnd } = start({
      soundEnabled: false,
    });
    timeline.totalTime(0.05);
    timeline.progress(1);
    expect(requestCue).not.toHaveBeenCalled();
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });

  it("stop() kills the timeline, removes the ticker callback, and is idempotent", () => {
    const { context } = recordingContext();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context);
    const add = vi.spyOn(gsap.ticker, "add");
    const remove = vi.spyOn(gsap.ticker, "remove");

    const { handle, timeline, onMainSequenceEnd } = start();
    expect(add).toHaveBeenCalledTimes(1);
    const tick = add.mock.calls[0]?.[0];
    // ticker.add() itself calls remove() to de-duplicate; count from here.
    remove.mockClear();

    handle.stop();
    expect(timeline.isActive()).toBe(false);
    expect(remove).toHaveBeenCalledWith(tick);
    expect(() => handle.stop()).not.toThrow();
    // GSAP may remove its own internal callbacks too; count only ours.
    const ours = remove.mock.calls.filter(([fn]) => fn === tick);
    expect(ours).toHaveLength(1);
    timeline.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
  });

  it("tears bands on the ticker within the displacement bound", () => {
    const { context, bandShifts } = recordingContext();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context);
    const add = vi.spyOn(gsap.ticker, "add");

    const { canvas, timeline } = start({ intensity: N });
    const tick = add.mock.calls[0]?.[0];
    if (tick === undefined) throw new Error("no ticker callback");

    timeline.totalTime(0.4);
    bandShifts.length = 0;
    for (let i = 0; i < 20; i += 1) tick(0, 0, i, 0);

    expect(bandShifts).toHaveLength(20 * SLICE_BANDS);
    const bound = GLITCH_LIMITS.maxSliceFraction * canvas.width;
    expect(bandShifts.some((dx) => dx !== 0)).toBe(true);
    for (const dx of bandShifts)
      expect(Math.abs(dx)).toBeLessThanOrEqual(bound);
  });

  it("reduced motion: an opacity-only 300–1000 ms reveal with no ticker", () => {
    const add = vi.spyOn(gsap.ticker, "add");
    const { timeline, onMainSequenceEnd } = start({ reducedMotion: true });

    const props = animatedProperties(timeline);
    for (const moved of ["x", "y", "scale", "rotation", "split", "tear"]) {
      expect(props.has(moved)).toBe(false);
    }
    const ms = timeline.duration() * 1000;
    expect(ms).toBeGreaterThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.min);
    expect(ms).toBeLessThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.max);
    expect(add).not.toHaveBeenCalled();

    timeline.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });
});

describe("glitch-silhouette contract", () => {
  it("registers itself and is ready after prepare()", async () => {
    expect(getScareVariants()).toContain(glitchSilhouette);
    await glitchSilhouette.prepare();
    expect(glitchSilhouette.assetsReady).toBe(true);
  });

  it("declares a clamped, flash-safe track at every level in both modes", () => {
    for (const reduced of [false, true]) {
      for (let level = 0; level <= N; level += 1) {
        const track = glitchSilhouette.luminanceTrack(level, reduced);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
      }
    }
  });

  it("scales distortion non-decreasingly, strictly higher at N − 1 than at 0", () => {
    const levels = Array.from({ length: N + 1 }, (_, k) => glitchDistortion(k));
    for (let k = 1; k < levels.length; k += 1) {
      expect(levels[k] ?? 0).toBeGreaterThanOrEqual(levels[k - 1] ?? 0);
    }
    expect(glitchDistortion(N - 1)).toBeGreaterThan(glitchDistortion(0));
  });

  it("bounds glitch offsets for any rng value and frame", () => {
    const width = 1000;
    for (const value of [0, 0.2, 0.5, 0.999, 1]) {
      const { split, slices } = glitchOffsets(
        { split: 1, tear: 1 },
        1,
        width,
        () => value,
      );
      expect(split).toBeGreaterThanOrEqual(0);
      expect(split).toBeLessThanOrEqual(GLITCH_LIMITS.maxSplitFraction * width);
      for (const dx of slices) {
        expect(Math.abs(dx)).toBeLessThanOrEqual(
          GLITCH_LIMITS.maxSliceFraction * width,
        );
      }
    }
    const still = glitchOffsets({ split: 0, tear: 0 }, 1, width, () => 0);
    expect(still.split).toBe(0);
    expect(still.slices.every((dx) => dx === 0)).toBe(true);
  });
});
