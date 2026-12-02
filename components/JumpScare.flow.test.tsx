/**
 * The scare flow end to end through the real HorrorLanding: stores, reducer,
 * catalog, controller, focus registry, live announcer, ScareEngine, the
 * JumpScareEngine host and overlay, and the real Audio_Manager.
 *
 * Seams:
 * - `@/lib/scare/variants` is mocked so the module registry holds exactly one
 *   stub variant, `stub-scare`. With a single usable variant the real
 *   `selectVariant` always picks it (Req 7.2), so no RNG is stubbed. Each test
 *   sets `stub.endMs`: the main sequence ends after that long, or never
 *   (`null`). The stub requests its cue on the first tick, like the toolkit.
 * - GSAP is mocked (only the sections use it; the stub variant does not).
 * - Web Audio: `window.AudioContext` returns a recording `FakeAudioContext`,
 *   so the page builds its real manager. A source's effective end is the
 *   `when` of its last `stop()` call, as in Web Audio, where a later
 *   `stop()` replaces the scheduled one.
 * - Timers, `Date`, and animation frames are fake, so "within N ms" is read
 *   off the fake clock and the controller's next-frame focus moves run when
 *   the test advances it.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Experience, useExperience } from "@/components/ExperienceContext";
import { HorrorLanding } from "@/components/HorrorLanding";
import {
  createFakeAudio,
  type FakeAudio,
} from "@/lib/audio/testing/fakeAudioContext";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import type { ScareContext, ScareVariant } from "@/lib/scare/types";
import { SCARE_WATCHDOG_MS } from "@/lib/scare/watchdog";

type Vars = Record<string, unknown>;

interface UseGSAPConfig {
  scope?: { current: unknown };
  dependencies?: unknown[];
}

// jsdom has no matchMedia; HorrorLanding reads it in an effect.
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
    create: vi.fn(() => ({ kill: vi.fn() })),
    refresh: vi.fn(),
  };
  return { gsap, scrollTrigger };
});

vi.mock("gsap", () => ({ default: fake.gsap, gsap: fake.gsap }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: fake.scrollTrigger }));
vi.mock("gsap/ScrollToPlugin", () => ({
  ScrollToPlugin: { name: "scrollTo" },
}));

// Runs after layout, re-runs only when the dependency list changes, and runs
// the callback's cleanup on re-run and unmount, like the real hook.
vi.mock("@gsap/react", async () => {
  const { useLayoutEffect, useRef } = await import("react");
  type Callback = (
    context: object,
    contextSafe: <F>(fn: F) => F,
  ) => void | (() => void);

  function useGSAP(callback: Callback, config?: UseGSAPConfig | unknown[]) {
    const depsRef = useRef<unknown[] | null>(null);
    const cleanupRef = useRef<(() => void) | null>(null);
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
      const cleanup = callback({}, (fn) => fn);
      cleanupRef.current = typeof cleanup === "function" ? cleanup : null;
    });

    useLayoutEffect(
      () => () => {
        cleanupRef.current?.();
        cleanupRef.current = null;
      },
      [],
    );
  }

  return { useGSAP };
});

const stub = vi.hoisted(() => {
  const state = {
    /** When the main sequence ends after play(); null never ends. */
    endMs: 1500 as number | null,
    /** `Date.now()` at each play() call. */
    playedAt: [] as number[],
    contexts: [] as ScareContext[],
    stop: vi.fn(),
  };
  const variant: ScareVariant = {
    id: "stub-scare",
    assetsReady: true,
    prepare: () => Promise.resolve(),
    luminanceTrack: () => [],
    play(ctx) {
      state.playedAt.push(Date.now());
      state.contexts.push(ctx);
      const art = document.createElement("div");
      art.dataset.stubArt = "";
      ctx.root.append(art);
      const cue = setTimeout(() => ctx.requestCue("stub-scare"), 0);
      const endMs = state.endMs;
      const end =
        endMs === null
          ? null
          : setTimeout(() => ctx.onMainSequenceEnd(), endMs);
      return {
        stop() {
          clearTimeout(cue);
          if (end !== null) clearTimeout(end);
          state.stop();
        },
      };
    },
  };
  return { state, variant };
});

// The registry holds only the stub: the six real variants never load.
vi.mock("@/lib/scare/variants", async () => {
  const { registerScareVariant } = await import("@/lib/scare/registry");
  registerScareVariant(stub.variant);
  return {};
});

const holder: { experience: Experience | null } = { experience: null };

function Capture() {
  const experience = useExperience();
  useLayoutEffect(() => {
    holder.experience = experience;
  }, [experience]);
  return null;
}

/** Advances the fake clock inside act, so React commits timer-driven state. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const button = (name: string) => screen.getByRole("button", { name });
const queryRetry = () => screen.queryByRole("button", { name: copy.retry });

const FIRST = CHALLENGES[0];
// A wrong option that is not the first, so "focus returns to the first
// Answer_Option" is not satisfied by the clicked button by accident.
const WRONG_ID = FIRST.options.find(
  (option, position) => position > 0 && option.id !== FIRST.correctOptionId,
)?.id;

function options(): HTMLElement[] {
  const group = screen.getByRole("group", { name: FIRST.question });
  return within(group).getAllByRole("button");
}

function wrongOption(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-option-id="${WRONG_ID}"]`,
  );
  if (!element) throw new Error("wrong option not rendered");
  return element;
}

let fakeAudio: FakeAudio;

/** Sources started at or after event `since`. */
function sourcesStartedSince(since: number): string[] {
  return fakeAudio.events
    .slice(since)
    .flatMap((event) => (event.type === "start" ? [event.node] : []));
}

/** The `when` of the last `stop()` on `node`: when it actually goes silent. */
function effectiveEnd(node: string): number {
  let end = Number.POSITIVE_INFINITY;
  for (const event of fakeAudio.events) {
    if (event.type === "stop" && event.node === node) end = event.when;
  }
  return end;
}

/**
 * Counts announcements in the assertive region. LiveRegion re-mounts its
 * message node for every post, so each post is one added element.
 */
function watchAssertive(container: HTMLElement) {
  const region = container.querySelector('[aria-live="assertive"]');
  if (!region) throw new Error("assertive region missing");
  const posts: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        posts.push(node.textContent ?? "");
      }
    }
  });
  observer.observe(region, { childList: true });
  return { region, posts, disconnect: () => observer.disconnect() };
}

/** Renders the page, enables sound, starts, and reaches the first Challenge. */
async function reachFirstChallenge() {
  const view = render(
    <HorrorLanding>
      <Capture />
    </HorrorLanding>,
  );
  const experience = holder.experience;
  if (!experience) throw new Error("Experience not captured");
  // Idle-time preload settles: the stub becomes usable.
  await advance(50);

  fireEvent.click(button(copy.sound.enable));
  await advance(50);
  fireEvent.click(button(copy.start));
  act(() => {
    experience.gameStore.dispatch({ type: "REACH_FIRST_CHALLENGE" });
  });
  await advance(50);
  expect(experience.gameStore.getState().phase).toBe("challenge");
  return { ...view, experience };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "Date",
    ],
  });
  window.sessionStorage.clear();
  holder.experience = null;
  stub.state.endMs = 1500;
  stub.state.playedAt.length = 0;
  stub.state.contexts.length = 0;
  stub.state.stop.mockClear();
  fakeAudio = createFakeAudio();
  vi.stubGlobal("AudioContext", function AudioContextStub() {
    return fakeAudio.createContext();
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("Jump scare flow", () => {
  it("opens the overlay and calls play() within 150 ms of the wrong-answer click", async () => {
    await reachFirstChallenge();
    expect(screen.queryByRole("dialog")).toBeNull();

    const clickedAt = Date.now();
    fireEvent.click(wrongOption());

    // Nothing has advanced the clock: the overlay and play() are in the
    // click's own commit.
    expect(
      screen.getByRole("dialog", { name: copy.scare.label }),
    ).toBeInTheDocument();
    expect(stub.state.playedAt).toHaveLength(1);
    expect(stub.state.playedAt[0] - clickedAt).toBeLessThanOrEqual(150);
    const [ctx] = stub.state.contexts;
    expect(screen.getByRole("dialog")).toContainElement(ctx.root);
  });

  it("retries: one announcement, overlay closes, scare audio stops, focus returns to the first option", async () => {
    const { container, experience } = await reachFirstChallenge();
    const assertive = watchAssertive(container);
    const politeBefore = screen.getByRole("status").textContent;
    const ambience = fakeAudio.playing();
    expect(ambience.length).toBeGreaterThan(0);
    const mark = fakeAudio.events.length;

    fireEvent.click(wrongOption());
    expect(experience.gameStore.getState().phase).toBe("scaring");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // The stinger starts on the variant's first tick.
    await advance(0);
    const stinger = sourcesStartedSince(mark);
    expect(stinger.length).toBeGreaterThan(0);

    // The main sequence ends; retry shows and takes focus (Req 6.1).
    await advance(1500);
    const retry = queryRetry();
    expect(retry).not.toBeNull();
    await advance(16);
    expect(document.activeElement).toBe(retry);

    // The audio clock reads 1.5 s when the Visitor retries, while the
    // stinger is still scheduled to ring past that.
    const audioContext = fakeAudio.contexts[0];
    audioContext.currentTime = 1.5;
    const retriedAt = Date.now();
    fireEvent.click(button(copy.retry));

    // Req 6.2: back to the same Challenge, progress unchanged.
    const state = experience.gameStore.getState();
    expect(state.phase).toBe("challenge");
    expect(state.challengeIndex).toBe(0);
    expect(state.solved).toBe(0);
    expect(state.attempts[0]).toBe(1);

    // Req 6.7, 7.11: the overlay is gone in the retry's own commit, the
    // variant is released, and every stinger source falls silent within
    // 500 ms of the audio clock.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stub.state.stop).toHaveBeenCalledTimes(1);
    for (const node of stinger) {
      expect(effectiveEnd(node)).toBeLessThanOrEqual(
        audioContext.currentTime + 0.5,
      );
    }
    // The ambience bed keeps playing through the retry.
    const stillPlaying = fakeAudio.playing();
    for (const node of ambience) expect(stillPlaying).toContain(node);

    // Req 15.5: focus lands on the first Answer_Option within 100 ms.
    await advance(100);
    expect(Date.now() - retriedAt).toBeLessThanOrEqual(100);
    const [firstOption] = options();
    expect(document.activeElement).toBe(firstOption);
    // Req 6.3: every option is unselected and selectable again.
    for (const option of options()) {
      expect(option).toBeEnabled();
      expect(option).toHaveAttribute("data-marker", "none");
    }

    // Req 15.8: exactly one assertive post for the scare; polite untouched.
    expect(assertive.posts).toEqual([copy.live.incorrect]);
    expect(assertive.region).toHaveTextContent(copy.live.incorrect);
    expect(screen.getByRole("status").textContent).toBe(politeBefore);
    assertive.disconnect();
  });

  it("shows retry at 5000 ms when the variant never ends", async () => {
    stub.state.endMs = null;
    await reachFirstChallenge();

    fireEvent.click(wrongOption());
    await advance(SCARE_WATCHDOG_MS - 1);
    expect(queryRetry()).toBeNull();
    expect(stub.state.stop).not.toHaveBeenCalled();

    await advance(1);
    expect(queryRetry()).not.toBeNull();
    expect(stub.state.stop).toHaveBeenCalledTimes(1);
    await advance(16);
    expect(document.activeElement).toBe(queryRetry());
  });

  it("ignores a second wrong answer while scaring: one overlay, one play()", async () => {
    const { container, experience } = await reachFirstChallenge();
    const assertive = watchAssertive(container);

    fireEvent.click(wrongOption());
    const during = experience.gameStore.getState();

    // The option is disabled and inert, so a click does nothing; a trigger
    // that reaches the controller anyway must not start a second scare.
    fireEvent.click(wrongOption());
    act(() => {
      if (WRONG_ID) experience.controller.select(0, WRONG_ID);
    });
    await advance(1500);

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(stub.state.playedAt).toHaveLength(1);
    expect(experience.gameStore.getState()).toBe(during);
    expect(assertive.posts).toEqual([copy.live.incorrect]);
    assertive.disconnect();
  });
});
