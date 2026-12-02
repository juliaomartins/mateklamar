import { describe, expect, it, vi } from "vitest";
import type { HorrorAudioManager } from "@/lib/audio/types";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy, fillTemplate } from "@/lib/content/copy";
import { createGameStore, type GameStore } from "@/lib/game/store";
import {
  createPreferenceStore,
  type PreferenceStorage,
  type StoredSoundPreference,
} from "@/lib/preference/store";
import type { Rng } from "@/lib/scare/types";
import {
  createDomFocus,
  createExperienceController,
  createLazyAudio,
  createLiveAnnouncer,
  type FocusTarget,
} from "./ExperienceController";

const TOTAL = CHALLENGES.length;

function createMemoryStorage(): PreferenceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

type AudioMethod = keyof HorrorAudioManager;

/** Records every Audio_Manager call, in order, into the shared log. */
function createFakeAudio(log: string[]): {
  audio: HorrorAudioManager;
  calls: Array<{ method: AudioMethod; args: unknown[] }>;
} {
  const calls: Array<{ method: AudioMethod; args: unknown[] }> = [];
  const record =
    (method: AudioMethod) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      log.push(`audio:${method}`);
    };
  const audio: HorrorAudioManager = {
    unlock: (...args: unknown[]) => {
      record("unlock")(...args);
      return Promise.resolve();
    },
    startAmbience: record("startAmbience"),
    setIntensity: record("setIntensity"),
    setPersonalityAmbient: record("setPersonalityAmbient"),
    playStinger: record("playStinger"),
    playTick: record("playTick"),
    playFinalSwell: record("playFinalSwell"),
    mute: record("mute"),
    unmute: record("unmute"),
    stopAll: record("stopAll"),
    stopScareSounds: record("stopScareSounds"),
    suspend: record("suspend"),
    resume: record("resume"),
    dispose: record("dispose"),
  };
  return { audio, calls };
}

/** Wraps a real game store so dispatches land in the shared call log. */
function recordDispatches(store: GameStore, log: string[]): GameStore {
  return {
    ...store,
    dispatch(event) {
      log.push(`dispatch:${event.type}`);
      store.dispatch(event);
    },
  };
}

function setup({
  preference,
  rng = () => 0,
  usable = ["revenant-face", "glitch-silhouette", "rush-zoom"],
}: {
  preference?: StoredSoundPreference;
  rng?: Rng;
  usable?: readonly string[];
} = {}) {
  const log: string[] = [];
  const gameStore = recordDispatches(createGameStore(TOTAL), log);
  const preferenceStore = createPreferenceStore(createMemoryStorage);
  if (preference) preferenceStore.set(preference);
  const { audio, calls } = createFakeAudio(log);
  const focused: FocusTarget[] = [];
  const polite: string[] = [];
  const assertive: string[] = [];
  const controller = createExperienceController({
    gameStore,
    preferenceStore,
    audio,
    catalog: CHALLENGES,
    rng,
    getUsableVariantIds: () => usable,
    focus: { focusTarget: (target) => focused.push(target) },
    announce: {
      polite: (message) => polite.push(message),
      assertive: (message) => assertive.push(message),
    },
    // Synchronous, so each assertion sees the focus move of the last action.
    scheduleFocus: (run) => run(),
  });
  controller.connect();

  const methods = () => calls.map((call) => call.method);
  const argsOf = (method: AudioMethod) =>
    calls.filter((call) => call.method === method).map((call) => call.args);

  /** Brings the run to the first Challenge, then clears the logs. */
  function reachChallenge() {
    controller.start();
    gameStore.dispatch({ type: "REACH_FIRST_CHALLENGE" });
    reset();
  }

  function reset() {
    log.length = 0;
    calls.length = 0;
    focused.length = 0;
    polite.length = 0;
    assertive.length = 0;
  }

  return {
    controller,
    gameStore,
    preferenceStore,
    log,
    methods,
    argsOf,
    focused,
    polite,
    assertive,
    reachChallenge,
    reset,
  };
}

const correctId = (index: number) => CHALLENGES[index].correctOptionId;
const wrongId = (index: number) =>
  CHALLENGES[index].options.find((o) => o.id !== correctId(index))!.id;

describe("ExperienceController gestures", () => {
  it("START with sound enabled unlocks before dispatch and starts ambience", () => {
    const t = setup({ preference: "enabled" });

    t.controller.start();

    expect(t.log.slice(0, 2)).toEqual(["audio:unlock", "dispatch:START"]);
    expect(t.methods()).toContain("startAmbience");
    expect(t.gameStore.getState().phase).toBe("descent");
    // Focus stays on START during the descent.
    expect(t.focused).toEqual([]);
  });

  it("START with sound disabled neither unlocks nor starts ambience", () => {
    const t = setup({ preference: "disabled" });

    t.controller.start();

    expect(t.methods()).toEqual([]);
    expect(t.gameStore.getState().phase).toBe("descent");
  });

  it("enableSound sets the preference and unlocks inside the same call", () => {
    const t = setup();

    t.controller.enableSound();

    expect(t.preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(t.methods()).toEqual(["unlock"]);
    expect(t.focused).toEqual([{ kind: "start" }]);
  });

  it("disableSound sets the preference without touching audio", () => {
    const t = setup();

    t.controller.disableSound();

    expect(t.preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(t.methods()).toEqual([]);
    expect(t.focused).toEqual([{ kind: "start" }]);
  });

  it("select with an unknown option dispatches nothing", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();
    const before = t.gameStore.getState();

    t.controller.select(0, "no-such-option");
    t.controller.select(99, correctId(0));

    expect(t.log.filter((entry) => entry.startsWith("dispatch:"))).toEqual([]);
    expect(t.gameStore.getState()).toBe(before);
  });

  it("toggleMute mutes while enabled and unmutes with the current phase", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();

    t.controller.toggleMute();
    expect(t.methods()).toEqual(["mute"]);

    t.preferenceStore.set("disabled");
    t.reset();
    t.controller.toggleMute();
    expect(t.argsOf("unmute")).toEqual([["challenge", 0, "drone-low"]]);
  });
});

describe("ExperienceController transition effects", () => {
  it("entering a Challenge sets its ambient layer and intensity", () => {
    const t = setup({ preference: "enabled" });
    t.controller.start();
    t.reset();

    t.gameStore.dispatch({ type: "REACH_FIRST_CHALLENGE" });

    expect(t.argsOf("setPersonalityAmbient")).toEqual([["drone-low"]]);
    expect(t.argsOf("setIntensity")).toEqual([[0]]);
  });

  it("ANSWER_CORRECT plays the unlock tick, posts live.correct, and focuses the next heading", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();

    t.controller.select(0, correctId(0));

    expect(t.log).toContain("dispatch:ANSWER_CORRECT");
    expect(t.argsOf("playTick")).toEqual([["unlock"]]);
    expect(t.polite).toEqual([
      fillTemplate(copy.live.correct, { solved: 1, total: TOTAL }),
    ]);
    expect(t.focused).toEqual([{ kind: "challenge-heading", index: 1 }]);
    expect(t.argsOf("setPersonalityAmbient")).toEqual([
      [CHALLENGES[1].personality.ambientLayer],
    ]);
    expect(t.argsOf("setIntensity")).toEqual([[1]]);
  });

  it("the last correct answer focuses the final heading and posts live.complete", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();
    for (let i = 0; i < TOTAL - 1; i++) t.controller.select(i, correctId(i));
    t.reset();

    t.controller.select(TOTAL - 1, correctId(TOTAL - 1));

    expect(t.gameStore.getState().phase).toBe("complete");
    expect(t.focused).toEqual([{ kind: "final-heading" }]);
    expect(t.polite).toHaveLength(1);
    expect(t.polite[0]).toContain(
      fillTemplate(copy.live.correct, { solved: TOTAL, total: TOTAL }),
    );
    expect(t.polite[0]).toContain(copy.live.complete);
  });

  it("an incorrect answer dispatches the variant the injected rng picks", () => {
    // Three usable ids, no previous variant: 0.5 maps to the middle one.
    const t = setup({ preference: "enabled", rng: () => 0.5 });
    t.reachChallenge();

    t.controller.select(0, wrongId(0));

    const state = t.gameStore.getState();
    expect(state.phase).toBe("scaring");
    expect(state.pendingVariantId).toBe("glitch-silhouette");
    expect(t.assertive).toEqual([copy.live.incorrect]);
    expect(t.focused).toEqual([{ kind: "scare-overlay" }]);
    // The scare engine requests the stinger; the controller never stops
    // the ambience at a scare.
    expect(t.methods()).not.toContain("playStinger");
    expect(t.methods()).not.toContain("stopAll");
  });

  it("an incorrect answer with no usable variant falls back to the-dark", () => {
    const t = setup({ usable: [] });
    t.reachChallenge();

    t.controller.select(0, wrongId(0));

    expect(t.gameStore.getState().pendingVariantId).toBe("the-dark");
  });

  it("announces a scare once and focuses retry, then the first option", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();
    t.controller.select(0, wrongId(0));
    // A second wrong answer while scaring is a no-op in the reducer.
    t.controller.select(0, wrongId(0));
    expect(t.assertive).toEqual([copy.live.incorrect]);
    t.reset();

    t.controller.retryShown();
    expect(t.focused).toEqual([{ kind: "retry" }]);

    t.controller.retry();
    expect(t.gameStore.getState().phase).toBe("challenge");
    expect(t.focused).toEqual([
      { kind: "retry" },
      { kind: "answer", index: 0, option: 0 },
    ]);
    expect(t.methods()).not.toContain("stopAll");
    // The stinger is cut at retry, not the ambience (Req 6.7).
    expect(t.methods()).toContain("stopScareSounds");
    // Same Challenge, same intensity: the ambient bed is left alone.
    expect(t.methods()).not.toContain("setPersonalityAmbient");
  });

  it("EXIT stops all audio, posts live.exited, and focuses the return control", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();

    t.controller.exit();

    expect(t.methods()).toContain("stopAll");
    expect(t.assertive).toEqual([copy.live.exited]);
    expect(t.focused).toEqual([{ kind: "exit-return" }]);
  });

  it("returning to the entrance focuses START and keeps the preference", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();
    t.controller.exit();
    t.reset();

    t.controller.returnToEntrance();

    expect(t.gameStore.getState().phase).toBe("entrance");
    expect(t.preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(t.focused).toEqual([{ kind: "start" }]);
  });

  it("REPLAY resets intensity to 0 and focuses the first Challenge heading", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();
    for (let i = 0; i < TOTAL; i++) t.controller.select(i, correctId(i));
    t.reset();

    t.controller.replay();

    expect(t.gameStore.getState().phase).toBe("challenge");
    expect(t.argsOf("setIntensity")).toEqual([[0]]);
    expect(t.focused).toEqual([{ kind: "challenge-heading", index: 0 }]);
  });

  it("hidden then visible suspends and then resumes the current phase", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();

    t.controller.onVisibilityChange(true);
    t.controller.onVisibilityChange(true);
    t.controller.onVisibilityChange(false);

    expect(t.methods()).toEqual(["suspend", "resume"]);
    expect(t.argsOf("resume")).toEqual([["challenge", 0, "drone-low"]]);
  });

  it("announces sound unavailability once", () => {
    const t = setup();

    t.controller.soundUnavailable();
    t.controller.soundUnavailable();

    expect(t.polite).toEqual([copy.live.soundUnavailable]);
  });

  it("dispose detaches from the store and connect re-attaches it", () => {
    const t = setup({ preference: "enabled" });
    t.reachChallenge();

    t.controller.dispose();
    t.controller.select(0, correctId(0));
    expect(t.methods()).toEqual([]);
    expect(t.polite).toEqual([]);

    // React StrictMode runs effect cleanup and setup again on mount.
    t.controller.connect();
    t.controller.select(1, correctId(1));
    expect(t.argsOf("playTick")).toEqual([["unlock"]]);
  });

  it("passes engine cue requests to the audio manager only while sound is on", () => {
    const on = setup({ preference: "enabled" });
    on.controller.requestScareCue("rush-zoom");
    on.controller.playFinalSwell();
    expect(on.argsOf("playStinger")).toEqual([["rush-zoom"]]);
    expect(on.methods()).toContain("playFinalSwell");

    const off = setup({ preference: "disabled" });
    off.controller.requestScareCue("rush-zoom");
    off.controller.playFinalSwell();
    expect(off.methods()).toEqual([]);
  });

  it("tracks the reduced-motion preference", () => {
    const t = setup();
    expect(t.controller.isReducedMotion()).toBe(false);

    t.controller.setReducedMotion(true);

    expect(t.controller.isReducedMotion()).toBe(true);
  });
});

describe("createDomFocus", () => {
  it("focuses the registered element without scrolling", () => {
    const focus = createDomFocus();
    const heading = document.createElement("h2");
    heading.tabIndex = -1;
    document.body.append(heading);
    const spy = vi.spyOn(heading, "focus");

    const unregister = focus.register(
      { kind: "challenge-heading", index: 2 },
      heading,
    );
    focus.focusTarget({ kind: "challenge-heading", index: 2 });

    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(heading);

    unregister();
    heading.blur();
    focus.focusTarget({ kind: "challenge-heading", index: 2 });
    expect(spy).toHaveBeenCalledTimes(1);
    heading.remove();
  });
});

describe("createLiveAnnouncer", () => {
  it("bumps the nonce so a repeated message is announced again", () => {
    const live = createLiveAnnouncer();
    const listener = vi.fn();
    live.subscribe(listener);

    live.polite("a");
    const first = live.getSnapshot();
    live.polite("a");
    live.assertive("b");

    expect(first).toEqual({
      politeMessage: "a",
      politeNonce: 1,
      assertiveMessage: "",
      assertiveNonce: 0,
    });
    expect(live.getSnapshot()).toEqual({
      politeMessage: "a",
      politeNonce: 2,
      assertiveMessage: "b",
      assertiveNonce: 1,
    });
    expect(live.getSnapshot()).toBe(live.getSnapshot());
    expect(live.getServerSnapshot().politeMessage).toBe("");
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe("createLazyAudio", () => {
  it("creates the manager on first use and a fresh one after dispose", () => {
    const log: string[] = [];
    const create = vi.fn(() => createFakeAudio(log).audio);
    const audio = createLazyAudio(create);
    expect(create).not.toHaveBeenCalled();

    audio.startAmbience();
    audio.setIntensity(1);
    audio.dispose();
    audio.dispose();
    audio.startAmbience();

    expect(create).toHaveBeenCalledTimes(2);
    expect(log).toEqual([
      "audio:startAmbience",
      "audio:setIntensity",
      "audio:dispose",
      "audio:startAmbience",
    ]);
  });
});
