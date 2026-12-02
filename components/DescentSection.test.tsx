import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/content/copy";
import { motionDuration, motionEase } from "@/lib/design/tokens";
import { DESCENT_CONDITIONS, DescentSection } from "./DescentSection";
import { ScrollIndicator } from "./ScrollIndicator";
import { useReachFirstChallenge } from "./hooks/useReachFirstChallenge";

type Vars = Record<string, unknown>;
type MediaContext = { conditions?: Record<string, boolean> };

interface FakeTimeline {
  vars: { onStart?: () => void; onComplete?: () => void };
  fromTo: ReturnType<typeof vi.fn>;
}

interface UseGSAPConfig {
  scope?: { current: unknown };
  dependencies?: unknown[];
  revertOnUpdate?: boolean;
}

const fake = vi.hoisted(() => {
  const media = { reduce: false };
  const timelines: FakeTimeline[] = [];
  const mediaAdds: Array<{
    conditions: unknown;
    run: (context: MediaContext) => unknown;
  }> = [];
  const gsapConfigs: UseGSAPConfig[] = [];
  const failTimeline = { next: false };

  const contextFor = (conditions: unknown): MediaContext =>
    typeof conditions === "object" && conditions !== null
      ? { conditions: { full: !media.reduce, reduce: media.reduce } }
      : { conditions: {} };

  const gsap = {
    registerPlugin: vi.fn(),
    set: vi.fn(),
    to: vi.fn(),
    fromTo: vi.fn(),
    timeline: vi.fn((vars: FakeTimeline["vars"]) => {
      if (failTimeline.next) {
        failTimeline.next = false;
        throw new Error("timeline failed");
      }
      const tl: FakeTimeline = { vars, fromTo: vi.fn(() => tl) };
      timelines.push(tl);
      return tl;
    }),
    matchMedia: vi.fn(() => ({
      add: vi.fn(
        (conditions: unknown, run: (context: MediaContext) => unknown) => {
          mediaAdds.push({ conditions, run });
          run(contextFor(conditions));
        },
      ),
      revert: vi.fn(),
    })),
  };

  const scrollTrigger = {
    create: vi.fn((vars: Vars) => ({ vars, kill: vi.fn() })),
  };

  return {
    media,
    timelines,
    mediaAdds,
    gsapConfigs,
    failTimeline,
    contextFor,
    gsap,
    scrollTrigger,
  };
});

vi.mock("gsap", () => ({ default: fake.gsap, gsap: fake.gsap }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: fake.scrollTrigger }));
vi.mock("gsap/ScrollToPlugin", () => ({
  ScrollToPlugin: { name: "scrollTo" },
}));

// Mirrors useGSAP's contract: runs after layout, re-runs only when the
// dependency list changes (default `[]`), and runs the returned cleanup on
// re-run and on unmount.
vi.mock("@gsap/react", async () => {
  const { useLayoutEffect, useRef: useMockRef } = await import("react");
  type Callback = (
    context: object,
    contextSafe: <F>(fn: F) => F,
  ) => void | (() => void);

  function useGSAP(callback: Callback, config?: UseGSAPConfig | unknown[]) {
    const store = useMockRef<{ deps: unknown[] | null; cleanup?: () => void }>({
      deps: null,
    });
    const options: UseGSAPConfig = Array.isArray(config) ? {} : (config ?? {});
    const deps = Array.isArray(config) ? config : (options.dependencies ?? []);

    useLayoutEffect(() => {
      const state = store.current;
      const prev = state.deps;
      if (
        prev !== null &&
        prev.length === deps.length &&
        deps.every((dep, i) => Object.is(dep, prev[i]))
      ) {
        return;
      }
      state.cleanup?.();
      state.deps = deps;
      fake.gsapConfigs.push(options);
      const out = callback({}, (fn) => fn);
      state.cleanup = typeof out === "function" ? out : undefined;
    });

    useLayoutEffect(() => {
      const state = store.current;
      return () => state.cleanup?.();
    }, [store]);
  }

  return { useGSAP };
});

/** Keys that only touch transform, opacity, or filter (plus tween settings). */
const VISUAL_KEYS = new Set([
  "autoAlpha",
  "opacity",
  "x",
  "y",
  "scale",
  "rotation",
  "filter",
]);
const SETTING_KEYS = new Set([
  "duration",
  "stagger",
  "ease",
  "clearProps",
  "overwrite",
]);

function descentEntrance(): { from: Vars; to: Vars; lines: Element[] } {
  expect(fake.timelines).toHaveLength(1);
  const tl = fake.timelines[0];
  expect(tl.fromTo).toHaveBeenCalledTimes(1);
  const [lines, from, to] = tl.fromTo.mock.calls[0] as [Element[], Vars, Vars];
  return { from, to, lines };
}

/** Total entrance length in ms: one tween plus the stagger across lines. */
function entranceMs(to: Vars, lineCount: number): number {
  const duration = Number(to.duration);
  const stagger = typeof to.stagger === "number" ? to.stagger : 0;
  return (duration + stagger * (lineCount - 1)) * 1000;
}

function renderDescent(
  props: Partial<{ reducedMotion: boolean; indicatorVisible: boolean }> = {},
) {
  return render(
    <DescentSection
      reducedMotion={props.reducedMotion ?? false}
      indicatorVisible={props.indicatorVisible ?? true}
    />,
  );
}

afterEach(() => {
  fake.media.reduce = false;
  fake.failTimeline.next = false;
  fake.timelines.length = 0;
  fake.mediaAdds.length = 0;
  fake.gsapConfigs.length = 0;
  vi.clearAllMocks();
});

describe("DescentSection", () => {
  it("shows both descent lines from the Brand_Copy_Module, visible in CSS by default", () => {
    renderDescent();

    const heading = screen.getByRole("heading", {
      level: 2,
      name: copy.descent.notAlone,
    });
    const line = screen.getByText(copy.descent.keepScrolling);

    for (const el of [heading, line]) {
      expect(el).toBeVisible();
      expect(el.className).not.toMatch(/\b(opacity-0|invisible|hidden)\b/);
      expect(el.getAttribute("style")).toBeNull();
    }
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(
      screen.getByRole("region", { name: copy.descent.notAlone }),
    ).toBeInTheDocument();
  });

  it("runs the entrance in useGSAP scoped to the section, through gsap.matchMedia()", () => {
    const { container } = renderDescent();
    const section = container.querySelector('[data-section="descent"]');

    expect(
      fake.gsapConfigs.some((config) => config.scope?.current === section),
    ).toBe(true);
    expect(
      fake.mediaAdds.some((add) => add.conditions === DESCENT_CONDITIONS),
    ).toBe(true);
    expect(DESCENT_CONDITIONS.reduce).toBe("(prefers-reduced-motion: reduce)");
  });

  it("plays an 800–2000 ms transform/opacity/filter entrance in full motion, timed by tokens", () => {
    renderDescent();
    const { from, to, lines } = descentEntrance();

    expect(lines).toHaveLength(2);
    const ms = entranceMs(to, lines.length);
    expect(ms).toBeGreaterThanOrEqual(800);
    expect(ms).toBeLessThanOrEqual(2000);
    expect(to.duration).toBe(motionDuration.cinematic / 1000);
    expect(to.stagger).toBe(motionDuration.quick / 1000);
    expect(to.ease).toBe(motionEase.emerge.gsap);

    for (const key of Object.keys(from)) expect(VISUAL_KEYS).toContain(key);
    for (const key of Object.keys(to)) {
      expect(VISUAL_KEYS.has(key) || SETTING_KEYS.has(key)).toBe(true);
    }
    expect(Object.keys(from)).toEqual(
      expect.arrayContaining(["autoAlpha", "y", "filter"]),
    );
    expect(to.autoAlpha).toBe(1);
  });

  it.each([
    ["the reducedMotion prop", { prop: true, media: false }],
    ["the reduce media query", { prop: false, media: true }],
  ])(
    "plays an opacity-only entrance of at most 200 ms under %s",
    (_label, { prop, media }) => {
      fake.media.reduce = media;
      renderDescent({ reducedMotion: prop });
      const { from, to, lines } = descentEntrance();

      expect(Object.keys(from)).toEqual(["autoAlpha"]);
      expect(Object.keys(to).filter((key) => !SETTING_KEYS.has(key))).toEqual([
        "autoAlpha",
      ]);
      expect(to.stagger).toBeUndefined();
      expect(entranceMs(to, lines.length)).toBeLessThanOrEqual(200);
      expect(to.duration).toBe(motionDuration.instant / 1000);
    },
  );

  it("does not restart the entrance on re-render", () => {
    const { rerender } = renderDescent();
    expect(fake.timelines).toHaveLength(1);

    rerender(<DescentSection reducedMotion indicatorVisible={false} />);
    rerender(<DescentSection reducedMotion={false} indicatorVisible />);

    expect(fake.timelines).toHaveLength(1);
  });

  it("does not restart a started entrance when the motion media query changes", () => {
    renderDescent();
    fake.timelines[0].vars.onStart?.();

    const descentAdd = fake.mediaAdds.find(
      (add) => add.conditions === DESCENT_CONDITIONS,
    );
    expect(descentAdd).toBeDefined();
    fake.media.reduce = true;
    descentAdd?.run(fake.contextFor(DESCENT_CONDITIONS));

    expect(fake.timelines).toHaveLength(1);
  });

  it("leaves both lines readable when the entrance cannot be built", () => {
    fake.failTimeline.next = true;
    renderDescent();

    expect(fake.gsap.set).toHaveBeenCalledWith(
      expect.arrayContaining([
        screen.getByText(copy.descent.notAlone),
        screen.getByText(copy.descent.keepScrolling),
      ]),
      expect.objectContaining({
        clearProps: expect.stringContaining("opacity"),
      }),
    );
    expect(screen.getByText(copy.descent.notAlone)).toBeVisible();
    expect(screen.getByText(copy.descent.keepScrolling)).toBeVisible();
  });

  it("includes the Scroll_Indicator inside an aria-hidden wrapper", () => {
    renderDescent();

    const cue = screen.getByText(copy.scrollIndicator);
    expect(cue.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe("ScrollIndicator", () => {
  it("is aria-hidden and has no interactive content", () => {
    const { container } = render(
      <ScrollIndicator visible reducedMotion={false} />,
    );
    const root = container.firstElementChild;

    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(
      root?.querySelectorAll(
        "button, a, input, select, textarea, [tabindex], [contenteditable]",
      ),
    ).toHaveLength(0);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(copy.scrollIndicator)).not.toBeNull();
    expect(root?.querySelector("svg")).toHaveAttribute("focusable", "false");
  });
});

describe("useReachFirstChallenge", () => {
  function Probe({
    onReach,
    enabled,
  }: {
    onReach: () => void;
    enabled: boolean;
  }) {
    const ref = useRef<HTMLDivElement>(null);
    useReachFirstChallenge(ref, onReach, enabled);
    return <div ref={ref} data-testid="first-challenge" />;
  }

  function lastTrigger(): Vars {
    const calls = fake.scrollTrigger.create.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    return calls[calls.length - 1][0];
  }

  it("creates one ScrollTrigger on the first Challenge with start 'top center' and once", () => {
    render(<Probe onReach={vi.fn()} enabled />);

    expect(fake.scrollTrigger.create).toHaveBeenCalledTimes(1);
    expect(lastTrigger()).toMatchObject({
      trigger: screen.getByTestId("first-challenge"),
      start: "top center",
      once: true,
    });
  });

  it("dispatches at most once even if onEnter fires again", () => {
    const onReach = vi.fn();
    render(<Probe onReach={onReach} enabled />);
    const onEnter = lastTrigger().onEnter as () => void;

    onEnter();
    onEnter();
    onEnter();

    expect(onReach).toHaveBeenCalledTimes(1);
  });

  it("creates no trigger while disabled", () => {
    render(<Probe onReach={vi.fn()} enabled={false} />);

    expect(fake.scrollTrigger.create).not.toHaveBeenCalled();
  });

  it("gives a new Run its own single dispatch when re-enabled", () => {
    const onReach = vi.fn();
    const { rerender } = render(<Probe onReach={onReach} enabled />);
    (lastTrigger().onEnter as () => void)();

    rerender(<Probe onReach={onReach} enabled={false} />);
    rerender(<Probe onReach={onReach} enabled />);
    const onEnter = lastTrigger().onEnter as () => void;
    onEnter();
    onEnter();

    expect(fake.scrollTrigger.create).toHaveBeenCalledTimes(2);
    expect(onReach).toHaveBeenCalledTimes(2);
  });
});
