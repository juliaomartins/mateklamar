import { createImpulse } from "@/lib/audio/impulse";
import { suspensePlan, type SuspenseLayerPlan } from "@/lib/audio/suspensePlan";
import {
  AUDIO_LAYERS,
  type AmbientLayerId,
  type AudioContextFactory,
  type AudioContextLike,
  type AudioLayer,
  type GainNodeLike,
  type HorrorAudioManager,
  type Voice,
  type VoiceHandle,
} from "@/lib/audio/types";
import {
  ambientVoice,
  droneVoice,
  finalSwellVoice,
  stingerVoice,
  suspenseVoice,
  tickVoice,
  whisperVoice,
  windVoice,
  type VoiceSpec,
} from "@/lib/audio/voices";
import type { Phase } from "@/lib/game/types";
import type { PreferenceStore } from "@/lib/preference/store";

// The single Audio_Manager (Req 12.1). It is the only module that creates an
// audio context, audio nodes, or sound. Every sound is procedural Web Audio.

/**
 * How long `unlock()` waits for `resume()` before checking the state. Some
 * browsers leave the promise pending when playback is not allowed, so the
 * check is bounded and never hangs.
 */
export const RESUME_TIMEOUT_MS = 1000;

/** Limiter settings: a hard knee at -6 dBFS so stacked layers never clip. */
const LIMITER = {
  threshold: -6,
  knee: 0,
  ratio: 20,
  attack: 0.003,
  release: 0.25,
} as const;

const MASTER_LEVEL = 0.9;
const DRY_LEVEL = 0.7;
const WET_LEVEL = 0.3;

/**
 * Mute and unmute ramp the master gain linearly over this long. Mute must
 * reach silence within 100 ms (Req 8.6, 12.7), so this stays below 0.1.
 */
export const MUTE_RAMP_SECONDS = 0.08;

/**
 * The looping layers a Phase calls for (Req 12.8, 12.16). `bed` is the
 * ambience bed that `startAmbience()` starts: the drone, wind, and distant
 * whispers, which together form the "ambience layer" of Req 12.8.
 *
 * | Phase                | bed | personality bed | suspense layers        |
 * | -------------------- | --- | --------------- | ---------------------- |
 * | entrance, exited     | -   | -               | -                      |
 * | descent, complete    | yes | -               | -                      |
 * | challenge, scaring   | yes | current one     | suspensePlan(intensity)|
 */
export interface LoopPlan {
  readonly bed: boolean;
  readonly personality: AmbientLayerId | null;
  readonly suspense: readonly SuspenseLayerPlan[];
}

const SILENT_PLAN: LoopPlan = { bed: false, personality: null, suspense: [] };

export function loopsForPhase(
  phase: Phase,
  intensity: number,
  personality: AmbientLayerId | null,
): LoopPlan {
  switch (phase) {
    case "entrance":
    case "exited":
      return SILENT_PLAN;
    case "descent":
    case "complete":
      return { bed: true, personality: null, suspense: [] };
    case "challenge":
    case "scaring":
      return {
        bed: true,
        personality,
        suspense: suspensePlan(intensity).layers,
      };
  }
}

/** Keys of the live-loop map. Each key holds at most one voice. */
type LoopKey =
  "drone" | "wind" | "whispers" | "personality" | `suspense:${string}`;

interface LiveLoop {
  /** The VoiceSpec id, so a personality swap is detected by id. */
  readonly voiceId: string;
  readonly handle: VoiceHandle;
  /** Suspense layers only: the gain the layer was last set to. */
  gain: number | null;
  readonly setGain: ((gain: number) => void) | null;
}

/** A loop the current plan wants, and how to start it. */
interface WantedLoop {
  readonly key: LoopKey;
  readonly voiceId: string;
  readonly gain: number | null;
  start(): LiveLoop | null;
}

const BED: readonly (readonly [LoopKey, VoiceSpec])[] = [
  ["drone", droneVoice],
  ["wind", windVoice],
  ["whispers", whisperVoice],
];

function isSuspenseKey(key: LoopKey): boolean {
  return key.startsWith("suspense:");
}

export interface HorrorAudioManagerOptions {
  createContext: AudioContextFactory;
  preferenceStore: PreferenceStore;
  /** Called at most once per manager, when sound cannot run. */
  onUnavailable: () => void;
  resumeTimeoutMs?: number;
}

/** The public API plus the voice host that the layer voices start through. */
export interface HorrorAudioManagerCore extends HorrorAudioManager {
  /**
   * Starts one voice into its layer gain. Returns null, without calling the
   * voice, when no context exists or the preference is not `enabled`. A
   * voice that throws is skipped: no announcement, no preference change
   * (Req 12.17).
   */
  startVoice<H extends VoiceHandle>(
    layer: AudioLayer,
    voice: Voice<H>,
  ): H | null;
}

interface AudioGraph {
  master: GainNodeLike;
  layers: Map<AudioLayer, GainNodeLike>;
}

/** The browser factory. Call only inside a User_Gesture handler. */
export const createBrowserAudioContext: AudioContextFactory = () => {
  if (typeof AudioContext === "undefined") {
    throw new Error("Web Audio is unavailable.");
  }
  return new AudioContext();
};

/**
 * Layer gains -> master -> limiter, then the limiter feeds a convolver (wet)
 * and a dry gain, both summed at the destination. The dry path leaves the
 * limiter rather than the master so every path to the output is limited.
 */
function buildGraph(context: AudioContextLike): AudioGraph {
  const master = context.createGain();
  master.gain.value = MASTER_LEVEL;

  const layers = new Map<AudioLayer, GainNodeLike>();
  for (const layer of AUDIO_LAYERS) {
    const gain = context.createGain();
    gain.connect(master);
    layers.set(layer, gain);
  }

  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = LIMITER.threshold;
  limiter.knee.value = LIMITER.knee;
  limiter.ratio.value = LIMITER.ratio;
  limiter.attack.value = LIMITER.attack;
  limiter.release.value = LIMITER.release;
  master.connect(limiter);

  const convolver = context.createConvolver();
  convolver.buffer = createImpulse(context);
  const wet = context.createGain();
  wet.gain.value = WET_LEVEL;
  limiter.connect(convolver);
  convolver.connect(wet);
  wet.connect(context.destination);

  const dry = context.createGain();
  dry.gain.value = DRY_LEVEL;
  limiter.connect(dry);
  dry.connect(context.destination);

  return { master, layers };
}

/** Resolves when `promise` settles either way, or after `ms`. */
function settleWithin(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    promise.then(done, done);
  });
}

/**
 * Creates the Audio_Manager. HorrorLanding creates exactly one per page load,
 * which makes it the singleton. Nothing touches Web Audio until `unlock()`.
 */
export function createHorrorAudioManager({
  createContext,
  preferenceStore,
  onUnavailable,
  resumeTimeoutMs = RESUME_TIMEOUT_MS,
}: HorrorAudioManagerOptions): HorrorAudioManagerCore {
  let context: AudioContextLike | null = null;
  let graph: AudioGraph | null = null;
  let factoryFailed = false;
  let reported = false;
  let disposed = false;
  /** Between suspend() and resume(): the page is hidden. */
  let hidden = false;
  /** After mute() ramps the master to 0, until a sound opens it again. */
  let masterClosed = false;
  const loops = new Map<LoopKey, LiveLoop>();
  /**
   * One-shots end on their own; this only lets stopAll() and
   * stopScareSounds() cut them early. stopAll() runs on mute, exit, and
   * dispose, which keeps the set small.
   */
  const oneShots = new Set<VoiceHandle>();
  /** The stingers among `oneShots`, so a scare's end can cut only them. */
  const stingers = new Set<VoiceHandle>();

  function fail(): void {
    preferenceStore.set("disabled");
    stopAll();
    if (reported) return;
    reported = true;
    try {
      onUnavailable();
    } catch {
      // The announcement is best effort; audio failure never surfaces.
    }
  }

  function unlock(): Promise<void> {
    if (disposed) return Promise.resolve();
    // Web Audio does not appear mid-page-load, so a failed factory is final.
    if (factoryFailed) {
      fail();
      return Promise.resolve();
    }

    // Everything up to resume() runs synchronously, inside the gesture.
    let current: AudioContextLike;
    let resuming: Promise<void>;
    try {
      current = context ?? createContext();
      context = current;
      graph ??= buildGraph(current);
      resuming = current.resume();
    } catch {
      if (!context) factoryFailed = true;
      fail();
      return Promise.resolve();
    }

    return settleWithin(resuming, resumeTimeoutMs).then(() => {
      // A context that was disposed or hidden meanwhile is not a failure.
      if (context !== current || hidden) return;
      if (current.state !== "running") fail();
    });
  }

  function isEnabled(): boolean {
    return preferenceStore.getClientSnapshot() === "enabled";
  }

  /** Moves the master gain linearly to `level` over MUTE_RAMP_SECONDS. */
  function rampMaster(level: number): void {
    if (!context || !graph) return;
    masterClosed = level === 0;
    try {
      const now = context.currentTime;
      const gain = graph.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(level, now + MUTE_RAMP_SECONDS);
    } catch {
      // A param that refuses automation keeps its level; voices still stop.
    }
  }

  function startVoice<H extends VoiceHandle>(
    layer: AudioLayer,
    voice: Voice<H>,
  ): H | null {
    if (!context || !graph || !isEnabled()) return null;
    const output = graph.layers.get(layer);
    if (!output) return null;
    // Any path that re-enabled sound without unmute() still gets heard.
    if (masterClosed) rampMaster(MASTER_LEVEL);
    try {
      return voice(context, output);
    } catch {
      return null;
    }
  }

  function stopHandle(handle: VoiceHandle): void {
    try {
      handle.stop();
    } catch {
      // A voice that fails to stop has nothing more to release.
    }
  }

  // -------------------------------------------------------------------------
  // Loops: at most one live voice per key; every change is a diff.

  function plainLoop(key: LoopKey, spec: VoiceSpec): WantedLoop {
    return {
      key,
      voiceId: spec.id,
      gain: null,
      start() {
        const handle = startVoice(spec.layer, spec.voice);
        return handle
          ? { voiceId: spec.id, handle, gain: null, setGain: null }
          : null;
      },
    };
  }

  function suspenseLoop({ id, gain }: SuspenseLayerPlan): WantedLoop {
    const spec = suspenseVoice(id, gain);
    return {
      key: `suspense:${id}`,
      voiceId: spec.id,
      gain,
      start() {
        const handle = startVoice(spec.layer, spec.voice);
        return handle
          ? {
              voiceId: spec.id,
              handle,
              gain,
              setGain: (next) => handle.setGain(next),
            }
          : null;
      },
    };
  }

  function wantedLoops(plan: LoopPlan): WantedLoop[] {
    const wanted = plan.bed
      ? BED.map(([key, spec]) => plainLoop(key, spec))
      : [];
    if (plan.personality) {
      wanted.push(plainLoop("personality", ambientVoice(plan.personality)));
    }
    for (const layer of plan.suspense) wanted.push(suspenseLoop(layer));
    return wanted;
  }

  /**
   * Makes the live loops whose key is `inScope` match `wanted`: stops the
   * unwanted or swapped ones, retunes changed suspense gains in place, and
   * starts the missing ones. A live loop is never started twice.
   */
  function syncLoops(
    wanted: readonly WantedLoop[],
    inScope: (key: LoopKey) => boolean,
  ): void {
    const byKey = new Map(wanted.map((loop) => [loop.key, loop]));
    for (const [key, live] of loops) {
      if (!inScope(key)) continue;
      if (byKey.get(key)?.voiceId === live.voiceId) continue;
      stopHandle(live.handle);
      loops.delete(key);
    }
    for (const want of wanted) {
      const live = loops.get(want.key);
      if (!live) {
        const started = want.start();
        if (started) loops.set(want.key, started);
        continue;
      }
      if (want.gain === null || want.gain === live.gain || !live.setGain) {
        continue;
      }
      try {
        live.setGain(want.gain);
        live.gain = want.gain;
      } catch {
        // Keep the old level; the layer still plays.
      }
    }
  }

  /** Brings every loop in line with the Phase (Req 12.8, 12.16). */
  function applyPhase(
    phase: Phase,
    intensity: number,
    personality: AmbientLayerId | null,
  ): void {
    const plan = isEnabled()
      ? loopsForPhase(phase, intensity, personality)
      : SILENT_PLAN;
    syncLoops(wantedLoops(plan), () => true);
  }

  // -------------------------------------------------------------------------
  // One-shots: played now or dropped, never queued (Req 12.8, 12.16).

  function playOneShot(spec: VoiceSpec): VoiceHandle | null {
    if (hidden) return null;
    const handle = startVoice(spec.layer, spec.voice);
    if (handle) oneShots.add(handle);
    return handle;
  }

  function stopOneShots(): void {
    for (const handle of oneShots) stopHandle(handle);
    oneShots.clear();
    stingers.clear();
  }

  /** A stinger can outlast its scare; retry must cut it (Req 6.7). */
  function stopScareSounds(): void {
    for (const handle of stingers) {
      stopHandle(handle);
      oneShots.delete(handle);
    }
    stingers.clear();
  }

  function stopAll(): void {
    for (const live of loops.values()) stopHandle(live.handle);
    loops.clear();
    stopOneShots();
  }

  /** Calls a context method whose failure must never reach the caller. */
  function quietly(run: () => Promise<void>): void {
    try {
      void run().catch(() => {});
    } catch {
      // Same as a rejection: the context keeps its current state.
    }
  }

  return {
    unlock,
    startVoice,
    startAmbience() {
      syncLoops(wantedLoops({ ...SILENT_PLAN, bed: true }), () => false);
    },
    setIntensity(level) {
      syncLoops(suspensePlan(level).layers.map(suspenseLoop), isSuspenseKey);
    },
    setPersonalityAmbient(id) {
      syncLoops(
        [plainLoop("personality", ambientVoice(id))],
        (key) => key === "personality",
      );
    },
    playStinger(variantId) {
      const handle = playOneShot(stingerVoice(variantId));
      if (handle) stingers.add(handle);
    },
    playTick(kind) {
      playOneShot(tickVoice(kind));
    },
    playFinalSwell() {
      playOneShot(finalSwellVoice);
    },
    mute() {
      // Silence first (Req 8.6, 12.7); the loops then stop to free the CPU.
      rampMaster(0);
      stopAll();
      preferenceStore.set("disabled");
    },
    unmute(phase, intensity, personality) {
      preferenceStore.set("enabled");
      // This runs inside the Mute_Control click, so it may start the context.
      if (!hidden) void unlock();
      if (!isEnabled()) return;
      rampMaster(MASTER_LEVEL);
      applyPhase(phase, intensity, personality);
    },
    stopAll,
    stopScareSounds,
    suspend() {
      hidden = true;
      // A one-shot cut here is gone; it does not finish after the return.
      stopOneShots();
      const current = context;
      if (current) quietly(() => current.suspend());
    },
    resume(phase, intensity, personality) {
      hidden = false;
      const current = context;
      if (!current) return;
      quietly(() => current.resume());
      // Loops survived the suspend; this only fills in or trims the set.
      applyPhase(phase, intensity, personality);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopAll();
      const closing = context;
      context = null;
      graph = null;
      if (closing) quietly(() => closing.close());
    },
  };
}
