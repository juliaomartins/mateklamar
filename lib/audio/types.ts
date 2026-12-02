import type { AmbientLayerId } from "@/lib/content/types";
import type { Phase } from "@/lib/game/types";

// The Audio_Manager contract and the narrow slice of the Web Audio API it
// uses. Both the browser's real context and the test fake satisfy these
// interfaces, so the manager never needs a cast.

export type { AmbientLayerId };

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime(
    target: number,
    startTime: number,
    timeConstant: number,
  ): unknown;
  cancelScheduledValues(cancelTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  /** Modulation: the node's signal is added to the param's value (LFOs). */
  connect(destination: AudioParamLike): unknown;
  disconnect(): void;
}

export interface ScheduledSourceNodeLike extends AudioNodeLike {
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioBufferLike {
  readonly length: number;
  readonly numberOfChannels: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends ScheduledSourceNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  readonly detune: AudioParamLike;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
  readonly gain: AudioParamLike;
}

export interface AudioBufferSourceNodeLike extends ScheduledSourceNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  readonly playbackRate: AudioParamLike;
}

export interface DynamicsCompressorNodeLike extends AudioNodeLike {
  readonly threshold: AudioParamLike;
  readonly knee: AudioParamLike;
  readonly ratio: AudioParamLike;
  readonly attack: AudioParamLike;
  readonly release: AudioParamLike;
}

export interface ConvolverNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  normalize: boolean;
}

/** The subset of `AudioContext` the manager and its voices use. */
export interface AudioContextLike {
  readonly state: AudioContextState;
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  createDynamicsCompressor(): DynamicsCompressorNodeLike;
  createConvolver(): ConvolverNodeLike;
  createBuffer(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): AudioBufferLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

/** Creates the audio context. Call only inside a User_Gesture handler. */
export type AudioContextFactory = () => AudioContextLike;

/** The sound categories of design.md "Layers"; each has its own gain node. */
export type AudioLayer =
  | "ambience"
  | "wind"
  | "whispers"
  | "suspense"
  | "scare"
  | "interaction"
  | "final";

export const AUDIO_LAYERS: readonly AudioLayer[] = [
  "ambience",
  "wind",
  "whispers",
  "suspense",
  "scare",
  "interaction",
  "final",
];

/** A started sound. `stop()` releases every node the voice started. */
export interface VoiceHandle {
  stop(): void;
}

/**
 * Builds and starts one sound into `output` (its layer's gain node). `H` lets
 * a voice return a richer handle, such as a suspense layer's `setGain`.
 */
export type Voice<H extends VoiceHandle = VoiceHandle> = (
  context: AudioContextLike,
  output: AudioNodeLike,
) => H;

/** design.md "Audio Architecture" → API. */
export interface HorrorAudioManager {
  /** Creates or resumes the context. Call only inside a User_Gesture. */
  unlock(): Promise<void>;
  startAmbience(): void;
  setIntensity(level: number): void;
  setPersonalityAmbient(id: AmbientLayerId): void;
  playStinger(variantId: string): void;
  playTick(kind: "select" | "unlock"): void;
  playFinalSwell(): void;
  mute(): void;
  unmute(
    phase: Phase,
    intensity: number,
    personality: AmbientLayerId | null,
  ): void;
  stopAll(): void;
  /**
   * Stops every scare stinger still sounding and leaves the loops and other
   * one-shots alone. Called when a scare ends (Req 6.7, 7.11).
   */
  stopScareSounds(): void;
  suspend(): void;
  resume(
    phase: Phase,
    intensity: number,
    personality: AmbientLayerId | null,
  ): void;
  dispose(): void;
}
