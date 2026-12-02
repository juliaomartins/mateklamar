import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChallengeSection } from "@/components/ChallengeSection";
import {
  DISTORTION_CLASS,
  DISTORTION_FILTER_ID,
  DistortionFilter,
} from "@/components/DistortionFilter";
import { HauntedEntrance } from "@/components/HauntedEntrance";
import { CHALLENGES } from "@/lib/content/challenges";
import type { ChallengePersonality } from "@/lib/content/types";
import { distortionProfile, distortionRegion } from "@/lib/design/tokens";
import { resolveIntensityTier } from "@/lib/motion/intensity";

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
    pause: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
  }
  const timelines: FakeTimeline[] = [];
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
        pause: vi.fn(() => tl),
        resume: vi.fn(() => tl),
      };
      timelines.push(tl);
      return tl;
    }),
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
  return { gsap, timelines, media };
});

vi.mock("gsap", async (importOriginal) => {
  const actual = await importOriginal<typeof import("gsap")>();
  // Real clamp and mapRange: the tier mapping is under test, not mocked.
  fake.gsap.utils = actual.gsap.utils as unknown as Record<string, unknown>;
  return { default: fake.gsap, gsap: fake.gsap };
});

// Mirrors @gsap/react's useGSAP: runs after layout and re-runs only when the
// dependency list changes. With dependencies and no `revertOnUpdate`, the
// previous run is reverted only on unmount; with `revertOnUpdate`, it is
// reverted before every re-run.
vi.mock("@gsap/react", async () => {
  const { useLayoutEffect, useRef } = await import("react");
  type Callback = (
    context: object,
    contextSafe: <F>(fn: F) => F,
  ) => void | (() => void);

  function useGSAP(callback: Callback, config?: UseGSAPConfig | unknown[]) {
    const depsRef = useRef<unknown[] | null>(null);
    const cleanupsRef = useRef<Array<() => void>>([]);
    const options: UseGSAPConfig = Array.isArray(config) ? {} : (config ?? {});
    const deps = Array.isArray(config) ? config : (options.dependencies ?? []);
    const revertOnUpdate = options.revertOnUpdate === true || deps.length === 0;

    useLayoutEffect(() => {
      const prev = depsRef.current;
      if (
        prev !== null &&
        prev.length === deps.length &&
        deps.every((dep, i) => Object.is(dep, prev[i]))
      ) {
        return;
      }
      if (revertOnUpdate) {
        for (const cleanup of cleanupsRef.current.splice(0)) cleanup();
      }
      depsRef.current = deps;
      const out = callback({}, (fn) => fn);
      if (typeof out === "function") cleanupsRef.current.push(out);
    });

    useLayoutEffect(
      () => () => {
        for (const cleanup of cleanupsRef.current.splice(0)) cleanup();
      },
      [],
    );
  }

  return { useGSAP };
});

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
const PERSONALITIES: ReadonlyArray<ChallengePersonality | null> = [
  null,
  ...CHALLENGES.map((challenge) => challenge.personality),
];
const [first] = CHALLENGES;

function parts(container: HTMLElement) {
  const svg = container.querySelector("svg[data-distortion-filter]");
  const filter = svg?.querySelector("filter");
  const turbulence = filter?.querySelector("feTurbulence");
  const map = filter?.querySelector("feDisplacementMap");
  if (!svg || !filter || !turbulence || !map) {
    throw new Error("Missing distortion filter parts");
  }
  return { svg, filter, turbulence, map };
}

/** Expected scale, computed from the tokens rather than the component. */
function expectedScale(
  level: number,
  personality: ChallengePersonality | null,
) {
  const key = personality?.typographyDistortion ?? "neutral";
  return (
    resolveIntensityTier(level, N).displacementScale *
    distortionProfile[key].multiplier
  );
}

function renderFilter(
  intensity: number,
  personality: ChallengePersonality | null,
  reducedMotion = false,
) {
  return render(
    <DistortionFilter
      intensity={intensity}
      reducedMotion={reducedMotion}
      personality={personality}
    />,
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

beforeEach(() => {
  fake.timelines.length = 0;
  fake.media.reduce = false;
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("DistortionFilter", () => {
  it("renders one aria-hidden svg with a bounded turbulence-and-displacement filter", () => {
    const { container } = renderFilter(0, null);
    const { svg, filter } = parts(container);

    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.querySelectorAll(FOCUSABLE)).toHaveLength(0);
    expect(container.querySelectorAll("filter")).toHaveLength(1);
    expect(filter).toHaveAttribute("id", DISTORTION_FILTER_ID);
    expect(filter).toHaveAttribute("filterUnits", "objectBoundingBox");
    expect(filter).toHaveAttribute("color-interpolation-filters", "sRGB");
    for (const [name, value] of Object.entries(distortionRegion)) {
      expect(filter).toHaveAttribute(name, value);
    }
    expect(
      Array.from(filter.children, (child) => child.tagName.toLowerCase()),
    ).toEqual(["feturbulence", "fedisplacementmap"]);
  });

  it("sets scale to the tier times the profile for every level and personality", () => {
    const { container, rerender } = renderFilter(0, null);

    for (const personality of PERSONALITIES) {
      const key = personality?.typographyDistortion ?? "neutral";
      for (let level = 0; level <= N; level += 1) {
        rerender(
          <DistortionFilter
            intensity={level}
            reducedMotion={false}
            personality={personality}
          />,
        );
        const { map, turbulence } = parts(container);
        expect(Number(map.getAttribute("scale")), `${key} @${level}`).toBe(
          expectedScale(level, personality),
        );
        expect(turbulence).toHaveAttribute(
          "baseFrequency",
          distortionProfile[key].baseFrequency,
        );
      }
    }
  });

  it("orders the profiles so max >= heavy >= every other, and distortion rises with level", () => {
    const { multiplier: max } = distortionProfile["max-displacement"];
    const { multiplier: heavy } = distortionProfile["heavy-displacement"];
    expect(max).toBeGreaterThanOrEqual(heavy);
    for (const [key, { multiplier }] of Object.entries(distortionProfile)) {
      expect(max, key).toBeGreaterThanOrEqual(multiplier);
      if (key !== "max-displacement") {
        expect(heavy, key).toBeGreaterThanOrEqual(multiplier);
      }
    }
    for (const personality of PERSONALITIES) {
      for (let level = 1; level <= N; level += 1) {
        expect(expectedScale(level, personality)).toBeGreaterThan(
          expectedScale(level - 1, personality),
        );
      }
    }
  });

  it("writes scale exactly once per level change and never tweens it", () => {
    const { container, rerender } = renderFilter(0, first.personality);
    const { map } = parts(container);
    const observer = new MutationObserver(() => undefined);
    observer.observe(map, { attributes: true, attributeFilter: ["scale"] });

    for (let level = 1; level <= N; level += 1) {
      rerender(
        <DistortionFilter
          intensity={level}
          reducedMotion={false}
          personality={first.personality}
        />,
      );
      expect(observer.takeRecords(), `level ${level}`).toHaveLength(1);

      rerender(
        <DistortionFilter
          intensity={level}
          reducedMotion={false}
          personality={first.personality}
        />,
      );
      expect(observer.takeRecords(), `same level ${level}`).toHaveLength(0);
    }
    observer.disconnect();

    expect(fake.gsap.to).not.toHaveBeenCalled();
    expect(fake.gsap.set).not.toHaveBeenCalled();
    expect(fake.gsap.fromTo).not.toHaveBeenCalled();
    for (const tl of fake.timelines) {
      for (const tween of tl.tweens) expect(tween.target).not.toBe(map);
    }
    // A level change does not rebuild the drift.
    expect(fake.timelines).toHaveLength(1);
  });

  it("drifts only the turbulence baseFrequency through one paused timeline that the pause controller resumes", () => {
    const { container } = renderFilter(1, first.personality);
    const { svg, turbulence } = parts(container);
    const drift =
      distortionProfile[first.personality.typographyDistortion].drift;

    expect(fake.timelines).toHaveLength(1);
    const [tl] = fake.timelines;
    expect(tl.vars).toMatchObject({ paused: true, repeat: -1, yoyo: true });
    expect(tl.tweens).toHaveLength(1);
    expect(tl.tweens[0].target).toBe(turbulence);
    expect(tl.tweens[0].vars.attr).toEqual({
      baseFrequency: drift?.baseFrequency,
    });
    expect(
      Object.keys(tl.tweens[0].vars).filter(
        (key) => key !== "duration" && key !== "ease",
      ),
    ).toEqual(["attr"]);

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(FakeIntersectionObserver.instances[0].observe).toHaveBeenCalledWith(
      svg,
    );
    expect(tl.resume).toHaveBeenCalledTimes(1);
  });

  it("pauses the drift while the tab is hidden", () => {
    renderFilter(0, first.personality);
    const [tl] = fake.timelines;
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(tl.pause).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(tl.resume).toHaveBeenCalledTimes(2);
  });

  it("creates no timeline under the reduced-motion prop, keeping the static displacement", () => {
    const { container } = renderFilter(3, first.personality, true);

    expect(fake.gsap.timeline).not.toHaveBeenCalled();
    expect(FakeIntersectionObserver.instances).toHaveLength(0);
    expect(Number(parts(container).map.getAttribute("scale"))).toBe(
      expectedScale(3, first.personality),
    );
  });

  it("creates no timeline when the media query prefers reduced motion", () => {
    fake.media.reduce = true;
    renderFilter(0, first.personality);

    expect(fake.gsap.timeline).not.toHaveBeenCalled();
  });

  it("tears the drift down and builds none when reduced motion turns on mid-session", () => {
    const { rerender } = renderFilter(1, first.personality);
    expect(fake.timelines).toHaveLength(1);

    rerender(
      <DistortionFilter
        intensity={1}
        reducedMotion
        personality={first.personality}
      />,
    );

    expect(fake.timelines).toHaveLength(1);
    expect(FakeIntersectionObserver.instances[0].disconnect).toHaveBeenCalled();
  });

  it("keeps the neutral profile static in full motion", () => {
    renderFilter(0, null);

    expect(fake.gsap.timeline).not.toHaveBeenCalled();
  });

  it("disconnects the pause controller on unmount", () => {
    const { unmount } = renderFilter(0, first.personality);

    unmount();

    expect(FakeIntersectionObserver.instances[0].disconnect).toHaveBeenCalled();
  });
});

describe("distortion class", () => {
  it("is defined once in globals.css as a filter reference to the filter id", () => {
    const css = readFileSync(join(process.cwd(), "app", "globals.css"), "utf8");
    const rules = css.match(
      new RegExp(`\\.${DISTORTION_CLASS}\\s*\\{([^}]*)\\}`, "g"),
    );

    expect(rules).toHaveLength(1);
    expect(rules?.[0]).toContain(`filter: url(#${DISTORTION_FILTER_ID})`);
  });

  it("appears only on display-face headings", () => {
    const entrance = render(
      <HauntedEntrance
        preference="enabled"
        onEnable={() => undefined}
        onDisable={() => undefined}
        onStart={() => undefined}
      />,
    );
    const wordmark = screen.getByRole("heading", { level: 1 });
    expect(
      Array.from(entrance.container.querySelectorAll(`.${DISTORTION_CLASS}`)),
    ).toEqual([wordmark]);
    expect(wordmark).toHaveClass("font-display");
    for (const button of screen.getAllByRole("button")) {
      expect(button).not.toHaveClass(DISTORTION_CLASS);
    }
    entrance.unmount();

    CHALLENGES.forEach((challenge, index) => {
      const section = render(
        <ChallengeSection
          challenge={challenge}
          index={index}
          total={N}
          state={{ status: "unsolved", selectedOptionId: null, result: null }}
          onSelect={() => undefined}
          reducedMotion={false}
        />,
      );
      const title = screen.getByRole("heading", { level: 2 });
      expect(
        Array.from(section.container.querySelectorAll(`.${DISTORTION_CLASS}`)),
        challenge.id,
      ).toEqual([title]);
      expect(title).toHaveClass("font-display");
      const body = [
        screen.getByText(challenge.scenario),
        screen.getByText(challenge.question),
        ...within(screen.getByRole("group")).getAllByRole("button"),
      ];
      for (const element of body) {
        expect(element.closest(`.${DISTORTION_CLASS}`)).toBeNull();
      }
      section.unmount();
    });
  });

  it("is referenced in source only by the filter, the stylesheet, and the two display-heading components", () => {
    const root = process.cwd();
    const users = ["app", "components", "lib"]
      .flatMap((dir) => sourceFiles(join(root, dir)))
      .filter((path) =>
        /DISTORTION_CLASS|distort-heading/.test(readFileSync(path, "utf8")),
      )
      .map((path) => relative(root, path).replace(/\\/g, "/"))
      .sort();

    expect(users).toEqual([
      "app/globals.css",
      "components/ChallengeSection.tsx",
      "components/DistortionFilter.tsx",
      "components/HauntedEntrance.tsx",
    ]);
  });
});
