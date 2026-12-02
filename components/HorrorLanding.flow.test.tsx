/**
 * The page-level flow through the real HorrorLanding: stores, reducer,
 * controller, focus registry, live announcer, and the real Audio_Manager.
 *
 * Seams:
 * - GSAP is mocked. The `useGSAP` mock runs each callback inside a tracked
 *   context, the way the real hook wraps it in `gsap.context()`: every
 *   `ScrollTrigger.create` made during the callback joins that context, and
 *   reverting the context (dependency change or unmount) runs the callback's
 *   cleanup and kills those triggers. `fake.live` holds the contexts that are
 *   still mounted, so "every section's GSAP work was reverted" is
 *   `fake.live.size === 0` plus every created trigger having been killed.
 * - Web Audio: `window.AudioContext` is stubbed with a constructor that
 *   returns a recording `FakeAudioContext`, so HorrorLanding keeps building
 *   its real manager through `createBrowserAudioContext` with no test hook.
 *   `stopAll` is observed through its effect: the ambience sources started
 *   by START are all stopped on EXIT.
 * - `matchMedia` and `requestAnimationFrame` are stubbed; frames run only
 *   when the test flushes them, so "focus moves on the next frame" is
 *   observable.
 *
 * The scare flow (wrong answer, overlay, retry) is covered by task 8: the
 * overlay that owns the `scare-overlay` and `retry` focus targets does not
 * exist yet.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Experience, useExperience } from "@/components/ExperienceContext";
import { HorrorLanding } from "@/components/HorrorLanding";
import {
  createFakeAudio,
  type FakeAudio,
} from "@/lib/audio/testing/fakeAudioContext";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy, fillTemplate } from "@/lib/content/copy";
import { SOUND_PREFERENCE_KEY } from "@/lib/preference/store";

type Vars = Record<string, unknown>;

interface UseGSAPConfig {
  scope?: { current: unknown };
  dependencies?: unknown[];
  revertOnUpdate?: boolean;
}

// jsdom has no matchMedia. ScrollTrigger is mocked, and HorrorLanding reads
// it in an effect.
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
  interface Trigger {
    vars: Vars;
    kill: ReturnType<typeof vi.fn<() => void>>;
  }
  interface Context {
    triggers: Trigger[];
  }
  let current: Context | null = null;
  const live = new Set<Context>();
  const created: Trigger[] = [];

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
    create: vi.fn((vars: Vars) => {
      const trigger: Trigger = { vars, kill: vi.fn() };
      created.push(trigger);
      current?.triggers.push(trigger);
      return trigger;
    }),
    refresh: vi.fn(),
  };

  /** Runs `run` as one gsap.context and returns its revert function. */
  function runContext(run: () => unknown): () => void {
    const context: Context = { triggers: [] };
    const previous = current;
    current = context;
    let cleanup: unknown;
    try {
      cleanup = run();
    } finally {
      current = previous;
    }
    live.add(context);
    return () => {
      if (typeof cleanup === "function") cleanup();
      for (const trigger of context.triggers) trigger.kill();
      live.delete(context);
    };
  }

  return { gsap, scrollTrigger, runContext, live, created };
});

vi.mock("gsap", () => ({ default: fake.gsap, gsap: fake.gsap }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: fake.scrollTrigger }));
vi.mock("gsap/ScrollToPlugin", () => ({
  ScrollToPlugin: { name: "scrollTo" },
}));

// Mirrors useGSAP's contract: runs after layout, re-runs only when the
// dependency list changes, and reverts its context on re-run and unmount.
vi.mock("@gsap/react", async () => {
  const { useLayoutEffect, useRef } = await import("react");
  type Callback = (
    context: object,
    contextSafe: <F>(fn: F) => F,
  ) => void | (() => void);

  function useGSAP(callback: Callback, config?: UseGSAPConfig | unknown[]) {
    const depsRef = useRef<unknown[] | null>(null);
    const revertRef = useRef<(() => void) | null>(null);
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
      revertRef.current?.();
      depsRef.current = deps;
      revertRef.current = fake.runContext(() => callback({}, (fn) => fn));
    });

    useLayoutEffect(
      () => () => {
        revertRef.current?.();
        revertRef.current = null;
      },
      [],
    );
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

function button(name: string) {
  return screen.getByRole("button", { name });
}

const N = CHALLENGES.length;
let fakeAudio: FakeAudio;

beforeEach(() => {
  window.sessionStorage.clear();
  holder.experience = null;
  frames.clear();
  fake.live.clear();
  fake.created.length = 0;
  fakeAudio = createFakeAudio();
  vi.stubGlobal("AudioContext", function AudioContextStub() {
    return fakeAudio.createContext();
  });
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

describe("HorrorLanding flow", () => {
  it("runs sound choice, START, an unlock, Exit, and Return with the right focus, sound, and GSAP cleanup", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { container } = render(
      <HorrorLanding>
        <Capture />
      </HorrorLanding>,
    );
    const experience = holder.experience;
    if (!experience) throw new Error("Experience not captured");
    const sections = () =>
      container.querySelectorAll('[data-section="challenge"]');
    const polite = () => screen.getByRole("status");
    const assertive = () => container.querySelector('[aria-live="assertive"]');

    // Landmarks: one <main>, one <h1> (the wordmark), the ControlBar outside.
    expect(screen.getAllByRole("main")).toHaveLength(1);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(copy.wordmark);

    // 1. Choose sound, then START.
    fireEvent.click(button(copy.sound.enable));
    flushFrames();
    expect(document.activeElement).toBe(button(copy.start));
    fireEvent.click(button(copy.start));
    expect(experience.gameStore.getState().phase).toBe("descent");
    expect(fakeAudio.playing().length).toBeGreaterThan(0);

    // 2. The descent reaches the first Challenge.
    act(() => {
      experience.gameStore.dispatch({ type: "REACH_FIRST_CHALLENGE" });
    });
    expect(experience.gameStore.getState().phase).toBe("challenge");
    flushFrames();

    // 3. A correct answer unlocks the next section and posts the polite message.
    const correct = container.querySelector(
      `[data-option-id="${CHALLENGES[0].correctOptionId}"]`,
    );
    act(() => {
      fireEvent.click(correct as Element);
    });
    expect(sections()).toHaveLength(2);
    expect(
      screen.getByRole("heading", { level: 2, name: CHALLENGES[1].title }),
    ).toBeInTheDocument();
    expect(polite()).toHaveTextContent(
      fillTemplate(copy.live.correct, { solved: 1, total: N }),
    );
    flushFrames();

    // 4. Exit unmounts every section, reverts every GSAP context and
    // ScrollTrigger, stops all sound, and focuses the return control.
    expect(fake.live.size).toBeGreaterThan(0);
    expect(fake.created.length).toBeGreaterThan(0);
    const soundingBeforeExit = fakeAudio.playing();
    expect(soundingBeforeExit.length).toBeGreaterThan(0);

    fireEvent.click(button(copy.exit.control));

    expect(experience.gameStore.getState().phase).toBe("exited");
    expect(container.querySelector("[data-scroll-experience]")).toBeNull();
    expect(sections()).toHaveLength(0);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(
      screen.getByRole("heading", { level: 2, name: copy.exit.heading }),
    ).toBeInTheDocument();
    expect(fake.live.size).toBe(0);
    for (const trigger of fake.created) {
      expect(trigger.kill).toHaveBeenCalled();
    }
    expect(fakeAudio.playing()).toEqual([]);
    expect(
      screen.queryByRole("button", { name: copy.exit.control }),
    ).toBeNull();

    flushFrames();
    expect(document.activeElement).toBe(button(copy.exit.return));
    expect(assertive()).toHaveTextContent(copy.live.exited);
    expect(screen.getAllByRole("main")).toHaveLength(1);

    // 5. Return focuses START, scrolls to the top, and keeps the preference.
    fireEvent.click(button(copy.exit.return));
    expect(experience.gameStore.getState().phase).toBe("entrance");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
    expect(container.querySelector('[data-section="descent"]')).toBeNull();

    flushFrames();
    expect(document.activeElement).toBe(button(copy.start));
    expect(experience.preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(window.sessionStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("enabled");
    expect(button(copy.mute.on)).toBeInTheDocument();
    // No sound until a new gesture (Req 11.9).
    expect(fakeAudio.playing()).toEqual([]);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
