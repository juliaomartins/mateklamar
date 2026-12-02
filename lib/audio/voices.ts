import { createSeededNoise } from "@/lib/audio/impulse";
import type { SuspenseLayerId } from "@/lib/audio/suspensePlan";
import type {
  AmbientLayerId,
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioLayer,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  ScheduledSourceNodeLike,
  Voice,
  VoiceHandle,
} from "@/lib/audio/types";

// Every sound in MATEKLAMAR, synthesized from oscillators and seeded noise
// (Req 12.4). Nothing here loads a recording.
//
// API for the manager (task 6.3): each sound is a `VoiceSpec`, which says
// whether it loops, which layer gain it plays into, and the `Voice` that
// builds it. Pass `spec.layer` and `spec.voice` to `startVoice`.
//
//   droneVoice                  loop      ambience  base bed from START
//   ambientVoice(id)            loop      ambience  personality bed per Challenge
//   windVoice                   loop      wind
//   whisperVoice                loop      whispers
//   suspenseVoice(id, gain)     loop      suspense  handle adds setGain(gain)
//   stingerVoice(variantId)     one-shot  scare     unknown ids get the-dark
//   tickVoice("select"|"unlock") one-shot interaction
//   finalSwellVoice             one-shot  final
//
// Every voice creates and connects all of its nodes before it starts any
// source, so a voice that throws while building has started nothing. Loops
// fade in and run until `stop()`. One-shots start at `currentTime`, schedule
// their own stop, and can still be cut short with `stop()`. `stop()` fades
// the voice out over about 60 ms and stops every source it started.

export type VoiceKind = "loop" | "one-shot";

export interface VoiceSpec<H extends VoiceHandle = VoiceHandle> {
  /** Unique, readable id such as `stinger:rush-zoom`. */
  readonly id: string;
  readonly kind: VoiceKind;
  readonly layer: AudioLayer;
  readonly voice: Voice<H>;
}

/** A suspense layer that can be raised in place when intensity grows. */
export interface SuspenseVoiceHandle extends VoiceHandle {
  /** Glides the layer to `gain` over about 1.5 s, with no click. */
  setGain(gain: number): void;
}

export type TickKind = "select" | "unlock";

export const STINGER_VARIANT_IDS = [
  "revenant-face",
  "glitch-silhouette",
  "rush-zoom",
  "blackout-reveal",
  "entity-whisper",
  "the-dark",
] as const;

export type StingerVariantId = (typeof STINGER_VARIANT_IDS)[number];

/** Exponential ramps cannot reach 0, so "silent" is -80 dB. */
const SILENT = 0.0001;
/**
 * `stop()`: time constant of the fade, and when the sources stop. The tail
 * stays under the 100 ms release budget (Req 7.11); six time constants in,
 * the fade is about -52 dB, so the hard stop does not click.
 */
const STOP_FADE = 0.015;
const STOP_TAIL = 0.09;
/** `setGain()` glide time for suspense layers. */
const GAIN_GLIDE = 1.5;

// ---------------------------------------------------------------------------
// Shared noise

const NOISE_SECONDS = 3;
const NOISE_SEED = 0x2545f491;
const noiseBuffers = new WeakMap<AudioContextLike, AudioBufferLike>();

/** One mono white-noise loop per context, generated once and reused. */
function noiseBuffer(context: AudioContextLike): AudioBufferLike {
  const cached = noiseBuffers.get(context);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(context.sampleRate * NOISE_SECONDS));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  const noise = createSeededNoise(NOISE_SEED);
  for (let i = 0; i < length; i += 1) data[i] = noise();
  noiseBuffers.set(context, buffer);
  return buffer;
}

// ---------------------------------------------------------------------------
// Patch builder: creates nodes and remembers sources without starting them.

interface Patch {
  readonly context: AudioContextLike;
  /** `currentTime` when the voice was asked to play. */
  readonly t: number;
  osc(
    type: OscillatorType,
    frequency: number,
    detune?: number,
  ): OscillatorNodeLike;
  noise(playbackRate?: number): AudioBufferSourceNodeLike;
  filter(
    type: BiquadFilterType,
    frequency: number,
    q?: number,
  ): BiquadFilterNodeLike;
  /** A gain with a fixed level (not an envelope). */
  gain(value?: number): GainNodeLike;
  /** Adds a sine wobble of `depth` at `rate` Hz to `targets`. */
  lfo(rate: number, depth: number, ...targets: AudioParamLike[]): void;
  /**
   * A gain whose level moves between 0 and 1 at `rate` Hz. Chain several at
   * unrelated rates for irregular swells that sometimes fall silent.
   */
  swell(rate: number): GainNodeLike;
  readonly sources: readonly ScheduledSourceNodeLike[];
}

function createPatch(context: AudioContextLike): Patch {
  const sources: ScheduledSourceNodeLike[] = [];
  const patch: Patch = {
    context,
    t: context.currentTime,
    sources,
    osc(type, frequency, detune = 0) {
      const node = context.createOscillator();
      node.type = type;
      node.frequency.value = frequency;
      node.detune.value = detune;
      sources.push(node);
      return node;
    },
    noise(playbackRate = 1) {
      const node = context.createBufferSource();
      node.buffer = noiseBuffer(context);
      node.loop = true;
      node.playbackRate.value = playbackRate;
      sources.push(node);
      return node;
    },
    filter(type, frequency, q = 1) {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      return node;
    },
    gain(value = 1) {
      const node = context.createGain();
      node.gain.value = value;
      return node;
    },
    lfo(rate, depth, ...targets) {
      const wobble = patch.osc("sine", rate);
      const amount = patch.gain(depth);
      wobble.connect(amount);
      for (const target of targets) amount.connect(target);
    },
    swell(rate) {
      const node = patch.gain(0.5);
      patch.lfo(rate, 0.5, node.gain);
      return node;
    },
  };
  return patch;
}

/** Connects nodes in series and returns the last one. */
function chain(first: AudioNodeLike, ...rest: AudioNodeLike[]): AudioNodeLike {
  let last = first;
  for (const node of rest) {
    last.connect(node);
    last = node;
  }
  return last;
}

/** An exponential sweep of a frequency param from `from` to `to`. */
function glide(
  param: AudioParamLike,
  t: number,
  from: number,
  to: number,
  seconds: number,
): void {
  param.setValueAtTime(from, t);
  param.exponentialRampToValueAtTime(to, t + seconds);
}

/**
 * From silence at `t`, exponential ramps through `points` given as
 * [seconds after t, level]. Levels are floored at SILENT.
 */
function shape(
  param: AudioParamLike,
  t: number,
  points: readonly (readonly [number, number])[],
): void {
  param.setValueAtTime(SILENT, t);
  for (const [at, level] of points) {
    param.exponentialRampToValueAtTime(Math.max(SILENT, level), t + at);
  }
}

function stopSource(source: ScheduledSourceNodeLike, when: number): void {
  try {
    source.stop(when);
  } catch {
    // Already stopped; nothing left to release.
  }
}

/** Fades `envelope` out and stops every source. Safe to call twice. */
function release(patch: Patch, envelope: GainNodeLike): () => void {
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const now = patch.context.currentTime;
    const level = envelope.gain;
    level.cancelScheduledValues(now);
    level.setValueAtTime(Math.max(SILENT, level.value), now);
    level.setTargetAtTime(0, now, STOP_FADE);
    for (const source of patch.sources) stopSource(source, now + STOP_TAIL);
  };
}

// ---------------------------------------------------------------------------
// Voice shapes

/** `build` returns the voice's last node; the loop adds a fade-in envelope. */
type Build = (patch: Patch) => AudioNodeLike;

function loopVoice(
  level: number,
  fadeIn: number,
  build: Build,
): Voice<SuspenseVoiceHandle> {
  return (context, output) => {
    const patch = createPatch(context);
    const envelope = patch.gain();
    chain(build(patch), envelope, output);
    shape(envelope.gain, patch.t, [[fadeIn, level]]);
    for (const source of patch.sources) source.start(patch.t);

    const stop = release(patch, envelope);
    return {
      stop,
      setGain(gain) {
        const now = context.currentTime;
        const param = envelope.gain;
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(SILENT, param.value), now);
        param.linearRampToValueAtTime(Math.max(SILENT, gain), now + GAIN_GLIDE);
      },
    };
  };
}

function loop(
  id: string,
  layer: AudioLayer,
  level: number,
  fadeIn: number,
  build: Build,
): VoiceSpec {
  return { id, kind: "loop", layer, voice: loopVoice(level, fadeIn, build) };
}

/**
 * `envelope` is the voice's master envelope; `build` shapes it with `shape`
 * so it is back at SILENT by `duration`, when every source stops.
 */
function oneShot(
  id: string,
  layer: AudioLayer,
  duration: number,
  build: (patch: Patch, envelope: AudioParamLike) => AudioNodeLike,
): VoiceSpec {
  const voice: Voice = (context, output) => {
    const patch = createPatch(context);
    const envelope = patch.gain();
    chain(build(patch, envelope.gain), envelope, output);
    // Start exactly now: a stinger must sound within 50 ms (Req 12.6).
    for (const source of patch.sources) {
      source.start(patch.t);
      source.stop(patch.t + duration);
    }
    return { stop: release(patch, envelope) };
  };
  return { id, kind: "one-shot", layer, voice };
}

/** Sums `inputs` into one gain. */
function mix(
  patch: Patch,
  level: number,
  ...inputs: AudioNodeLike[]
): GainNodeLike {
  const bus = patch.gain(level);
  for (const input of inputs) input.connect(bus);
  return bus;
}

/**
 * Noise through parallel band-pass formants (a vowel-like hiss), then through
 * chained swells so it murmurs in irregular bursts.
 */
function formantWhisper(
  patch: Patch,
  formants: readonly (readonly [number, number])[],
  swellRates: readonly number[],
  playbackRate: number,
): AudioNodeLike {
  const source = patch.noise(playbackRate);
  const air = patch.filter("highpass", 260, 0.7);
  source.connect(air);
  const bands = formants.map(([frequency, q]) => {
    const band = patch.filter("bandpass", frequency, q);
    air.connect(band);
    return band;
  });
  const first = bands[0];
  if (first) patch.lfo(0.13, 90, first.frequency);
  return chain(
    mix(patch, 2.5, ...bands),
    ...swellRates.map((rate) => patch.swell(rate)),
  );
}

// ---------------------------------------------------------------------------
// Loops

/** D1 (36.7 Hz) saws a few cents apart plus an A1 fifth, under a slowly breathing low-pass. */
export const droneVoice = loop("ambience:drone", "ambience", 0.22, 3, (p) => {
  const lowpass = p.filter("lowpass", 180, 0.7);
  p.lfo(0.05, 60, lowpass.frequency);
  mix(
    p,
    0.5,
    p.osc("sawtooth", 36.71, -7),
    p.osc("sawtooth", 36.71, 7),
    p.osc("sine", 55),
  ).connect(lowpass);
  return lowpass;
});

/** Noise through a wandering band-pass (300-800 Hz), gusting in level. */
export const windVoice = loop("wind:gusts", "wind", 0.18, 4, (p) => {
  const band = p.filter("bandpass", 550, 0.8);
  p.lfo(0.07, 250, band.frequency);
  const gust = p.gain(0.6);
  p.lfo(0.11, 0.35, gust.gain);
  return chain(p.noise(0.8), band, gust);
});

/** "Ah"-like formants (700, 1220, 2600 Hz) murmuring in bursts. */
export const whisperVoice = loop(
  "whispers:distant",
  "whispers",
  0.12,
  2.5,
  (p) =>
    formantWhisper(
      p,
      [
        [700, 8],
        [1220, 10],
        [2600, 12],
      ],
      [0.23, 0.37, 0.61],
      1,
    ),
);

const AMBIENT: Record<AmbientLayerId, VoiceSpec> = {
  /** E1 triangles 0.4 Hz apart (slow beating) and an E2 sine, deep low-pass. */
  "drone-low": loop("ambient:drone-low", "ambience", 0.16, 3, (p) => {
    const lowpass = p.filter("lowpass", 140, 0.7);
    mix(
      p,
      0.5,
      p.osc("triangle", 41.2),
      p.osc("triangle", 41.6),
      p.osc("sine", 82.4),
    ).connect(lowpass);
    return lowpass;
  }),
  /** "Uh"-like formants (500, 1500, 2450 Hz), closer and slower than the distant whispers. */
  "whisper-bed": loop("ambient:whisper-bed", "ambience", 0.08, 3, (p) =>
    formantWhisper(
      p,
      [
        [500, 7],
        [1500, 9],
        [2450, 11],
      ],
      [0.17, 0.29, 0.43],
      0.9,
    ),
  ),
  /** A 52 Hz sine gated by 1.1 Hz and 2.2 Hz swells: a lub-dub near 66 bpm. */
  "heartbeat-pulse": loop(
    "ambient:heartbeat-pulse",
    "ambience",
    0.24,
    2,
    (p) => {
      const lowpass = p.filter("lowpass", 120, 0.7);
      return chain(p.osc("sine", 52), p.swell(1.1), p.swell(2.2), lowpass);
    },
  ),
  /** A3 and Eb4 triangles (a tritone), band-passed, with a 3.5 Hz tremolo. */
  "alarm-drone": loop("ambient:alarm-drone", "ambience", 0.08, 2.5, (p) => {
    const band = p.filter("bandpass", 400, 1.2);
    const tremolo = p.gain(0.7);
    p.lfo(3.5, 0.3, tremolo.gain);
    mix(
      p,
      0.5,
      p.osc("triangle", 220, -4),
      p.osc("triangle", 311.13, 4),
    ).connect(band);
    return chain(band, tremolo);
  }),
  /** A minor chord (A2, C3, E3, A3) of sines with a slow shared vibrato. */
  "choir-void": loop("ambient:choir-void", "ambience", 0.09, 4, (p) => {
    const voices = [110, 130.81, 164.81, 220].map((f) => p.osc("sine", f));
    p.lfo(4.8, 9, ...voices.map((v) => v.detune));
    const lowpass = p.filter("lowpass", 1200, 0.7);
    mix(p, 0.3, ...voices).connect(lowpass);
    return lowpass;
  }),
};

/** The personality bed for a Challenge's `ambientLayer`. */
export function ambientVoice(id: AmbientLayerId): VoiceSpec {
  return AMBIENT[id];
}

const SUSPENSE: Record<SuspenseLayerId, { fadeIn: number; build: Build }> = {
  /** A 38 Hz sine throbbing at 0.8 Hz. */
  "sub-pulse": {
    fadeIn: 2,
    build: (p) => chain(p.osc("sine", 38), p.swell(0.8)),
  },
  /** A Bb3-B3-C4 saw cluster under a drifting low-pass. */
  "tension-strings": {
    fadeIn: 3,
    build: (p) => {
      const lowpass = p.filter("lowpass", 900, 0.7);
      p.lfo(0.09, 300, lowpass.frequency);
      mix(
        p,
        0.33,
        p.osc("sawtooth", 233.08),
        p.osc("sawtooth", 246.94),
        p.osc("sawtooth", 261.63),
      ).connect(lowpass);
      return lowpass;
    },
  },
  /** Slowed noise through a 350 Hz band, rising and falling like breath. */
  "breath-swell": {
    fadeIn: 2.5,
    build: (p) =>
      chain(p.noise(0.5), p.filter("bandpass", 350, 3), p.swell(0.18)),
  },
  /** Two sines near 3.5 kHz beating at 7 Hz: a thin tinnitus whine. */
  "high-whine": {
    fadeIn: 4,
    build: (p) => mix(p, 0.5, p.osc("sine", 3520), p.osc("sine", 3527)),
  },
};

/** A suspense layer at `gain`; raise it later with the handle's `setGain`. */
export function suspenseVoice(
  id: SuspenseLayerId,
  gain: number,
): VoiceSpec<SuspenseVoiceHandle> {
  const { fadeIn, build } = SUSPENSE[id];
  return {
    id: `suspense:${id}`,
    kind: "loop",
    layer: "suspense",
    voice: loopVoice(gain, fadeIn, build),
  };
}

// ---------------------------------------------------------------------------
// Stingers: each opens within 10 ms of currentTime.

const STINGERS: Record<StingerVariantId, VoiceSpec> = {
  /** A G3-Ab3-C#4-G#4 saw cluster whose brightness collapses as it decays. */
  "revenant-face": oneShot("stinger:revenant-face", "scare", 2.3, (p, env) => {
    const lowpass = p.filter("lowpass", 6000, 0.9);
    glide(lowpass.frequency, p.t, 6000, 600, 1.8);
    shape(env, p.t, [
      [0.008, 0.5],
      [0.6, 0.2],
      [2.2, SILENT],
    ]);
    mix(
      p,
      0.25,
      ...[196, 207.65, 277.18, 415.3].map((f) => p.osc("sawtooth", f)),
    ).connect(lowpass);
    return lowpass;
  }),
  /** Noise through a band-pass that jumps every 60 ms, stuttering in level. */
  "glitch-silhouette": oneShot(
    "stinger:glitch-silhouette",
    "scare",
    1,
    (p, env) => {
      const band = p.filter("bandpass", 2400, 4);
      [
        2400, 600, 3800, 900, 1800, 300, 4200, 1200, 700, 2900, 500, 1500,
      ].forEach((f, i) => band.frequency.setValueAtTime(f, p.t + i * 0.06));
      const stutter: [number, number][] = [];
      for (let i = 0; i < 16; i += 1)
        stutter.push([0.005 + i * 0.05, i % 2 === 0 ? 0.45 : 0.03]);
      shape(env, p.t, [...stutter, [0.95, SILENT]]);
      const buzz = p.filter("lowpass", 400, 1);
      p.osc("square", 60).connect(buzz);
      return mix(p, 0.8, chain(p.noise(1.3), band), buzz);
    },
  ),
  /** A saw falling from 880 Hz to 55 Hz plus a closing noise whoosh, swelling then gone. */
  "rush-zoom": oneShot("stinger:rush-zoom", "scare", 1.7, (p, env) => {
    const saw = p.osc("sawtooth", 880);
    glide(saw.frequency, p.t, 880, 55, 1);
    const whoosh = p.filter("lowpass", 8000, 0.8);
    glide(whoosh.frequency, p.t, 8000, 200, 1.2);
    shape(env, p.t, [
      [0.01, 0.3],
      [0.5, 0.6],
      [1.6, SILENT],
    ]);
    return mix(p, 0.5, saw, chain(p.noise(1), whoosh));
  }),
  /** A sub thump dropping 90 Hz to 32 Hz with a felt, low-passed noise body. */
  "blackout-reveal": oneShot(
    "stinger:blackout-reveal",
    "scare",
    1.5,
    (p, env) => {
      const thump = p.osc("sine", 90);
      glide(thump.frequency, p.t, 90, 32, 0.35);
      shape(env, p.t, [
        [0.005, 0.8],
        [0.3, 0.5],
        [1.4, SILENT],
      ]);
      const body = p.filter("lowpass", 120, 0.7);
      p.noise(0.6).connect(body);
      return mix(p, 0.7, thump, body);
    },
  ),
  /** A breathy "ah" whisper with sibilant hiss, its first formant sinking. */
  "entity-whisper": oneShot(
    "stinger:entity-whisper",
    "scare",
    1.7,
    (p, env) => {
      const air = p.noise(1.1);
      const sinking = p.filter("bandpass", 600, 9);
      glide(sinking.frequency, p.t, 600, 420, 1.4);
      const bands = [
        sinking,
        p.filter("bandpass", 1040, 10),
        p.filter("bandpass", 2250, 12),
      ];
      for (const band of bands) air.connect(band);
      const hiss = p.filter("highpass", 5000, 0.7);
      air.connect(hiss);
      shape(env, p.t, [
        [0.02, 0.5],
        [0.25, 0.2],
        [0.5, 0.55],
        [0.8, 0.15],
        [1, 0.4],
        [1.6, SILENT],
      ]);
      return mix(p, 1.5, ...bands, hiss);
    },
  ),
  /** A grinding low scrape: a resonant band gliding 140-260 Hz over an E1 hum. */
  "the-dark": oneShot("stinger:the-dark", "scare", 2.1, (p, env) => {
    const scrape = p.filter("bandpass", 140, 6);
    glide(scrape.frequency, p.t, 140, 260, 1.8);
    const grind = p.gain(0.7);
    p.lfo(13, 0.3, grind.gain);
    const hum = p.filter("lowpass", 300, 0.7);
    p.osc("sawtooth", 41.2).connect(hum);
    shape(env, p.t, [
      [0.03, 0.4],
      [1.2, 0.35],
      [2, SILENT],
    ]);
    return mix(p, 0.8, chain(p.noise(0.7), scrape, grind), hum);
  }),
};

function isStingerId(id: string): id is StingerVariantId {
  return (STINGER_VARIANT_IDS as readonly string[]).includes(id);
}

/**
 * The stinger for a Scare_Variant. An id without its own stinger gets the
 * fallback scare's scrape (`the-dark`), so every scare has a sound.
 */
export function stingerVoice(variantId: string): VoiceSpec {
  return STINGERS[isStingerId(variantId) ? variantId : "the-dark"];
}

// ---------------------------------------------------------------------------
// Interaction and finale

const TICKS: Record<TickKind, VoiceSpec> = {
  /** A 60 ms noise click through a 2.8 kHz band. */
  select: oneShot("tick:select", "interaction", 0.08, (p, env) => {
    shape(env, p.t, [
      [0.002, 0.25],
      [0.06, SILENT],
    ]);
    return chain(p.noise(1), p.filter("bandpass", 2800, 6));
  }),
  /** A latch click, then a hollow G3-D4-G4 tone ringing out over a second. */
  unlock: oneShot("tick:unlock", "interaction", 1.3, (p, env) => {
    const click = p.gain();
    shape(click.gain, p.t, [
      [0.002, 0.6],
      [0.04, SILENT],
    ]);
    chain(p.noise(1), p.filter("bandpass", 1800, 5), click);
    shape(env, p.t, [
      [0.01, 0.3],
      [1.2, SILENT],
    ]);
    return mix(
      p,
      0.4,
      p.osc("sine", 196),
      p.osc("sine", 293.66),
      p.osc("triangle", 392),
      click,
    );
  }),
};

export function tickVoice(kind: TickKind): VoiceSpec {
  return TICKS[kind];
}

/**
 * A slow choir-like A minor pad (A2 to E4, detuned pairs with vibrato) that
 * opens its filter and rises over 6 s, holds, then fades by 11 s.
 */
export const finalSwellVoice = oneShot(
  "final:swell",
  "final",
  11.2,
  (p, env) => {
    const notes = [110, 164.81, 220, 261.63, 329.63];
    const oscillators = notes.flatMap((f) => [
      p.osc("triangle", f, -6),
      p.osc("triangle", f, 6),
    ]);
    p.lfo(5, 12, ...oscillators.map((o) => o.detune));
    const lowpass = p.filter("lowpass", 400, 0.8);
    glide(lowpass.frequency, p.t, 400, 3200, 6);
    const ah = p.filter("bandpass", 800, 2);
    const pad = mix(p, 0.12, ...oscillators);
    pad.connect(lowpass);
    pad.connect(ah);
    shape(env, p.t, [
      [0.04, 0.02],
      [6, 0.4],
      [8, 0.4],
      [11, SILENT],
    ]);
    return mix(p, 1, lowpass, ah);
  },
);
