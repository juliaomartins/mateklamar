import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  createPreferenceStore,
  type PreferenceStorage,
  type StoredSoundPreference,
} from "@/lib/preference/store";

import { createHorrorAudioManager } from "./HorrorAudioManager";
import {
  createFakeAudio,
  FakeConvolver,
  FakeNode,
  type FakeAudioOptions,
} from "./testing/fakeAudioContext";
import { AUDIO_LAYERS, type Voice } from "./types";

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
  options: FakeAudioOptions = {},
  initial: StoredSoundPreference | null = "enabled",
  resumeTimeoutMs?: number,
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
    resumeTimeoutMs,
  });
  return { fake, preferenceStore, onUnavailable, manager };
}

/** A voice that starts one oscillator into its layer output. */
const oscillatorVoice: Voice = (context, output) => {
  const oscillator = context.createOscillator();
  oscillator.connect(output);
  oscillator.start(context.currentTime);
  return { stop: () => oscillator.stop(context.currentTime) };
};

const throwingVoice: Voice = () => {
  throw new Error("This voice cannot start.");
};

describe("createHorrorAudioManager before a gesture", () => {
  it("calls the factory zero times and creates zero nodes", () => {
    const { fake } = setup();

    expect(fake.factoryCalls()).toBe(0);
    expect(fake.nodes()).toEqual([]);
    expect(fake.events).toEqual([]);
  });

  it("starts no voice before unlock()", () => {
    const { fake, manager } = setup();
    const voice = vi.fn(oscillatorVoice);

    expect(manager.startVoice("ambience", voice)).toBeNull();

    expect(voice).not.toHaveBeenCalled();
    expect(fake.factoryCalls()).toBe(0);
  });
});

describe("unlock()", () => {
  it("creates and resumes the context synchronously, before the promise settles", () => {
    const { fake, manager } = setup();
    let settled = false;

    const pending = manager.unlock().then(() => {
      settled = true;
    });

    // Still inside the "gesture": nothing has been awaited yet.
    expect(settled).toBe(false);
    expect(fake.factoryCalls()).toBe(1);
    expect(fake.events.filter((e) => e.type === "resume")).toHaveLength(1);
    return pending;
  });

  it("builds layer gains -> master -> limiter -> convolver + dry -> destination", async () => {
    const { fake, manager } = setup();

    await manager.unlock();

    const kinds = fake.nodes().map((node) => node.kind);
    expect(kinds.filter((kind) => kind === "compressor")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "convolver")).toHaveLength(1);
    // One gain per layer, plus master, wet, and dry.
    expect(kinds.filter((kind) => kind === "gain")).toHaveLength(
      AUDIO_LAYERS.length + 3,
    );

    const compressor = fake.nodes().find((n) => n.kind === "compressor");
    const convolver = fake.nodes().find((n) => n.kind === "convolver");
    if (!compressor || !convolver) throw new Error("graph is incomplete");

    const [master, ...others] = fake
      .nodes()
      .filter((n) => fake.connectionsFrom(n.id).includes(compressor.id));
    expect(others).toEqual([]);
    expect(master?.kind).toBe("gain");

    const layerGains = fake
      .nodes()
      .filter((n) => fake.connectionsFrom(n.id).includes(master?.id ?? ""));
    expect(layerGains).toHaveLength(AUDIO_LAYERS.length);

    const fromLimiter = fake.connectionsFrom(compressor.id);
    expect(fromLimiter).toHaveLength(2);
    expect(fromLimiter).toContain(convolver.id);
    const dry = fromLimiter.find((id) => id !== convolver.id) ?? "";
    expect(fake.connectionsFrom(dry)).toEqual(["destination"]);

    const [wet] = fake.connectionsFrom(convolver.id);
    expect(fake.connectionsFrom(wet ?? "")).toEqual(["destination"]);
  });

  it("gives the convolver a decaying impulse generated in code", async () => {
    const { fake, manager } = setup();

    await manager.unlock();

    const convolver = fake.nodes().find((n) => n instanceof FakeConvolver);
    const buffer = convolver instanceof FakeConvolver ? convolver.buffer : null;
    if (!buffer) throw new Error("the convolver has no impulse buffer");

    expect(buffer.numberOfChannels).toBe(2);
    expect(buffer.length).toBeGreaterThan(0);
    const samples = buffer.getChannelData(0);
    const tenth = Math.floor(samples.length / 10);
    const energy = (from: number, to: number) =>
      samples.slice(from, to).reduce((sum, s) => sum + s * s, 0);
    expect(energy(0, tenth)).toBeGreaterThan(0);
    expect(energy(0, tenth)).toBeGreaterThan(
      energy(samples.length - tenth, samples.length),
    );
  });

  it("reuses the context and graph on a second call, resuming it again", async () => {
    const { fake, manager } = setup();

    await manager.unlock();
    const nodesAfterFirst = fake.nodes().length;
    await manager.unlock();

    expect(fake.factoryCalls()).toBe(1);
    expect(fake.contexts).toHaveLength(1);
    expect(fake.nodes()).toHaveLength(nodesAfterFirst);
    expect(fake.events.filter((e) => e.type === "resume")).toHaveLength(2);
  });

  it("leaves the preference alone and reports nothing on success", async () => {
    const { manager, preferenceStore, onUnavailable } = setup();

    await manager.unlock();

    expect(preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(onUnavailable).not.toHaveBeenCalled();
  });
});

describe("unlock() failure", () => {
  it("handles a throwing factory: sets 'disabled' and reports once across repeated calls", async () => {
    const { fake, manager, preferenceStore, onUnavailable } = setup({
      throwOnCreate: true,
    });

    await expect(manager.unlock()).resolves.toBeUndefined();
    preferenceStore.set("enabled");
    await manager.unlock();
    await manager.unlock();

    expect(preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    // Web Audio does not appear mid-page-load, so the factory is not retried.
    expect(fake.factoryCalls()).toBe(1);
    expect(fake.nodes()).toEqual([]);
  });

  it.each(["stay-suspended", "reject"] as const)(
    "handles resume() that %s: sets 'disabled' and reports once across repeated calls",
    async (resume) => {
      const { fake, manager, preferenceStore, onUnavailable } = setup({
        resume,
      });

      await expect(manager.unlock()).resolves.toBeUndefined();
      preferenceStore.set("enabled");
      await manager.unlock();
      await manager.unlock();

      expect(preferenceStore.getClientSnapshot()).toBe("disabled");
      expect(onUnavailable).toHaveBeenCalledTimes(1);
      expect(fake.factoryCalls()).toBe(1);
    },
  );

  it("bounds a resume() that never settles with a timeout", async () => {
    const { manager, preferenceStore, onUnavailable } = setup(
      { resume: "never-settle" },
      "enabled",
      20,
    );

    await manager.unlock();

    expect(preferenceStore.getClientSnapshot()).toBe("disabled");
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("starts no voice once the context failed to run", async () => {
    const { manager } = setup({ resume: "stay-suspended" });
    const voice = vi.fn(oscillatorVoice);

    await manager.unlock();

    expect(manager.startVoice("ambience", voice)).toBeNull();
    expect(voice).not.toHaveBeenCalled();
  });
});

describe("startVoice()", () => {
  it("skips one throwing voice and keeps the others playing", async () => {
    const { fake, manager, preferenceStore, onUnavailable } = setup();
    await manager.unlock();

    const first = manager.startVoice("ambience", oscillatorVoice);
    const broken = manager.startVoice("wind", throwingVoice);
    const third = manager.startVoice("whispers", oscillatorVoice);

    expect(first).not.toBeNull();
    expect(broken).toBeNull();
    expect(third).not.toBeNull();
    expect(fake.playing()).toHaveLength(2);
    expect(preferenceStore.getClientSnapshot()).toBe("enabled");
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it("connects each voice to its own layer gain", async () => {
    const { fake, manager } = setup();
    await manager.unlock();
    const outputs: string[] = [];

    for (const layer of AUDIO_LAYERS) {
      manager.startVoice(layer, (context, output) => {
        if (output instanceof FakeNode) outputs.push(output.id);
        return oscillatorVoice(context, output);
      });
    }

    expect(new Set(outputs).size).toBe(AUDIO_LAYERS.length);
    const targets = new Set(outputs.flatMap((id) => fake.connectionsFrom(id)));
    expect(targets.size).toBe(1);
  });

  it.each(["disabled", null] as const)(
    "starts no voice while the preference is %s",
    async (initial) => {
      const { manager } = setup({}, initial);
      const voice = vi.fn(oscillatorVoice);
      await manager.unlock();

      expect(manager.startVoice("ambience", voice)).toBeNull();
      expect(voice).not.toHaveBeenCalled();
    },
  );
});

// Req 12.1: only lib/audio may reference the AudioContext constructor. Test
// files are excluded because they legitimately name the identifier in
// assertions and samples (lib/game/imports.test.ts does), and tests never
// ship to the Visitor.
const ROOT = process.cwd();
const SCAN_DIRS = ["app", "components", "lib"];
const AUDIO_DIR = resolve(ROOT, "lib", "audio");
const SOURCE = /\.(ts|tsx|mts|mjs|js|jsx)$/;
const TEST = /\.test\.(ts|tsx)$/;
const AUDIO_CONTEXT = /\b(AudioContext|webkitAudioContext)\b/;

function listSources(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listSources(full);
    return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [full] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function referencesAudioContext(source: string): boolean {
  return AUDIO_CONTEXT.test(stripComments(source));
}

describe("AudioContext boundary", () => {
  it("detects the identifiers and ignores look-alikes and comments", () => {
    expect(referencesAudioContext("const c = new AudioContext();")).toBe(true);
    expect(referencesAudioContext("window.webkitAudioContext")).toBe(true);
    expect(referencesAudioContext("let s: AudioContextState;")).toBe(false);
    expect(referencesAudioContext("// new AudioContext()")).toBe(false);
  });

  it("finds no AudioContext reference outside lib/audio", () => {
    const files = SCAN_DIRS.flatMap((dir) => listSources(resolve(ROOT, dir)));
    expect(files.length).toBeGreaterThan(0);
    expect(statSync(AUDIO_DIR).isDirectory()).toBe(true);

    const offenders = files
      .filter((file) => !file.startsWith(AUDIO_DIR))
      .filter((file) => referencesAudioContext(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file).replace(/\\/g, "/"));

    expect(offenders).toEqual([]);
  });
});
