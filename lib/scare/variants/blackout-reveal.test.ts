/**
 * Unit tests for the `blackout-reveal` Scare_Variant.
 *
 * `play()` starts a real GSAP timeline in jsdom. Right after each `play()`,
 * `gsap.exportRoot()` moves everything on the global timeline into one
 * paused timeline that the test scrubs, so callbacks fire synchronously and
 * nothing depends on the ticker or wall-clock time.
 */
import gsap from "gsap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { isFlashSafe, maxRedFraction } from "@/lib/safety/luminance";
import { getScareVariants } from "@/lib/scare/registry";
import type { ScareContext, ScareHandle } from "@/lib/scare/types";
import {
  BLACKOUT_REVEAL_ID,
  blackoutReveal,
  holdDurationMs,
  sequenceDurationMs,
} from "./blackout-reveal";
import {
  SEQUENCE_BOUNDS_MS,
  animatedProperties,
  clampTrack,
  trackDuration,
} from "./toolkit";

/** jsdom has no matchMedia; this stub lets a test flip the reduce query. */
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
const LEVELS = Array.from({ length: N + 1 }, (_, k) => k);
const MOVEMENT = ["x", "y", "scale", "rotation"];

const handles: ScareHandle[] = [];
const roots: gsap.core.Timeline[] = [];

function start(overrides: Partial<ScareContext> = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const requestCue = vi.fn<(id: string) => void>();
  const onMainSequenceEnd = vi.fn<() => void>();
  const handle = blackoutReveal.play({
    root,
    intensity: 0,
    reducedMotion: false,
    soundEnabled: true,
    requestCue,
    onMainSequenceEnd,
    ...overrides,
  });
  const tl = gsap.exportRoot();
  tl.pause();
  handles.push(handle);
  roots.push(tl);
  // Exported children keep their global start times.
  const origin = tl.getChildren(false)[0]?.startTime() ?? tl.time();
  const seek = (ms: number) => tl.totalTime(origin + ms / 1000);
  const art = root.querySelector<HTMLElement>(
    `[data-scare-variant="${BLACKOUT_REVEAL_ID}"]`,
  );
  return { root, art, handle, tl, seek, requestCue, onMainSequenceEnd };
}

function opacity(element: HTMLElement | null): number {
  return Number.parseFloat(element?.style.opacity ?? "NaN");
}

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.stop());
  roots.splice(0).forEach((tl) => tl.kill());
  media.reduce = false;
  document.body.innerHTML = "";
});

describe("blackout-reveal registration and assets", () => {
  it("registers itself under its id", () => {
    expect(getScareVariants()).toContain(blackoutReveal);
    expect(blackoutReveal.id).toBe("blackout-reveal");
  });

  it("builds its art template in prepare()", async () => {
    expect(blackoutReveal.assetsReady).toBe(false);
    await expect(blackoutReveal.prepare()).resolves.toBeUndefined();
    expect(blackoutReveal.assetsReady).toBe(true);
  });
});

describe("blackout-reveal play()", () => {
  it("builds an aria-hidden SVG composition inside the root", () => {
    const { root, art } = start();
    const picture = root.querySelector("svg");

    expect(art).not.toBeNull();
    expect(art?.getAttribute("aria-hidden")).toBe("true");
    expect(picture?.getAttribute("aria-hidden")).toBe("true");
    expect(picture?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(picture?.querySelectorAll("path").length).toBeGreaterThan(10);
  });

  it("holds black, then reveals the composition at full opacity", () => {
    const { art, seek } = start({ intensity: 2 });
    const hold = holdDurationMs(2);

    seek(hold / 2);
    expect(opacity(art)).toBe(0);

    seek(sequenceDurationMs(2));
    expect(opacity(art)).toBeCloseTo(1, 5);
  });

  it("calls onMainSequenceEnd exactly once and requests the cue once", () => {
    const { tl, seek, onMainSequenceEnd, requestCue } = start();
    seek(50);
    expect(requestCue).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledWith(BLACKOUT_REVEAL_ID);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();

    tl.progress(1);
    tl.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
    expect(requestCue).toHaveBeenCalledTimes(1);
  });

  it("requests no cue when sound is off", () => {
    const { tl, requestCue, onMainSequenceEnd } = start({
      soundEnabled: false,
    });
    tl.progress(1);
    expect(requestCue).not.toHaveBeenCalled();
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });

  it("stop() kills the timeline, so the sequence never ends", () => {
    const { art, handle, tl, onMainSequenceEnd } = start();
    expect(gsap.getTweensOf(art).length).toBeGreaterThan(0);

    handle.stop();
    expect(gsap.getTweensOf(art)).toHaveLength(0);
    expect(() => handle.stop()).not.toThrow();
    tl.progress(1);
    expect(onMainSequenceEnd).not.toHaveBeenCalled();
  });

  it("animates only opacity and a blur focus pull in full motion", () => {
    const { tl } = start({ intensity: N - 1 });
    const props = animatedProperties(tl);
    expect(props.has("opacity")).toBe(true);
    expect(props.has("filter")).toBe(true);
    for (const moved of MOVEMENT) expect(props.has(moved)).toBe(false);
  });

  it("reduces to an opacity-only reveal of 300–1000 ms", () => {
    const { tl, root, onMainSequenceEnd } = start({
      intensity: N - 1,
      reducedMotion: true,
    });
    expect(animatedProperties(tl)).toEqual(new Set(["opacity"]));
    const [scare] = tl.getChildren(false);
    const ms = (scare?.duration() ?? 0) * 1000;
    expect(ms).toBeGreaterThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.min);
    expect(ms).toBeLessThanOrEqual(SEQUENCE_BOUNDS_MS.reduced.max);
    expect(root.querySelector("svg")).not.toBeNull();
    tl.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });

  it("uses the reduced track when the media query asks for reduced motion", () => {
    media.reduce = true;
    const { tl, onMainSequenceEnd } = start({ intensity: N - 1 });
    expect(animatedProperties(tl)).toEqual(new Set(["opacity"]));
    const [scare] = tl.getChildren(false);
    expect((scare?.duration() ?? 0) * 1000).toBeCloseTo(
      sequenceDurationMs(N - 1, true),
      5,
    );
    tl.progress(1);
    expect(onMainSequenceEnd).toHaveBeenCalledTimes(1);
  });
});

describe("blackout-reveal luminance track and scaling", () => {
  it("returns a clamped, flash-safe track within each mode's bounds", () => {
    for (const reduced of [false, true]) {
      const bounds = reduced
        ? SEQUENCE_BOUNDS_MS.reduced
        : SEQUENCE_BOUNDS_MS.full;
      for (const level of LEVELS) {
        const track = blackoutReveal.luminanceTrack(level, reduced);
        expect(clampTrack(track)).toEqual(track);
        expect(isFlashSafe(track).ok).toBe(true);
        expect(maxRedFraction(track)).toBeLessThanOrEqual(0.25);
        expect(trackDuration(track)).toBeGreaterThanOrEqual(bounds.min);
        expect(trackDuration(track)).toBeLessThanOrEqual(bounds.max);
      }
    }
  });

  it("starts near-black and holds dark for the scaled hold", () => {
    const track = blackoutReveal.luminanceTrack(3, false);
    expect(track[0]?.luminance).toBeLessThan(0.01);
    expect(track[1]?.t).toBe(holdDurationMs(3));
    expect(track[1]?.luminance).toBe(track[0]?.luminance);
  });

  it("scales the hold non-decreasingly, strictly higher at N − 1 than at 0", () => {
    for (const reduced of [false, true]) {
      const holds = LEVELS.map((k) => holdDurationMs(k, reduced));
      for (let i = 1; i < holds.length; i += 1) {
        expect(holds[i] ?? 0).toBeGreaterThanOrEqual(holds[i - 1] ?? 0);
      }
      expect(holdDurationMs(N - 1, reduced)).toBeGreaterThan(
        holdDurationMs(0, reduced),
      );
    }
  });
});
