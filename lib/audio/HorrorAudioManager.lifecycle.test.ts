import { describe, expect, it, vi } from "vitest";

import {
  createPreferenceStore,
  type PreferenceStorage,
  type StoredSoundPreference,
} from "@/lib/preference/store";

import {
  createHorrorAudioManager,
  loopsForPhase,
  MUTE_RAMP_SECONDS,
} from "./HorrorAudioManager";
import { suspensePlan } from "./suspensePlan";
import {
  createFakeAudio,
  type FakeAudio,
  type FakeAudioOptions,
} from "./testing/fakeAudioContext";
import { AUDIO_LAYERS, type AudioLayer } from "./types";

function createMemoryStorage(): PreferenceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function setup(
  initial: StoredSoundPreference | null = "enabled",
  options: FakeAudioOptions = {},
) {
  const fake = createFakeAudio(options);
  const storage = createMemoryStorage();
  const preferenceStore = createPreferenceStore(() => storage);
  if (initial) preferenceStore.set(initial);
  const onUnavailable = vi.fn();
  const manager = createHorrorAudioManager({
    createContext: fake.createContext,
    preferenceStore,
    onUnavailable,
  });
  return { fake, storage, preferenceStore, onUnavailable, manager };
}

async function unlocked(initial: StoredSoundPreference | null = "enabled") {
  const env = setup(initial);
  await env.manager.unlock();
  return env;
}

// ---------------------------------------------------------------------------
// Graph inspection over the fake's event log.

/** The master gain is the only node that connects to the limiter. */
function masterId(fake: FakeAudio): string {
  const limiter = fake.nodes().find((n) => n.kind === "compressor");
  const master = fake
    .nodes()
    .find((n) => fake.connectionsFrom(n.id).includes(limiter?.id ?? ""));
  if (!master) throw new Error("no master gain");
  return master.id;
}

/** Layer gains connect to the master and are created in AUDIO_LAYERS order. */
function layerGainId(fake: FakeAudio, layer: AudioLayer): string {
  const master = masterId(fake);
  const layers = fake
    .nodes()
    .filter((n) => fake.connectionsFrom(n.id).includes(master));
  const id = layers[AUDIO_LAYERS.indexOf(layer)]?.id;
  if (!id) throw new Error(`no gain for layer ${layer}`);
  return id;
}

/** Voice envelopes connected into `layer`, in start order, since event `since`. */
function voicesOn(fake: FakeAudio, layer: AudioLayer, since = 0): string[] {
  const target = layerGainId(fake, layer);
  return fake.events
    .slice(since)
    .flatMap((e) => (e.type === "connect" && e.to === target ? [e.from] : []));
}

/** Every scheduled source upstream of `node`, including LFOs on its params. */
function sourcesUpstream(fake: FakeAudio, node: string): string[] {
  const into = new Map<string, string[]>();
  for (const e of fake.events) {
    if (e.type !== "connect") continue;
    const to = e.to.split(".")[0] ?? e.to;
    into.set(to, [...(into.get(to) ?? []), e.from]);
  }
  const kinds = new Map(fake.nodes().map((n) => [n.id, n.kind]));
  const seen = new Set<string>();
  const stack = [node];
  while (stack.length > 0) {
    const current = stack.pop() ?? "";
    for (const from of into.get(current) ?? []) {
      if (seen.has(from)) continue;
      seen.add(from);
      stack.push(from);
    }
  }
  return [...seen].filter((id) => {
    const kind = kinds.get(id);
    return kind === "oscillator" || kind === "bufferSource";
  });
}

/** Voices on `layer` with at least one source started and never stopped. */
function liveOn(fake: FakeAudio, layer: AudioLayer): string[] {
  const playing = new Set(fake.playing());
  return voicesOn(fake, layer).filter((envelope) =>
    sourcesUpstream(fake, envelope).some((id) => playing.has(id)),
  );
}

function liveCounts(fake: FakeAudio) {
  return {
    ambience: liveOn(fake, "ambience").length,
    wind: liveOn(fake, "wind").length,
    whispers: liveOn(fake, "whispers").length,
    suspense: liveOn(fake, "suspense").length,
  };
}

const ONE_SHOT_LAYERS: readonly AudioLayer[] = [
  "scare",
  "interaction",
  "final",
];

function oneShotsSince(fake: FakeAudio, since: number): number {
  return ONE_SHOT_LAYERS.reduce(
    (sum, layer) => sum + voicesOn(fake, layer, since).length,
    0,
  );
}

function playOneShots(manager: ReturnType<typeof setup>["manager"]) {
  manager.playStinger("rush-zoom");
  manager.playTick("select");
  manager.playFinalSwell();
}

function countEvents(fake: FakeAudio, type: "suspend" | "resume" | "close") {
  return fake.events.filter((e) => e.type === type).length;
}

// ---------------------------------------------------------------------------

describe("loopsForPhase", () => {
  it.each(["entrance", "exited"] as const)("plays no loops in %s", (phase) => {
    expect(loopsForPhase(phase, 3, "drone-low")).toEqual({
      bed: false,
      personality: null,
      suspense: [],
    });
  });

  it.each(["descent", "complete"] as const)(
    "plays only the ambience bed in %s",
    (phase) => {
      expect(loopsForPhase(phase, 3, "drone-low")).toEqual({
        bed: true,
        personality: null,
        suspense: [],
      });
    },
  );

  it.each(["challenge", "scaring"] as const)(
    "adds the personality bed and the suspense plan in %s",
    (phase) => {
      expect(loopsForPhase(phase, 2, "whisper-bed")).toEqual({
        bed: true,
        personality: "whisper-bed",
        suspense: suspensePlan(2).layers,
      });
    },
  );

  it("plays no personality bed when there is no current Challenge", () => {
    expect(loopsForPhase("challenge", 0, null).personality).toBeNull();
  });
});

describe("play calls while sound is not enabled", () => {
  it.each(["disabled", null] as const)(
    "start nothing while the preference is %s",
    async (initial) => {
      const { fake, manager } = await unlocked(initial);

      manager.startAmbience();
      manager.setIntensity(3);
      manager.setPersonalityAmbient("drone-low");
      playOneShots(manager);
      manager.resume("challenge", 3, "drone-low");

      expect(fake.events.filter((e) => e.type === "start")).toEqual([]);
    },
  );

  it("start nothing and create no context before unlock()", () => {
    const { fake, manager } = setup();

    manager.startAmbience();
    manager.setIntensity(3);
    manager.setPersonalityAmbient("drone-low");
    playOneShots(manager);
    manager.suspend();
    manager.resume("challenge", 3, "drone-low");
    manager.stopAll();

    expect(fake.factoryCalls()).toBe(0);
    expect(fake.events).toEqual([]);
  });
});

describe("loop layers", () => {
  it("startAmbience starts the drone, wind, and whispers once", async () => {
    const { fake, manager } = await unlocked();

    manager.startAmbience();
    manager.startAmbience();

    expect(liveCounts(fake)).toEqual({
      ambience: 1,
      wind: 1,
      whispers: 1,
      suspense: 0,
    });
    expect(voicesOn(fake, "ambience")).toHaveLength(1);
  });

  it("setIntensity adds layers, raises shared gains, and drops extras on reset", async () => {
    const { fake, manager } = await unlocked();

    manager.setIntensity(2);
    expect(liveOn(fake, "suspense")).toHaveLength(2);

    manager.setIntensity(3);
    expect(liveOn(fake, "suspense")).toHaveLength(3);
    expect(voicesOn(fake, "suspense")).toHaveLength(3);

    manager.setIntensity(4);
    const before = fake.events.length;
    manager.setIntensity(5);
    // Level 5 raises the sub pulse in place instead of starting a voice.
    expect(voicesOn(fake, "suspense")).toHaveLength(4);
    expect(
      fake.events
        .slice(before)
        .some(
          (e) =>
            e.type === "param" &&
            e.method === "linearRampToValueAtTime" &&
            e.value === 0.16,
        ),
    ).toBe(true);

    manager.setIntensity(0);
    expect(liveOn(fake, "suspense")).toEqual([]);
  });

  it("setPersonalityAmbient swaps only when the id changes", async () => {
    const { fake, manager } = await unlocked();

    manager.setPersonalityAmbient("drone-low");
    manager.setPersonalityAmbient("drone-low");
    expect(voicesOn(fake, "ambience")).toHaveLength(1);

    manager.setPersonalityAmbient("heartbeat-pulse");
    expect(voicesOn(fake, "ambience")).toHaveLength(2);
    expect(liveOn(fake, "ambience")).toHaveLength(1);
  });
});

describe("mute()", () => {
  it("ramps the master to 0 within 100 ms and writes 'disabled'", async () => {
    const { fake, manager, preferenceStore, storage } = await unlocked();
    const context = fake.contexts[0];
    if (!context) throw new Error("no context");
    context.currentTime = 5;
    const master = masterId(fake);
    const before = fake.events.length;

    manager.mute();

    const ramps = fake.events
      .slice(before)
      .filter(
        (e) =>
          e.type === "param" &&
          e.node === master &&
          e.method === "linearRampToValueAtTime",
      );
    expect(ramps).toHaveLength(1);
    expect(ramps[0]).toMatchObject({ value: 0 });
    const end = ramps[0]?.type === "param" ? ramps[0].time : Infinity;
    expect(end).toBeGreaterThan(5);
    expect(end).toBeLessThanOrEqual(5.1);
    expect(MUTE_RAMP_SECONDS).toBeLessThanOrEqual(0.1);
    expect(preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(storage.getItem("mateklamar.sound")).toBe("disabled");
  });

  it("stops every loop and drops one-shots requested while muted", async () => {
    const { fake, manager } = await unlocked();
    manager.startAmbience();
    manager.setIntensity(2);

    manager.mute();
    const before = fake.events.length;
    playOneShots(manager);

    expect(fake.playing()).toEqual([]);
    expect(oneShotsSince(fake, before)).toBe(0);
  });

  it("writes 'disabled' without throwing when no context exists", () => {
    const { fake, manager, preferenceStore } = setup();

    expect(() => manager.mute()).not.toThrow();

    expect(preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(fake.factoryCalls()).toBe(0);
  });
});

describe("unmute()", () => {
  it("restarts ambience, wind, whispers, personality, and level-2 suspense in challenge", async () => {
    const { fake, manager, preferenceStore } = await unlocked();
    manager.mute();
    const master = masterId(fake);
    const before = fake.events.length;

    manager.unmute("challenge", 2, "drone-low");

    expect(preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(liveCounts(fake)).toEqual({
      // The drone bed plus the Challenge's personality bed.
      ambience: 2,
      wind: 1,
      whispers: 1,
      suspense: 2,
    });
    const masterRamps = fake.events
      .slice(before)
      .filter(
        (e) =>
          e.type === "param" &&
          e.node === master &&
          e.method === "linearRampToValueAtTime",
      );
    expect(masterRamps.at(-1)).toMatchObject({ value: 0.9 });
  });

  it("restarts no loop in entrance", async () => {
    const { fake, manager, preferenceStore } = await unlocked("disabled");

    manager.unmute("entrance", 0, null);

    expect(preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(fake.events.filter((e) => e.type === "start")).toEqual([]);
  });

  it("creates and resumes the context inside the call when none exists", () => {
    const { fake, manager } = setup("disabled");

    manager.unmute("descent", 0, null);

    expect(fake.factoryCalls()).toBe(1);
    expect(countEvents(fake, "resume")).toBe(1);
    expect(liveCounts(fake)).toEqual({
      ambience: 1,
      wind: 1,
      whispers: 1,
      suspense: 0,
    });
  });

  it("never duplicates a live loop", async () => {
    const { fake, manager } = await unlocked();
    manager.unmute("challenge", 2, "drone-low");
    const before = fake.events.length;

    manager.unmute("challenge", 2, "drone-low");

    expect(fake.events.slice(before).filter((e) => e.type === "start")).toEqual(
      [],
    );
  });

  it("falls back to 'disabled' and reports once when the context cannot be created", async () => {
    const { manager, preferenceStore, onUnavailable } = setup("disabled", {
      throwOnCreate: true,
    });

    expect(() => manager.unmute("challenge", 1, "drone-low")).not.toThrow();
    manager.unmute("challenge", 1, "drone-low");
    await Promise.resolve();

    expect(preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });
});

describe("one-shots", () => {
  it("are not replayed after mute and unmute", async () => {
    const { fake, manager } = await unlocked();
    playOneShots(manager);
    expect(oneShotsSince(fake, 0)).toBe(3);

    manager.mute();
    const before = fake.events.length;
    manager.unmute("challenge", 2, "drone-low");

    expect(oneShotsSince(fake, before)).toBe(0);
  });

  it("stopScareSounds() cuts only the stingers", async () => {
    const { fake, manager } = await unlocked();
    manager.startAmbience();
    playOneShots(manager);
    const stopsSince = (since: number, layer: AudioLayer) => {
      const sources = new Set(
        voicesOn(fake, layer).flatMap((v) => sourcesUpstream(fake, v)),
      );
      return fake.events
        .slice(since)
        .filter((e) => e.type === "stop" && sources.has(e.node)).length;
    };
    const before = fake.events.length;

    manager.stopScareSounds();
    manager.stopScareSounds();

    expect(stopsSince(before, "scare")).toBeGreaterThan(0);
    expect(stopsSince(before, "interaction")).toBe(0);
    expect(stopsSince(before, "final")).toBe(0);
    expect(liveCounts(fake)).toMatchObject({ ambience: 1, wind: 1 });
  });

  it("are dropped while hidden and not replayed on resume", async () => {
    const { fake, manager } = await unlocked();
    playOneShots(manager);

    manager.suspend();
    const before = fake.events.length;
    playOneShots(manager);
    manager.resume("challenge", 2, "drone-low");

    expect(oneShotsSince(fake, before)).toBe(0);

    playOneShots(manager);
    expect(oneShotsSince(fake, before)).toBe(3);
  });
});

describe("suspend() and resume()", () => {
  it("suspends the context synchronously", async () => {
    const { fake, manager } = await unlocked();

    manager.suspend();

    expect(countEvents(fake, "suspend")).toBe(1);
  });

  it("keeps live loops across a suspend and starts only the missing ones", async () => {
    const { fake, manager } = await unlocked();
    manager.startAmbience();
    manager.suspend();
    const resumesBefore = countEvents(fake, "resume");
    const before = fake.events.length;

    manager.resume("challenge", 1, "alarm-drone");

    expect(countEvents(fake, "resume")).toBe(resumesBefore + 1);
    // Only the personality bed and one suspense layer are new.
    expect(voicesOn(fake, "ambience", before)).toHaveLength(1);
    expect(voicesOn(fake, "wind", before)).toEqual([]);
    expect(voicesOn(fake, "whispers", before)).toEqual([]);
    expect(voicesOn(fake, "suspense", before)).toHaveLength(1);
    expect(liveCounts(fake)).toEqual({
      ambience: 2,
      wind: 1,
      whispers: 1,
      suspense: 1,
    });
  });

  it("stops loops the phase no longer calls for", async () => {
    const { fake, manager } = await unlocked();
    manager.unmute("challenge", 2, "drone-low");
    manager.suspend();

    manager.resume("entrance", 0, null);

    expect(fake.playing()).toEqual([]);
  });
});

describe("stopAll()", () => {
  it("stops every live node and clears the bookkeeping", async () => {
    const { fake, manager } = await unlocked();
    manager.unmute("challenge", 3, "choir-void");
    playOneShots(manager);
    const oneShotSources = ONE_SHOT_LAYERS.flatMap((layer) =>
      voicesOn(fake, layer).flatMap((envelope) =>
        sourcesUpstream(fake, envelope),
      ),
    );
    expect(fake.playing().length).toBeGreaterThan(0);

    manager.stopAll();

    expect(fake.playing()).toEqual([]);
    // Each one-shot source was cut: its own scheduled stop plus stopAll's.
    for (const id of oneShotSources) {
      const stops = fake.events.filter(
        (e) => e.type === "stop" && e.node === id,
      );
      expect(stops.length).toBeGreaterThanOrEqual(2);
    }

    manager.startAmbience();
    expect(liveCounts(fake).ambience).toBe(1);
  });
});

describe("dispose()", () => {
  it("stops everything, closes the context once, and plays nothing after", async () => {
    const { fake, manager } = await unlocked();
    manager.startAmbience();

    manager.dispose();
    manager.dispose();
    const before = fake.events.length;
    manager.startAmbience();
    playOneShots(manager);
    await manager.unlock();

    expect(fake.playing()).toEqual([]);
    expect(countEvents(fake, "close")).toBe(1);
    expect(fake.events.slice(before)).toEqual([]);
    expect(fake.factoryCalls()).toBe(1);
  });
});
