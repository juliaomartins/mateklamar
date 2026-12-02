import type { AudioBufferLike, AudioContextLike } from "@/lib/audio/types";

// Code-generated noise for the convolver tail and the noise voices. A seeded
// LCG keeps every buffer deterministic, so no recorded sound is ever loaded.

/** The cathedral-like tail: 2.4 s, stereo, decaying with exponent 3. */
export const IMPULSE = { seconds: 2.4, decay: 3, smoothing: 0.35 } as const;

const IMPULSE_SEED = 0x9e3779b9;

/**
 * A seeded linear congruential generator (Numerical Recipes constants).
 * Returns white-noise samples in [-1, 1); the same seed gives the same stream.
 */
export function createSeededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 0x100000000) * 2 - 1;
  };
}

/**
 * Exponentially decaying, one-pole low-pass-filtered noise, one stream across
 * both channels so left and right differ. The manager assigns it to the
 * convolver.
 */
export function createImpulse(context: AudioContextLike): AudioBufferLike {
  const length = Math.max(1, Math.floor(context.sampleRate * IMPULSE.seconds));
  const buffer = context.createBuffer(2, length, context.sampleRate);
  const noise = createSeededNoise(IMPULSE_SEED);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    let filtered = 0;
    for (let i = 0; i < length; i += 1) {
      filtered += (noise() - filtered) * IMPULSE.smoothing;
      data[i] = filtered * (1 - i / length) ** IMPULSE.decay;
    }
  }
  return buffer;
}
