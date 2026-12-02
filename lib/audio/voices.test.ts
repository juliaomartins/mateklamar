import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { MAX_INTENSITY_LEVEL } from "@/lib/design/tokens";

import { createImpulse, createSeededNoise, IMPULSE } from "./impulse";
import { SUSPENSE_LAYER_IDS, suspensePlan } from "./suspensePlan";
import {
  createFakeAudio,
  FakeNode,
  type FakeAudioEvent,
} from "./testing/fakeAudioContext";
import type { AmbientLayerId, VoiceHandle } from "./types";
import {
  ambientVoice,
  droneVoice,
  finalSwellVoice,
  STINGER_VARIANT_IDS,
  stingerVoice,
  suspenseVoice,
  tickVoice,
  whisperVoice,
  windVoice,
  type VoiceSpec,
} from "./voices";

const NOW = 12.5;

const AMBIENT_IDS: readonly AmbientLayerId[] = [
  "drone-low",
  "whisper-bed",
  "heartbeat-pulse",
  "alarm-drone",
  "choir-void",
];

const VARIANT_IDS = [
  "revenant-face",
  "glitch-silhouette",
  "rush-zoom",
  "blackout-reveal",
  "entity-whisper",
  "the-dark",
] as const;

const LOOPS: readonly VoiceSpec[] = [
  droneVoice,
  windVoice,
  whisperVoice,
  ...AMBIENT_IDS.map(ambientVoice),
  ...SUSPENSE_LAYER_IDS.map((id) => suspenseVoice(id, 0.1)),
];

const ONE_SHOTS: readonly VoiceSpec[] = [
  ...VARIANT_IDS.map(stingerVoice),
  tickVoice("select"),
  tickVoice("unlock"),
  finalSwellVoice,
];

const ALL: readonly VoiceSpec[] = [...LOOPS, ...ONE_SHOTS];

function freshContext() {
  const fake = createFakeAudio();
  const context = fake.createContext();
  const [recorded] = fake.contexts;
  if (!recorded) throw new Error("the fake created no context");
  recorded.currentTime = NOW;
  const output = context.createGain();
  return { fake, context, recorded, output };
}

/** Starts one voice on a fresh fake context and returns what it did. */
function run<H extends VoiceHandle>(spec: VoiceSpec<H>) {
  const { fake, context, recorded, output } = freshContext();
  const from = fake.events.length;
  const handle = spec.voice(context, output);
  const events = fake.events.slice(from);
  const starts = events.filter(
    (e): e is Extract<FakeAudioEvent, { type: "start" }> => e.type === "start",
  );
  const started = starts.map((e) => e.node);
  return { fake, recorded, output, handle, events, starts, started };
}

function lastStopTime(events: FakeAudioEvent[], node: string): number | null {
  let when: number | null = null;
  for (const e of events)
    if (e.type === "stop" && e.node === node) when = e.when;
  return when;
}

const outputId = (output: unknown) =>
  output instanceof FakeNode ? output.id : "";

describe("stingerVoice", () => {
  it.each(VARIANT_IDS)(
    "maps %s to a one-shot stinger in the scare layer",
    (id) => {
      const spec = stingerVoice(id);
      expect(spec.kind).toBe("one-shot");
      expect(spec.layer).toBe("scare");
      expect(spec.id).toBe(`stinger:${id}`);
    },
  );

  it("covers exactly the six Scare_Variant ids, each with its own stinger", () => {
    expect([...STINGER_VARIANT_IDS].sort()).toEqual([...VARIANT_IDS].sort());
    const voices = new Set(VARIANT_IDS.map((id) => stingerVoice(id).voice));
    expect(voices.size).toBe(VARIANT_IDS.length);
  });

  it("falls back to the-dark stinger for an unknown variant id", () => {
    expect(stingerVoice("not-a-variant")).toBe(stingerVoice("the-dark"));
  });

  it.each(VARIANT_IDS)(
    "starts %s at currentTime and opens its envelope within 50 ms (Req 12.6)",
    (id) => {
      const { starts, events } = run(stingerVoice(id));
      expect(starts.length).toBeGreaterThan(0);
      for (const start of starts) expect(start.when).toBe(NOW);

      const rampTimes = events.flatMap((e) =>
        e.type === "param" &&
        e.param === "gain" &&
        e.method !== "setValueAtTime" &&
        e.method !== "cancelScheduledValues"
          ? [e.time]
          : [],
      );
      expect(Math.min(...rampTimes)).toBeLessThanOrEqual(NOW + 0.05);
    },
  );
});

describe("voice kinds and layers", () => {
  it("marks the drone, wind, whispers, ambient beds, and suspense layers as loops", () => {
    for (const spec of LOOPS) expect(spec.kind, spec.id).toBe("loop");
    expect(droneVoice.layer).toBe("ambience");
    expect(windVoice.layer).toBe("wind");
    expect(whisperVoice.layer).toBe("whispers");
    for (const id of AMBIENT_IDS)
      expect(ambientVoice(id).layer).toBe("ambience");
    for (const id of SUSPENSE_LAYER_IDS) {
      expect(suspenseVoice(id, 0.1).layer).toBe("suspense");
    }
  });

  it("marks stingers, ticks, and the final swell as one-shots", () => {
    for (const spec of ONE_SHOTS) expect(spec.kind, spec.id).toBe("one-shot");
    expect(tickVoice("select").layer).toBe("interaction");
    expect(tickVoice("unlock").layer).toBe("interaction");
    expect(finalSwellVoice.layer).toBe("final");
  });

  it("gives every personality ambient bed its own voice", () => {
    const voices = new Set(AMBIENT_IDS.map((id) => ambientVoice(id).voice));
    expect(voices.size).toBe(AMBIENT_IDS.length);
  });

  it("gives every voice a unique id", () => {
    const ids = ALL.map((spec) => spec.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe.each(ALL.map((spec) => [spec.id, spec] as const))("%s", (_, spec) => {
  it("connects into its output and starts at least one source", () => {
    const { fake, output, started } = run(spec);
    expect(started.length).toBeGreaterThan(0);
    const into = fake.events.filter(
      (e) => e.type === "connect" && e.to === outputId(output),
    );
    expect(into.length).toBeGreaterThan(0);
  });

  it("creates and connects every node before starting any source", () => {
    const { events } = run(spec);
    const firstStart = events.findIndex((e) => e.type === "start");
    const lastBuild = events.findLastIndex(
      (e) => e.type === "create" || e.type === "connect",
    );
    expect(firstStart).toBeGreaterThan(lastBuild);
  });

  it("opens every gain envelope from near silence and never ramps exponentially to 0", () => {
    const { events } = run(spec);
    const gainNodes = new Set(
      events.flatMap((e) =>
        e.type === "create" && e.kind === "gain" ? [e.node] : [],
      ),
    );
    const params = events.filter(
      (e): e is Extract<FakeAudioEvent, { type: "param" }> =>
        e.type === "param",
    );
    for (const node of gainNodes) {
      const first = params.find((e) => e.node === node && e.param === "gain");
      if (!first) continue;
      expect(first.method, node).toBe("setValueAtTime");
      expect(first.value, node).toBeLessThanOrEqual(0.001);
    }
    for (const e of params) {
      if (e.method === "exponentialRampToValueAtTime") {
        expect(e.value).toBeGreaterThan(0);
      }
    }
  });

  it("stop() stops every source it started within 100 ms (Req 7.11)", () => {
    const { fake, handle, started } = run(spec);

    handle.stop();

    const live = new Set(fake.playing());
    for (const node of started) {
      expect(live.has(node), node).toBe(false);
      expect(lastStopTime(fake.events, node), node).toBeLessThanOrEqual(
        NOW + 0.1,
      );
    }
  });

  it("tolerates stop() being called twice", () => {
    const { handle } = run(spec);
    handle.stop();
    expect(() => handle.stop()).not.toThrow();
  });
});

describe("loop voices", () => {
  it.each(LOOPS.map((spec) => [spec.id, spec] as const))(
    "%s keeps every source playing until stop()",
    (_, spec) => {
      const { fake, started } = run(spec);
      expect(fake.playing().sort()).toEqual([...started].sort());
    },
  );
});

describe("one-shot voices", () => {
  it.each(ONE_SHOTS.map((spec) => [spec.id, spec] as const))(
    "%s schedules its own stop after currentTime",
    (_, spec) => {
      const { events, started } = run(spec);
      for (const node of started) {
        const when = lastStopTime(events, node);
        expect(when, node).not.toBeNull();
        expect(when ?? 0).toBeGreaterThan(NOW);
        expect(when ?? 0).toBeLessThanOrEqual(NOW + 12);
      }
    },
  );
});

describe("suspenseVoice", () => {
  it("setGain() ramps the layer toward the new gain without a jump", () => {
    const { handle, fake } = run(suspenseVoice("sub-pulse", 0.1));
    const from = fake.events.length;

    handle.setGain(0.2);

    const ramps = fake.events
      .slice(from)
      .filter(
        (e) =>
          e.type === "param" &&
          e.param === "gain" &&
          e.method !== "setValueAtTime" &&
          e.method !== "cancelScheduledValues",
      );
    expect(ramps.length).toBeGreaterThan(0);
    expect(ramps.at(-1)).toMatchObject({ value: 0.2 });
    for (const e of ramps)
      if (e.type === "param") expect(e.time).toBeGreaterThan(NOW);
  });
});

describe("shared noise buffer", () => {
  it("generates one noise buffer per context and reuses it across voices", () => {
    const { fake, context, output } = freshContext();

    windVoice.voice(context, output);
    whisperVoice.voice(context, output);
    ambientVoice("whisper-bed").voice(context, output);
    stingerVoice("glitch-silhouette").voice(context, output);

    expect(fake.events.filter((e) => e.type === "buffer")).toHaveLength(1);
  });
});

describe("createSeededNoise", () => {
  it("is deterministic for a seed and stays within [-1, 1)", () => {
    const a = createSeededNoise(7);
    const b = createSeededNoise(7);
    for (let i = 0; i < 1000; i += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(-1);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("createImpulse", () => {
  it("builds the same stereo impulse of the configured length on every context", () => {
    const first = createImpulse(freshContext().context);
    const second = createImpulse(freshContext().context);

    expect(first.numberOfChannels).toBe(2);
    expect(first.length).toBe(Math.floor(48000 * IMPULSE.seconds));
    expect(Array.from(first.getChannelData(1).slice(0, 64))).toEqual(
      Array.from(second.getChannelData(1).slice(0, 64)),
    );
  });
});

describe("suspensePlan", () => {
  it("is silent at level 0", () => {
    expect(suspensePlan(0)).toEqual({ level: 0, layers: [] });
  });

  it("plays at least one known suspense layer at modest gain at every level above 0", () => {
    for (let level = 1; level <= MAX_INTENSITY_LEVEL; level += 1) {
      const plan = suspensePlan(level);
      expect(plan.level).toBe(level);
      expect(plan.layers.length).toBeGreaterThan(0);
      const ids = plan.layers.map((layer) => layer.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const layer of plan.layers) {
        expect(SUSPENSE_LAYER_IDS).toContain(layer.id);
        expect(layer.gain).toBeGreaterThan(0);
        expect(layer.gain).toBeLessThanOrEqual(0.3);
      }
    }
  });

  it.each([
    [-3, 0],
    [Number.NaN, 0],
    [Number.NEGATIVE_INFINITY, 0],
    [2.7, 2],
    [99, MAX_INTENSITY_LEVEL],
    [Number.POSITIVE_INFINITY, MAX_INTENSITY_LEVEL],
  ])("clamps level %s to %s", (input, expected) => {
    expect(suspensePlan(input)).toEqual(suspensePlan(expected));
    expect(suspensePlan(input).level).toBe(expected);
  });

  it("returns equal plans for equal levels", () => {
    expect(suspensePlan(3)).toEqual(suspensePlan(3));
  });
});

// "Done when voices.ts loads no audio file": every sound is synthesized.
describe("no audio files", () => {
  const FORBIDDEN = [
    /\bfetch\s*\(/,
    /decodeAudioData/,
    /new\s+Audio\s*\(/,
    /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)\b/i,
  ];

  it.each(["voices.ts", "impulse.ts", "suspensePlan.ts"])(
    "%s fetches, decodes, and imports no audio",
    (file) => {
      const path = resolve(process.cwd(), "lib", "audio", file);
      const source = readFileSync(path, "utf8");
      for (const pattern of FORBIDDEN) expect(source).not.toMatch(pattern);
    },
  );
});
