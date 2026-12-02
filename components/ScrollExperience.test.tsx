import { act, fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Experience, useExperience } from "@/components/ExperienceContext";
import { HorrorLanding } from "@/components/HorrorLanding";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import type { GameEvent } from "@/lib/game/types";

type Vars = Record<string, unknown>;

interface UseGSAPConfig {
  scope?: { current: unknown };
  dependencies?: unknown[];
  revertOnUpdate?: boolean;
}

// jsdom has no matchMedia. HorrorLanding reads it in an effect.
vi.hoisted(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

const fake = vi.hoisted(() => {
  const tween = { isActive: () => false, kill: () => {} };
  const timeline = { fromTo: () => timeline };
  const gsap = {
    registerPlugin: vi.fn(),
    set: vi.fn(),
    to: vi.fn<(target: unknown, vars: Vars) => typeof tween>(() => tween),
    fromTo: vi.fn(),
    timeline: vi.fn(() => timeline),
    matchMedia: vi.fn(() => ({ add: vi.fn(), revert: vi.fn() })),
  };
  const scrollTrigger = {
    create: vi.fn((vars: Vars) => ({ vars, kill: vi.fn() })),
    refresh: vi.fn(),
  };
  return { gsap, scrollTrigger };
});

vi.mock("gsap", () => ({ default: fake.gsap, gsap: fake.gsap }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: fake.scrollTrigger }));
vi.mock("gsap/ScrollToPlugin", () => ({
  ScrollToPlugin: { name: "scrollTo" },
}));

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

// A manual animation-frame queue, so "on the next frame" is observable.
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 1;

function flushFrames() {
  const pending = [...frames.values()];
  frames.clear();
  act(() => {
    for (const run of pending) run(0);
  });
}

const holder: { experience: Experience | null } = { experience: null };

function Capture() {
  const experience = useExperience();
  useLayoutEffect(() => {
    holder.experience = experience;
  }, [experience]);
  return null;
}

function renderGate() {
  const view = render(
    // HorrorLanding renders ScrollExperience itself (task 7.10).
    <HorrorLanding>
      <Capture />
    </HorrorLanding>,
  );
  const experience = holder.experience;
  if (!experience) throw new Error("Experience not captured");
  const dispatch = (...events: GameEvent[]) =>
    act(() => {
      for (const event of events) experience.gameStore.dispatch(event);
    });
  return { ...view, experience, dispatch };
}

function challengeSections(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll('[data-section="challenge"]'));
}

function sealedPassage(container: HTMLElement): Element | null {
  return container.querySelector("[data-sealed-passage]");
}

function heading(title: string) {
  return screen.getByRole("heading", { level: 2, name: title });
}

/** Chooses no sound and activates START through the real controls. */
function startRun() {
  fireEvent.click(screen.getByRole("button", { name: copy.sound.disable }));
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
}

const N = CHALLENGES.length;
const FOCUSABLE =
  "button, a, input, select, textarea, [tabindex], [contenteditable]";

beforeEach(() => {
  window.sessionStorage.clear();
  holder.experience = null;
  frames.clear();
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, run);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("ScrollExperience (Scroll_Gate)", () => {
  it("renders only the entrance and the sealed passage in `entrance`", () => {
    const { container } = renderGate();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      copy.wordmark,
    );
    expect(container.querySelector('[data-section="descent"]')).toBeNull();
    expect(challengeSections(container)).toHaveLength(0);
    expect(screen.queryByText(copy.descent.notAlone)).toBeNull();

    const root = container.querySelector("[data-scroll-experience]");
    expect(root?.children).toHaveLength(2);
    expect(root?.lastElementChild).toBe(sealedPassage(container));
  });

  it("renders exactly one ChallengeSection in `descent`, followed by the sealed passage, and scrolls once to the descent", () => {
    const { container } = renderGate();
    startRun();

    expect(container.querySelector('[data-section="descent"]')).not.toBeNull();
    const sections = challengeSections(container);
    expect(sections).toHaveLength(1);
    expect(sections[0]).toHaveAttribute("data-challenge-id", CHALLENGES[0].id);
    expect(screen.queryByText(CHALLENGES[1].title)).toBeNull();

    const root = container.querySelector("[data-scroll-experience]");
    expect(root?.lastElementChild).toBe(sealedPassage(container));
    expect(
      sections[0].compareDocumentPosition(sealedPassage(container) as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const scrolls = fake.gsap.to.mock.calls.filter(
      ([target]) => target === window,
    );
    expect(scrolls).toHaveLength(1);
    // Compared by identity: a deep match on a DOM node walks the whole tree.
    const scrollTo = scrolls[0][1].scrollTo as Vars;
    expect(scrollTo.y).toBe(
      container.querySelector('[data-gate-section="descent"]'),
    );
    expect(scrollTo.autoKill).toBe(true);
  });

  it("unlocks the next Challenge on a correct answer, refreshes ScrollTrigger once on the next frame, and focuses the new heading without scrolling", () => {
    const { container } = renderGate();
    startRun();

    // The midpoint trigger on the first Challenge moves descent -> challenge.
    const trigger = fake.scrollTrigger.create.mock.calls.at(-1)?.[0];
    expect(trigger).toMatchObject({ start: "top center", once: true });
    act(() => (trigger?.onEnter as () => void)());
    expect(holder.experience?.gameStore.getState().phase).toBe("challenge");
    flushFrames();
    fake.scrollTrigger.refresh.mockClear();

    const focusSpy = vi.spyOn(HTMLElement.prototype, "focus");
    const scrollY = window.scrollY;
    const correct = container.querySelector(
      `[data-option-id="${CHALLENGES[0].correctOptionId}"]`,
    );
    act(() => {
      fireEvent.click(correct as Element);
    });

    expect(challengeSections(container)).toHaveLength(2);
    expect(heading(CHALLENGES[1].title)).toBeInTheDocument();
    expect(fake.scrollTrigger.refresh).not.toHaveBeenCalled();

    flushFrames();

    const next = heading(CHALLENGES[1].title);
    expect(fake.scrollTrigger.refresh).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(next);
    expect(next).toHaveAttribute("tabindex", "-1");
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(focusSpy.mock.contexts[0]).toBe(next);
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(window.scrollY).toBe(scrollY);

    flushFrames();
    expect(fake.scrollTrigger.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps every locked Challenge and the final section out of the DOM", () => {
    const { container, dispatch } = renderGate();
    dispatch(
      { type: "START" },
      { type: "REACH_FIRST_CHALLENGE" },
      { type: "ANSWER_CORRECT", index: 0 },
      { type: "ANSWER_CORRECT", index: 1 },
    );

    expect(
      challengeSections(container).map((s) =>
        s.getAttribute("data-challenge-id"),
      ),
    ).toEqual(CHALLENGES.slice(0, 3).map((c) => c.id));
    for (const locked of CHALLENGES.slice(3)) {
      expect(screen.queryByText(locked.title)).toBeNull();
      expect(screen.queryByText(locked.scenario)).toBeNull();
    }
    expect(container.querySelector('[data-section="final"]')).toBeNull();
    expect(screen.queryByText(copy.final.survived)).toBeNull();
    expect(sealedPassage(container)).not.toBeNull();
  });

  it("renders every Challenge plus the final stub and no sealed passage in `complete`, and nothing in `exited`", () => {
    const { container, dispatch } = renderGate();
    dispatch(
      { type: "START" },
      ...CHALLENGES.map((_, index): GameEvent => ({
        type: "ANSWER_CORRECT",
        index,
      })),
    );

    expect(challengeSections(container)).toHaveLength(N);
    const final = heading(copy.final.survived);
    expect(final).toHaveAttribute("tabindex", "-1");
    expect(sealedPassage(container)).toBeNull();
    expect(
      container
        .querySelector('[data-section="final"]')
        ?.querySelector("button"),
    ).toBeNull();

    // The controller focuses the final heading through the registry.
    flushFrames();
    expect(document.activeElement).toBe(final);

    dispatch({ type: "EXIT" });
    expect(container.querySelector("[data-scroll-experience]")).toBeNull();
  });

  it("shows the Wrong marker on the picked option while scaring and clears it on retry", () => {
    const { container, dispatch } = renderGate();
    dispatch({ type: "START" }, { type: "REACH_FIRST_CHALLENGE" });
    const wrong = CHALLENGES[0].options.find(
      (option) => option.id !== CHALLENGES[0].correctOptionId,
    );
    const button = () =>
      container.querySelector(`[data-option-id="${wrong?.id}"]`);

    act(() => {
      fireEvent.click(button() as Element);
    });
    expect(holder.experience?.gameStore.getState().phase).toBe("scaring");
    expect(button()).toHaveAttribute("data-marker", "incorrect");
    expect(button()).toBeDisabled();

    dispatch({ type: "RETRY" });
    expect(button()).toHaveAttribute("data-marker", "none");
    expect(button()).toBeEnabled();
  });

  it("makes the sealed passage aria-hidden, inert, and free of focusable children", () => {
    const { container } = renderGate();
    const passage = sealedPassage(container);

    expect(passage).toHaveAttribute("aria-hidden", "true");
    expect(passage).toHaveAttribute("inert");
    expect(passage?.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });
});
