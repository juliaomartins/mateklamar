import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/Atmosphere";
import { CHALLENGES } from "@/lib/content/challenges";
import type { ChallengePersonality } from "@/lib/content/types";
import { hexToRgb, relativeLuminance } from "@/lib/design/color";
import {
  atmosphereOpacity,
  color,
  intensityTier,
  motionLimit,
} from "@/lib/design/tokens";
import { resolveIntensityTier } from "@/lib/motion/intensity";

type TickerCallback = (time: number, deltaTime: number, frame: number) => void;

interface UseGSAPConfig {
  scope?: { current: unknown };
  dependencies?: unknown[];
  revertOnUpdate?: boolean;
}

const fake = vi.hoisted(() => {
  interface FakeTimeline {
    vars: Record<string, unknown>;
    tweens: Array<{ target: unknown; vars: Record<string, unknown> }>;
    to: (target: unknown, vars: Record<string, unknown>) => FakeTimeline;
    pause: () => FakeTimeline;
    resume: () => FakeTimeline;
  }
  const timelines: FakeTimeline[] = [];
  const tickerCallbacks = new Set<TickerCallback>();
  const media = { reduce: false };

  const gsap = {
    registerPlugin: vi.fn(),
    set: vi.fn(),
    to: vi.fn(),
    fromTo: vi.fn(),
    timeline: vi.fn((vars: Record<string, unknown> = {}) => {
      const tl: FakeTimeline = {
        vars,
        tweens: [],
        to(target, tweenVars) {
          tl.tweens.push({ target, vars: tweenVars });
          return tl;
        },
        pause: () => tl,
        resume: () => tl,
      };
      timelines.push(tl);
      return tl;
    }),
    ticker: {
      add: vi.fn((callback: TickerCallback) => {
        tickerCallbacks.add(callback);
      }),
      remove: vi.fn((callback: TickerCallback) => {
        tickerCallbacks.delete(callback);
      }),
    },
    // Mirrors gsap.matchMedia(): the handler runs with the matching
    // conditions, and revert() runs the cleanup it returned.
    matchMedia: vi.fn(() => {
      const cleanups: Array<() => void> = [];
      return {
        add(
          _conditions: unknown,
          handler: (context: {
            conditions: Record<string, boolean>;
          }) => void | (() => void),
        ) {
          const out = handler({
            conditions: { full: !media.reduce, reduce: media.reduce },
          });
          if (typeof out === "function") cleanups.push(out);
        },
        revert() {
          for (const cleanup of cleanups.splice(0)) cleanup();
        },
      };
    }),
    utils: {} as Record<string, unknown>,
  };
  return { gsap, timelines, tickerCallbacks, media };
});

vi.mock("gsap", async (importOriginal) => {
  const actual = await importOriginal<typeof import("gsap")>();
  // Real clamp, mapRange, and random: the tier mapping and mote placement
  // are under test, not mocked.
  fake.gsap.utils = actual.gsap.utils as unknown as Record<string, unknown>;
  return { default: fake.gsap, gsap: fake.gsap };
});

// Mirrors useGSAP's contract: runs after layout, re-runs only when the
// dependency list changes, and runs the returned cleanup on re-run and unmount.
vi.mock("@gsap/react", async () => {
  const { useLayoutEffect, useRef } = await import("react");
  type Callback = (
    context: object,
    contextSafe: <F>(fn: F) => F,
  ) => void | (() => void);

  function useGSAP(callback: Callback, config?: UseGSAPConfig | unknown[]) {
    const depsRef = useRef<unknown[] | null>(null);
    const cleanupRef = useRef<(() => void) | undefined>(undefined);
    const options: UseGSAPConfig = Array.isArray(config) ? {} : (config ?? {});
    const deps = Array.isArray(config) ? config : (options.dependencies ?? []);

    useLayoutEffect(() => {
      const prev = depsRef.current;
      if (
        prev !== null &&
        prev.length === deps.length &&
        deps.every((dep, i) => Object.is(dep, prev[i]))
      ) {
        return;
      }
      cleanupRef.current?.();
      depsRef.current = deps;
      const out = callback({}, (fn) => fn);
      cleanupRef.current = typeof out === "function" ? out : undefined;
    });

    useLayoutEffect(() => () => cleanupRef.current?.(), []);
  }

  return { useGSAP };
});

/** A 2D context that records each drawn frame as its list of mote rects. */
function createFakeContext() {
  const frames: number[][] = [];
  const ctx = {
    fillStyle: "",
    globalAlpha: 1,
    setTransform: vi.fn(),
    clearRect: vi.fn(() => {
      frames.push([]);
    }),
    fillRect: vi.fn((x: number) => {
      frames.at(-1)?.push(x);
    }),
  };
  return {
    ctx,
    /** Mote count of the most recent frame. */
    lastFrameMotes: () => frames.at(-1)?.length ?? 0,
  };
}

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  constructor(readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push(this);
  }
}

const N = CHALLENGES.length;
const FOCUSABLE =
  "button, a, input, select, textarea, [tabindex], [contenteditable]";
const LAYERS = ["backdrop", "fog", "dust", "vignette", "grain"] as const;
/** Tween settings that are not animated properties. */
const TIMING_KEYS = new Set(["duration", "ease", "delay", "repeat", "yoyo"]);
const FOG_PROPERTIES = new Set(["x", "y", "scale", "opacity"]);

const personality = (
  paletteShift: ChallengePersonality["paletteShift"],
): ChallengePersonality => {
  const found = CHALLENGES.find(
    (c) => c.personality.paletteShift === paletteShift,
  );
  if (!found) throw new Error(`No Challenge with ${paletteShift}`);
  return found.personality;
};

function layer(container: HTMLElement, name: (typeof LAYERS)[number]) {
  const el = container.querySelector<HTMLElement>(
    `[data-atmosphere-layer="${name}"]`,
  );
  if (el === null) throw new Error(`Missing layer ${name}`);
  return el;
}

/** Runs every registered ticker callback once, as one animation frame. */
function tick() {
  for (const callback of [...fake.tickerCallbacks]) callback(0, 16, 1);
}

let drawing: ReturnType<typeof createFakeContext>;

beforeEach(() => {
  fake.timelines.length = 0;
  fake.tickerCallbacks.clear();
  fake.media.reduce = false;
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  drawing = createFakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => drawing.ctx as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("Atmosphere", () => {
  it("renders every layer aria-hidden with no focusable descendant", () => {
    const { container } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );

    const root = container.querySelector("[data-atmosphere]");
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root?.querySelectorAll(FOCUSABLE)).toHaveLength(0);
    for (const name of LAYERS) {
      const el = layer(container, name);
      expect(el, name).toHaveAttribute("aria-hidden", "true");
      expect(el.querySelectorAll(FOCUSABLE), name).toHaveLength(0);
    }
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("tiles an feTurbulence grain texture at an opacity of at most 0.15", () => {
    const { container } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );
    const grain = layer(container, "grain");

    expect(Number(grain.style.opacity)).toBe(atmosphereOpacity.grain);
    expect(Number(grain.style.opacity)).toBeLessThanOrEqual(0.15);
    const image = decodeURIComponent(grain.style.backgroundImage);
    expect(image).toContain("data:image/svg+xml");
    expect(image).toContain("<feTurbulence");
  });

  it("drifts the fog by x, y, and scale only, with one ticker callback for the dust", () => {
    const { container } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );
    const blobs = Array.from(
      layer(container, "fog").querySelectorAll("[data-fog-blob]"),
    );

    expect(blobs.length).toBeGreaterThanOrEqual(2);
    expect(blobs.length).toBeLessThanOrEqual(3);
    expect(fake.timelines).toHaveLength(blobs.length);
    for (const tl of fake.timelines) {
      expect(tl.vars).toMatchObject({ repeat: -1, yoyo: true });
      expect(tl.tweens.length).toBeGreaterThan(0);
      for (const tween of tl.tweens) {
        expect(blobs).toContain(tween.target);
        const animated = Object.keys(tween.vars).filter(
          (key) => !TIMING_KEYS.has(key),
        );
        for (const key of animated) expect(FOG_PROPERTIES).toContain(key);
        const scale = tween.vars.scale;
        if (typeof scale === "number") {
          expect(scale).toBeGreaterThanOrEqual(motionLimit.zoomMin);
          expect(scale).toBeLessThanOrEqual(motionLimit.zoomMax);
        }
      }
    }
    // Nothing tweens the fog outside its drift timelines.
    expect(fake.gsap.to).not.toHaveBeenCalled();
    expect(fake.gsap.fromTo).not.toHaveBeenCalled();
    expect(fake.gsap.ticker.add).toHaveBeenCalledTimes(1);
    expect(fake.tickerCallbacks.size).toBe(1);
  });

  it("swaps the fog opacity and dust density once on a level change, with no new tween or ticker", () => {
    const before = resolveIntensityTier(0, N);
    const after = resolveIntensityTier(2, N);
    const { container, rerender } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );
    const fog = layer(container, "fog");
    expect(Number(fog.style.opacity)).toBe(before.fogOpacity);
    tick();
    expect(drawing.lastFrameMotes()).toBe(before.dustDensity);
    const timelineCount = fake.timelines.length;

    rerender(
      <Atmosphere intensity={2} reducedMotion={false} personality={null} />,
    );

    expect(Number(fog.style.opacity)).toBe(after.fogOpacity);
    expect(drawing.lastFrameMotes()).toBe(after.dustDensity);
    tick();
    expect(drawing.lastFrameMotes()).toBe(after.dustDensity);
    expect(fake.timelines).toHaveLength(timelineCount);
    expect(fake.gsap.timeline).toHaveBeenCalledTimes(timelineCount);
    expect(fake.gsap.ticker.add).toHaveBeenCalledTimes(1);
    expect(fake.gsap.ticker.remove).not.toHaveBeenCalled();
    expect(fake.gsap.to).not.toHaveBeenCalled();
    expect(fake.gsap.set).not.toHaveBeenCalled();
  });

  it("registers zero ticker callbacks and zero fog timelines under reduced motion, drawing the tier statically", () => {
    const tier = resolveIntensityTier(3, N);
    const { container } = render(
      <Atmosphere intensity={3} reducedMotion personality={null} />,
    );

    expect(fake.gsap.ticker.add).not.toHaveBeenCalled();
    expect(fake.gsap.timeline).not.toHaveBeenCalled();
    expect(Number(layer(container, "fog").style.opacity)).toBe(tier.fogOpacity);
    expect(drawing.lastFrameMotes()).toBe(tier.dustDensity);
    expect(
      layer(container, "fog").querySelector(".will-change-transform"),
    ).toBeNull();
  });

  it("honors the reduced-motion media query even when the prop is false", () => {
    fake.media.reduce = true;
    render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );

    expect(fake.gsap.ticker.add).not.toHaveBeenCalled();
    expect(fake.gsap.timeline).not.toHaveBeenCalled();
  });

  it("rebuilds without the ticker and timelines when reduced motion turns on mid-session", () => {
    const { rerender } = render(
      <Atmosphere intensity={1} reducedMotion={false} personality={null} />,
    );
    expect(fake.tickerCallbacks.size).toBe(1);
    const timelineCount = fake.timelines.length;

    rerender(<Atmosphere intensity={1} reducedMotion personality={null} />);

    expect(fake.tickerCallbacks.size).toBe(0);
    expect(fake.gsap.ticker.remove).toHaveBeenCalledTimes(1);
    expect(fake.timelines).toHaveLength(timelineCount);
  });

  it("removes the ticker callback and disconnects the observer on unmount", () => {
    const { unmount } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );
    expect(FakeIntersectionObserver.instances).toHaveLength(1);

    unmount();

    expect(fake.tickerCallbacks.size).toBe(0);
    expect(FakeIntersectionObserver.instances[0].disconnect).toHaveBeenCalled();
  });

  it("renders without a 2D context and registers no ticker for an undrawable canvas", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => null,
    );
    const { container } = render(
      <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
    );

    expect(layer(container, "dust")).toBeInTheDocument();
    expect(fake.gsap.ticker.add).not.toHaveBeenCalled();
  });

  describe("backdrop", () => {
    it("shows the tier background with no personality", () => {
      const { container, rerender } = render(
        <Atmosphere intensity={0} reducedMotion={false} personality={null} />,
      );
      const backdrop = layer(container, "backdrop");
      const asRgb = (hex: string) => {
        const { r, g, b } = hexToRgb(hex);
        return `rgb(${r}, ${g}, ${b})`;
      };
      expect(backdrop.style.backgroundColor).toBe(asRgb(color.abyss));

      rerender(
        <Atmosphere intensity={N} reducedMotion={false} personality={null} />,
      );
      expect(backdrop.style.backgroundColor).toBe(
        asRgb(resolveIntensityTier(N, N).background),
      );
    });

    it("lays the tier background over the personality tint at the tier's darken opacity", () => {
      const level = 2;
      const tier = resolveIntensityTier(level, N);
      const { container } = render(
        <Atmosphere
          intensity={level}
          reducedMotion={false}
          personality={personality("bg-door")}
        />,
      );
      const backdrop = layer(container, "backdrop");

      expect(backdrop).toHaveClass("bg-bg-door");
      const darken = backdrop.querySelector<HTMLElement>(
        "[data-atmosphere-darken]",
      );
      expect(Number(darken?.style.opacity)).toBe(
        intensityTier[tier.index].tintDarken,
      );
    });

    it("gets strictly darker at each tier for the abyss line and every palette tint", () => {
      const tints = [
        color.bgDoor,
        color.bgWhisper,
        color.bgVisitor,
        color.bgWarning,
        color.bgFinal,
      ];
      /** The tier background over `tint` at `alpha`, rounded to 8-bit. */
      const composite = (tint: string, over: string, alpha: number) => {
        const a = hexToRgb(tint);
        const b = hexToRgb(over);
        const mix = (x: number, y: number) =>
          Math.round(x * (1 - alpha) + y * alpha)
            .toString(16)
            .padStart(2, "0");
        return `#${mix(a.r, b.r)}${mix(a.g, b.g)}${mix(a.b, b.b)}`;
      };

      for (let k = 1; k < intensityTier.length; k += 1) {
        expect(
          relativeLuminance(intensityTier[k].background),
          `abyss tier ${k}`,
        ).toBeLessThan(relativeLuminance(intensityTier[k - 1].background));
        for (const tint of tints) {
          const at = (i: number) =>
            relativeLuminance(
              composite(
                tint,
                intensityTier[i].background,
                intensityTier[i].tintDarken,
              ),
            );
          expect(at(k), `${tint} tier ${k}`).toBeLessThan(at(k - 1));
        }
      }
      expect(intensityTier[0].tintDarken).toBe(0);
    });
  });
});
