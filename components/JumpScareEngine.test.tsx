/**
 * The JumpScareEngine host with stub variants, a real ScareEngine, and a real
 * controller over real stores. The Audio_Manager is a recording fake, so
 * "zero cues" is "zero `playStinger` calls". Timers are fake: each stub
 * variant schedules its own cue and end with `setTimeout`, so retry timing is
 * read off the fake clock.
 */
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ExperienceContext,
  type Experience,
} from "@/components/ExperienceContext";
import { JumpScareEngine } from "@/components/JumpScareEngine";
import type { HorrorAudioManager } from "@/lib/audio/types";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import {
  createDomFocus,
  createExperienceController,
  createLiveAnnouncer,
} from "@/lib/controller/ExperienceController";
import { createGameStore } from "@/lib/game/store";
import {
  createPreferenceStore,
  type PreferenceStorage,
  type StoredSoundPreference,
} from "@/lib/preference/store";
import { createScareEngine } from "@/lib/scare/engine";
import { createScareRegistry } from "@/lib/scare/registry";
import { SCARE_WATCHDOG_MS } from "@/lib/scare/watchdog";
import type { ScareContext, ScareVariant } from "@/lib/scare/types";

function createMemoryStorage(): PreferenceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const noop = () => {};

/** An Audio_Manager that only records stinger requests. */
function createStingerLog() {
  const stingers: string[] = [];
  const audio: HorrorAudioManager = {
    unlock: () => Promise.resolve(),
    startAmbience: noop,
    setIntensity: noop,
    setPersonalityAmbient: noop,
    playStinger: (id) => stingers.push(id),
    playTick: noop,
    playFinalSwell: noop,
    mute: noop,
    unmute: noop,
    stopAll: noop,
    stopScareSounds: noop,
    suspend: noop,
    resume: noop,
    dispose: noop,
  };
  return { audio, stingers };
}

/**
 * A stub variant. It draws one node into `ctx.root`, requests its cue on the
 * first tick (like the toolkit), and ends after `endMs` unless `endMs` is
 * null (it never ends) or `throws` is set (play() fails like a build error).
 */
function stubVariant(
  id: string,
  { endMs = 1500, throws = false }: { endMs?: number | null; throws?: boolean },
) {
  const stop = vi.fn();
  const contexts: ScareContext[] = [];
  const variant: ScareVariant = {
    id,
    prepare: () => Promise.resolve(),
    assetsReady: true,
    luminanceTrack: () => [],
    play(ctx) {
      contexts.push(ctx);
      if (throws) throw new Error(`${id} failed to build`);
      const art = document.createElement("div");
      art.dataset.testid = `art-${id}`;
      ctx.root.append(art);
      const cue = setTimeout(() => ctx.requestCue(id), 0);
      const end =
        endMs === null
          ? null
          : setTimeout(() => ctx.onMainSequenceEnd(), endMs);
      return {
        stop() {
          clearTimeout(cue);
          if (end !== null) clearTimeout(end);
          stop();
        },
      };
    },
  };
  return { variant, stop, contexts };
}

interface SetupOptions {
  variants: ScareVariant[];
  preference?: StoredSoundPreference;
}

async function setup({ variants, preference = "enabled" }: SetupOptions) {
  const registry = createScareRegistry();
  variants.forEach((v) => registry.register(v));
  const engine = createScareEngine({ variants: registry.list });
  engine.preload();
  await vi.advanceTimersByTimeAsync(0);

  const preferenceStore = createPreferenceStore(createMemoryStorage);
  preferenceStore.set(preference);
  const { audio, stingers } = createStingerLog();
  const focus = createDomFocus();
  const live = createLiveAnnouncer();
  const gameStore = createGameStore(CHALLENGES.length);
  const controller = createExperienceController({
    gameStore,
    preferenceStore,
    audio,
    catalog: CHALLENGES,
    rng: () => 0,
    getUsableVariantIds: () => engine.usableIds(),
    focus,
    announce: live,
    scheduleFocus: (run) => run(),
  });
  const experience: Experience = {
    gameStore,
    preferenceStore,
    controller,
    focus,
    live,
  };
  const onRetry = vi.fn();
  const wrap = (node: ReactNode) => (
    <ExperienceContext value={experience}>{node}</ExperienceContext>
  );
  const scare = (props: {
    active: boolean;
    variantId: string | null;
    soundEnabled?: boolean;
  }) => (
    <JumpScareEngine
      engine={engine}
      intensity={2}
      reducedMotion={false}
      soundEnabled={preference === "enabled"}
      onRetry={onRetry}
      {...props}
    />
  );
  const view = render(wrap(scare({ active: true, variantId: variants[0].id })));
  const rerender = (props: Parameters<typeof scare>[0]) =>
    view.rerender(wrap(scare(props)));
  return { engine, stingers, onRetry, rerender, view };
}

const queryRetry = () => screen.queryByRole("button", { name: copy.retry });

/** Advances the fake clock inside act, so React commits timer-driven state. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("JumpScareEngine", () => {
  it("renders nothing while inactive", async () => {
    const ending = stubVariant("ending", {});
    const { rerender } = await setup({ variants: [ending.variant] });

    rerender({ active: false, variantId: null });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("plays the variant into the open overlay and shows retry when the main sequence ends", async () => {
    const ending = stubVariant("ending", { endMs: 1500 });
    await setup({ variants: [ending.variant] });

    const dialog = screen.getByRole("dialog", { name: copy.scare.label });
    expect(ending.contexts).toHaveLength(1);
    const [ctx] = ending.contexts;
    expect(dialog).toContainElement(ctx.root);
    expect(ctx.root.closest("[aria-hidden='true']")).not.toBeNull();
    expect(ctx).toMatchObject({ intensity: 2, reducedMotion: false });
    expect(queryRetry()).toBeNull();

    await advance(1499);
    expect(queryRetry()).toBeNull();

    await advance(1);
    expect(queryRetry()).not.toBeNull();
    // The controller's retry focus move lands on the registered control.
    expect(document.activeElement).toBe(queryRetry());
    expect(ending.stop).not.toHaveBeenCalled();
  });

  it("stops a variant that never ends and shows retry at 5000 ms", async () => {
    const stuck = stubVariant("stuck", { endMs: null });
    await setup({ variants: [stuck.variant] });

    await advance(SCARE_WATCHDOG_MS - 1);
    expect(queryRetry()).toBeNull();
    expect(stuck.stop).not.toHaveBeenCalled();

    await advance(1);
    expect(queryRetry()).not.toBeNull();
    expect(stuck.stop).toHaveBeenCalledTimes(1);
  });

  it("does not let the watchdog fire after the sequence ended", async () => {
    const ending = stubVariant("ending", { endMs: 1500 });
    await setup({ variants: [ending.variant] });

    await advance(SCARE_WATCHDOG_MS * 2);

    expect(queryRetry()).not.toBeNull();
    expect(ending.stop).not.toHaveBeenCalled();
  });

  it("shows retry within 1000 ms when the variant throws, and excludes it next time", async () => {
    // React reports the caught error to the console; keep the output clean.
    vi.spyOn(console, "error").mockImplementation(noop);
    const throwing = stubVariant("throwing", { throws: true });
    const other = stubVariant("other", {});
    const { engine, rerender } = await setup({
      variants: [throwing.variant, other.variant],
    });
    expect(throwing.contexts).toHaveLength(1);

    // Shown in the boundary's commit, with no time passing.
    expect(queryRetry()).not.toBeNull();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(engine.usableIds()).toEqual(["other"]);

    // The next scare cannot pick it, and plays normally.
    rerender({ active: false, variantId: null });
    rerender({ active: true, variantId: "other" });
    expect(queryRetry()).toBeNull();
    expect(other.contexts).toHaveLength(1);
    await advance(1500);
    expect(queryRetry()).not.toBeNull();
  });

  it("requests the stinger only while sound is on, with identical timing", async () => {
    const timings: Record<string, number> = {};
    for (const preference of ["enabled", "disabled"] as const) {
      const ending = stubVariant("ending", { endMs: 1500 });
      const { stingers, view } = await setup({
        variants: [ending.variant],
        preference,
      });
      let elapsed = 0;
      while (queryRetry() === null && elapsed < SCARE_WATCHDOG_MS) {
        await advance(100);
        elapsed += 100;
      }
      timings[preference] = elapsed;
      expect(stingers).toEqual(preference === "enabled" ? ["ending"] : []);
      view.unmount();
    }
    expect(timings.enabled).toBe(1500);
    expect(timings.disabled).toBe(timings.enabled);
  });

  it("requests no cue after the Visitor mutes mid-scare", async () => {
    const ending = stubVariant("ending", { endMs: 1500 });
    const { stingers, rerender } = await setup({ variants: [ending.variant] });

    rerender({ active: true, variantId: "ending", soundEnabled: false });
    await advance(1500);

    expect(stingers).toEqual([]);
  });

  it("stops the variant and removes the overlay as soon as the scare ends (EXIT)", async () => {
    const stuck = stubVariant("stuck", { endMs: null });
    const { rerender } = await setup({ variants: [stuck.variant] });
    await advance(500);

    rerender({ active: false, variantId: null });

    expect(stuck.stop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[data-testid='art-stuck']")).toBeNull();
    // Nothing fires later from the stopped scare.
    await advance(SCARE_WATCHDOG_MS);
    expect(stuck.stop).toHaveBeenCalledTimes(1);
  });

  it("forwards retry from the overlay", async () => {
    const ending = stubVariant("ending", { endMs: 1500 });
    const { onRetry } = await setup({ variants: [ending.variant] });
    await advance(1500);

    act(() => queryRetry()?.click());

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows retry at once when no variant, not even the fallback, can play", async () => {
    const ending = stubVariant("ending", {});
    const { rerender } = await setup({ variants: [ending.variant] });
    rerender({ active: false, variantId: null });

    rerender({ active: true, variantId: "missing" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(queryRetry()).not.toBeNull();
  });
});
