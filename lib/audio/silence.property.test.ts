import fc, { type Arbitrary } from "fast-check";

import { describe, it } from "vitest";

import { createHorrorAudioManager } from "@/lib/audio/HorrorAudioManager";
import {
  createFakeAudio,
  type FakeAudio,
} from "@/lib/audio/testing/fakeAudioContext";
import type { AmbientLayerId } from "@/lib/audio/types";
import {
  droneVoice,
  finalSwellVoice,
  STINGER_VARIANT_IDS,
  stingerVoice,
  tickVoice,
  windVoice,
  type VoiceSpec,
} from "@/lib/audio/voices";
import { MAX_INTENSITY_LEVEL } from "@/lib/design/tokens";
import { PHASES } from "@/lib/game/testing/arbitraries";
import type { Phase } from "@/lib/game/types";
import {
  createPreferenceStore,
  type PreferenceStorage,
  type SoundPreference,
} from "@/lib/preference/store";

// ---------------------------------------------------------------------------
// Calls on the manager, as plain data so a shrunk counterexample is readable.

interface LoopArgs {
  readonly phase: Phase;
  readonly intensity: number;
  readonly personality: AmbientLayerId | null;
}

/** Every call that is not a User_Gesture. */
type QuietCall =
  | { readonly call: "playStinger"; readonly variantId: string }
  | { readonly call: "playTick"; readonly kind: "select" | "unlock" }
  | { readonly call: "playFinalSwell" }
  | { readonly call: "startVoice"; readonly voiceId: string }
  | { readonly call: "setIntensity"; readonly level: number }
  | { readonly call: "setPersonalityAmbient"; readonly id: AmbientLayerId }
  | { readonly call: "startAmbience" }
  | { readonly call: "mute" }
  | { readonly call: "stopAll" }
  | { readonly call: "suspend" }
  | ({ readonly call: "resume" } & LoopArgs);

/** `unlock` and `unmute` both run inside a User_Gesture handler. */
type GestureCall =
  { readonly call: "unlock" } | ({ readonly call: "unmute" } & LoopArgs);

type Call = QuietCall | GestureCall | { readonly call: "dispose" };

const AMBIENT_IDS: readonly AmbientLayerId[] = [
  "drone-low",
  "whisper-bed",
  "heartbeat-pulse",
  "alarm-drone",
  "choir-void",
];

/** Loops and one-shots the generic `startVoice` is driven with. */
const VOICES: ReadonlyMap<string, VoiceSpec> = new Map(
  [
    droneVoice,
    windVoice,
    stingerVoice("rush-zoom"),
    tickVoice("select"),
    finalSwellVoice,
  ].map((spec) => [spec.id, spec]),
);

const preferenceArb: Arbitrary<SoundPreference> = fc.constantFrom(
  "enabled",
  "disabled",
  "unset",
);

const intensityArb = fc.integer({ min: 0, max: MAX_INTENSITY_LEVEL });

const loopArgsArb: Arbitrary<LoopArgs> = fc.record({
  phase: fc.constantFrom(...PHASES),
  intensity: intensityArb,
  personality: fc.constantFrom<AmbientLayerId | null>(...AMBIENT_IDS, null),
});

const quietCallArb: Arbitrary<QuietCall> = fc.oneof(
  fc.record({
    call: fc.constant("playStinger"),
    variantId: fc.constantFrom(...STINGER_VARIANT_IDS),
  }),
  fc.record({
    call: fc.constant("playTick"),
    kind: fc.constantFrom("select", "unlock"),
  }),
  fc.constant({ call: "playFinalSwell" } as const),
  fc.record({
    call: fc.constant("startVoice"),
    voiceId: fc.constantFrom(...VOICES.keys()),
  }),
  fc.record({ call: fc.constant("setIntensity"), level: intensityArb }),
  fc.record({
    call: fc.constant("setPersonalityAmbient"),
    id: fc.constantFrom(...AMBIENT_IDS),
  }),
  fc.constant({ call: "startAmbience" } as const),
  fc.constant({ call: "mute" } as const),
  fc.constant({ call: "stopAll" } as const),
  fc.constant({ call: "suspend" } as const),
  loopArgsArb.map((args) => ({ call: "resume", ...args }) as const),
);

const gestureCallArb: Arbitrary<GestureCall> = fc.oneof(
  fc.constant({ call: "unlock" } as const),
  loopArgsArb.map((args) => ({ call: "unmute", ...args }) as const),
);

const disposeArb = fc.constant({ call: "dispose" } as const);

/** Non-gesture calls and lifecycle calls, including `dispose`. */
const silentSequenceArb: Arbitrary<Call[]> = fc.array(
  fc.oneof({ arbitrary: quietCallArb, weight: 12 }, disposeArb),
  { maxLength: 40 },
);

/**
 * Calls before the first gesture, the first gesture, then a mix in which
 * gestures recur often and `dispose` rarely.
 */
const gestureSequenceArb: Arbitrary<Call[]> = fc
  .tuple(
    fc.array(quietCallArb, { maxLength: 10 }),
    gestureCallArb,
    fc.array(
      fc.oneof(
        { arbitrary: quietCallArb, weight: 10 },
        { arbitrary: gestureCallArb, weight: 4 },
        { arbitrary: disposeArb, weight: 1 },
      ),
      { maxLength: 25 },
    ),
  )
  .map(([before, first, after]) => [...before, first, ...after]);

// ---------------------------------------------------------------------------
// Harness

function createMemoryStorage(): PreferenceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

/**
 * 3000 Hz is the lowest rate Web Audio contexts support. The first gesture
 * builds the graph, which fills the reverb impulse and the noise loop with
 * `sampleRate`-sized buffers; at the fake's default 48 kHz that was about
 * 65 ms per run and most of this test's time. No check here reads a sample,
 * so the rate does not change what the property proves.
 */
const FAKE_SAMPLE_RATE = 3000;

function setup(preference: SoundPreference) {
  const fake = createFakeAudio({
    resume: "running",
    sampleRate: FAKE_SAMPLE_RATE,
  });
  const preferenceStore = createPreferenceStore(createMemoryStorage);
  if (preference !== "unset") preferenceStore.set(preference);
  let unavailable = 0;
  const manager = createHorrorAudioManager({
    createContext: fake.createContext,
    preferenceStore,
    onUnavailable: () => {
      unavailable += 1;
    },
  });
  return { fake, preferenceStore, manager, unavailable: () => unavailable };
}

type Manager = ReturnType<typeof setup>["manager"];

/** Makes one call; returns the `unlock()` promise when the call starts one. */
function perform(manager: Manager, step: Call): Promise<void> | null {
  switch (step.call) {
    case "playStinger":
      manager.playStinger(step.variantId);
      return null;
    case "playTick":
      manager.playTick(step.kind);
      return null;
    case "playFinalSwell":
      manager.playFinalSwell();
      return null;
    case "startVoice": {
      const spec = VOICES.get(step.voiceId);
      if (!spec) throw new Error(`unknown voice ${step.voiceId}`);
      manager.startVoice(spec.layer, spec.voice);
      return null;
    }
    case "setIntensity":
      manager.setIntensity(step.level);
      return null;
    case "setPersonalityAmbient":
      manager.setPersonalityAmbient(step.id);
      return null;
    case "startAmbience":
      manager.startAmbience();
      return null;
    case "mute":
      manager.mute();
      return null;
    case "stopAll":
      manager.stopAll();
      return null;
    case "suspend":
      manager.suspend();
      return null;
    case "resume":
      manager.resume(step.phase, step.intensity, step.personality);
      return null;
    case "dispose":
      manager.dispose();
      return null;
    case "unlock":
      return manager.unlock();
    case "unmute":
      manager.unmute(step.phase, step.intensity, step.personality);
      return null;
  }
}

/**
 * Lets `unmute()`'s internal `unlock()` and its resume check settle. The fake
 * resolves `resume()` at once, so that chain is microtasks only, and they all
 * drain before a `setImmediate` callback. `setTimeout(0)` worked too but cost
 * 10 to 14 ms per call on Windows timers.
 */
function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Reads `fake.events` once, in order, as the steps append to it, so each
 * step costs only its own events. It tracks what `factoryCalls()`,
 * `playing()`, and a count of `start` events would report.
 */
function createEventTracker(fake: FakeAudio) {
  let cursor = 0;
  let factoryCalls = 0;
  let starts = 0;
  const live = new Set<string>();
  return {
    /** Consumes the new events; returns the nodes they started. */
    advance(): string[] {
      const fresh = fake.events.slice(cursor);
      cursor = fake.events.length;
      const started: string[] = [];
      for (const event of fresh) {
        if (event.type === "factory") factoryCalls += 1;
        if (event.type === "start") {
          starts += 1;
          live.add(event.node);
          started.push(event.node);
        }
        if (event.type === "stop") live.delete(event.node);
      }
      return started;
    },
    factoryCalls: () => factoryCalls,
    starts: () => starts,
    playing: (): ReadonlySet<string> => live,
  };
}

/** A broken rule, with everything needed to read the counterexample. */
function violation(rule: string, detail: Readonly<Record<string, unknown>>) {
  return new Error(`${rule}: ${JSON.stringify(detail)}`);
}

/**
 * What the manager must do, tracked alongside it. A gesture creates the
 * context unless the manager is disposed; `unmute` skips `unlock()` while
 * the page is hidden. `mute` sets the preference to `disabled`, `unmute` to
 * `enabled`.
 */
interface Model {
  preference: SoundPreference;
  contextCreated: boolean;
  hidden: boolean;
  disposed: boolean;
}

function advance(model: Model, step: Call): void {
  switch (step.call) {
    case "mute":
      model.preference = "disabled";
      return;
    case "suspend":
      model.hidden = true;
      return;
    case "resume":
      model.hidden = false;
      return;
    case "dispose":
      model.disposed = true;
      return;
    case "unlock":
      if (!model.disposed) model.contextCreated = true;
      return;
    case "unmute":
      model.preference = "enabled";
      if (!model.disposed && !model.hidden) model.contextCreated = true;
      return;
    default:
      return;
  }
}

describe("audio silence properties", () => {
  // Feature: mateklamar-horror-experience, Property 13: For any generated
  // sequence of store events and lifecycle calls that contains no
  // sound-enabling User_Gesture, the injected `AudioContext` factory is
  // called zero times and zero sounds play; and once a gesture sets the
  // preference to `enabled`, the factory is called exactly once for the Run
  // (subsequent gestures reuse the context).
  // **Validates: Requirements 2.12, 12.2, 12.3**
  it("creates no context and starts no sound without a gesture, then creates exactly one context", async () => {
    // No gesture: nothing touches Web Audio, whatever the preference.
    fc.assert(
      fc.property(preferenceArb, silentSequenceArb, (preference, calls) => {
        const { fake, manager } = setup(preference);

        for (const step of calls) perform(manager, step);

        // An empty log also means zero factory calls and zero starts.
        if (fake.events.length !== 0 || fake.nodes().length !== 0) {
          throw violation("Web Audio touched without a gesture", {
            factoryCalls: fake.factoryCalls(),
            nodes: fake.nodes().length,
            events: fake.events.slice(0, 5),
          });
        }
      }),
      { numRuns: 100 },
    );

    // With gestures: one context at most, silent until the first gesture,
    // and silent whenever the preference is not `enabled`.
    await fc.assert(
      fc.asyncProperty(
        preferenceArb,
        gestureSequenceArb,
        async (preference, calls) => {
          const { fake, preferenceStore, manager, unavailable } =
            setup(preference);
          const model: Model = {
            preference,
            contextCreated: false,
            hidden: false,
            disposed: false,
          };

          // A raw startVoice() hands its handle to the caller, so the manager
          // cannot stop those sources; mute() silences them with the master
          // ramp instead. Only the sources the manager owns must be stopped.
          const callerOwned = new Set<string>();
          const tracker = createEventTracker(fake);

          for (const [index, step] of calls.entries()) {
            const unlocking = perform(manager, step);
            advance(model, step);
            if (unlocking) await unlocking;
            if (step.call === "unmute") await settle();
            const started = tracker.advance();
            if (step.call === "startVoice") {
              for (const node of started) callerOwned.add(node);
            }

            const at = { index, step, model };
            const factoryCalls = tracker.factoryCalls();
            if (factoryCalls !== (model.contextCreated ? 1 : 0)) {
              throw violation("wrong number of contexts", {
                ...at,
                factoryCalls,
              });
            }
            if (!model.contextCreated) {
              const nodes = fake.nodes().length;
              if (nodes !== 0 || tracker.starts() !== 0) {
                throw violation("sound before the first gesture", {
                  ...at,
                  nodes,
                  starts: tracker.starts(),
                });
              }
            }
            const stored = preferenceStore.getClientSnapshot();
            if (stored !== model.preference) {
              throw violation("preference drifted", { ...at, stored });
            }
            if (model.preference !== "enabled") {
              if (started.length !== 0) {
                throw violation("sound started while not enabled", {
                  ...at,
                  started,
                });
              }
              const stillPlaying = [...tracker.playing()].filter(
                (node) => !callerOwned.has(node),
              );
              if (stillPlaying.length !== 0) {
                throw violation("manager-owned sound left playing", {
                  ...at,
                  stillPlaying,
                });
              }
            }
          }

          if (unavailable() !== 0) {
            throw violation("sound reported unavailable", {
              unavailable: unavailable(),
            });
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
