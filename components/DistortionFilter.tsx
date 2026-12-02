"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { CHALLENGES } from "@/lib/content/challenges";
import type {
  ChallengePersonality,
  DistortionToken,
} from "@/lib/content/types";
import {
  distortionProfile,
  distortionRegion,
  motionDuration,
  motionEase,
  type DistortionProfile,
} from "@/lib/design/tokens";
import { resolveIntensityTier } from "@/lib/motion/intensity";
import {
  createPauseController,
  type PauseController,
} from "@/lib/motion/pauseWhenHidden";

/** The `<filter>` id. `.distort-heading` in `app/globals.css` references it. */
export const DISTORTION_FILTER_ID = "mateklamar-distort-display";

/**
 * The one class that applies the filter. Use it only on display-face headings
 * (the wordmark and section display headings), never on body text or
 * controls (Req 4.7, 13.5).
 */
export const DISTORTION_CLASS = "distort-heading";

/** Media conditions for the drift; together they cover every environment. */
export const DISTORTION_CONDITIONS = {
  full: "(prefers-reduced-motion: no-preference)",
  reduce: "(prefers-reduced-motion: reduce)",
} as const;

/** A compile error here means a `DistortionToken` has no profile. */
const PROFILES: Record<DistortionToken | "neutral", DistortionProfile> =
  distortionProfile;

/** Fixed noise seed, so the server and client render the same filter. */
const TURBULENCE_SEED = 7;

export interface ResolvedDistortion {
  readonly profileKey: DistortionToken | "neutral";
  readonly profile: DistortionProfile;
  /** The `feDisplacementMap` scale: tier scale times the profile multiplier. */
  readonly scale: number;
}

/**
 * The displacement for Intensity_Level `level` under `personality`. Outside a
 * Challenge (`personality` null) the neutral profile applies.
 */
export function resolveDistortion(
  level: number,
  total: number,
  personality: ChallengePersonality | null,
): ResolvedDistortion {
  const profileKey = personality?.typographyDistortion ?? "neutral";
  const profile = PROFILES[profileKey];
  const tier = resolveIntensityTier(level, total);
  return {
    profileKey,
    profile,
    scale: tier.displacementScale * profile.multiplier,
  };
}

export interface DistortionFilterProps {
  /** Intensity_Level 0..N; picks the tier displacement scale. */
  intensity: number;
  /** The controller's reduced-motion flag; the media query is also honored. */
  reducedMotion: boolean;
  /** The current Challenge's personality, or `null` outside a Challenge. */
  personality: ChallengePersonality | null;
  /** N, the Challenge count. Defaults to the Challenge_Catalog length. */
  total?: number;
}

/**
 * The display-heading distortion (design.md "Intensity mapping",
 * "Per-Challenge personalities"; Req 9.3, 9.7, 9.9, 13.5).
 *
 * One `aria-hidden`, zero-size inline `<svg>` holds one `<filter>`:
 * `feTurbulence` noise feeding `feDisplacementMap`. The `scale` attribute is
 * written by React only when the tier or profile changes, so a level change
 * writes it exactly once, and nothing ever tweens it.
 *
 * In full motion, a profile with a `drift` moves the turbulence
 * `baseFrequency` through one yoyo timeline, which runs only while the tab is
 * visible (Req 17.7). Under reduced motion there is no timeline: the filter is
 * one static displacement (Req 9.9).
 *
 * `feTurbulence` is keyed by profile, so a profile change mounts a fresh
 * element with the new frequency and reverting the old drift cannot write a
 * stale value onto it. If GSAP fails, the static filter remains; if the
 * filter is missing, browsers render the heading unfiltered.
 */
export function DistortionFilter({
  intensity,
  reducedMotion,
  personality,
  total = CHALLENGES.length,
}: DistortionFilterProps) {
  const rootRef = useRef<SVGSVGElement>(null);
  const turbulenceRef = useRef<SVGFETurbulenceElement>(null);
  const { profileKey, profile, scale } = resolveDistortion(
    intensity,
    total,
    personality,
  );

  useGSAP(
    () => {
      const root = rootRef.current;
      const turbulence = turbulenceRef.current;
      const drift = profile.drift;
      if (root === null || turbulence === null || drift === null) return;
      const mm = gsap.matchMedia();
      mm.add(DISTORTION_CONDITIONS, (context) => {
        if (reducedMotion || context.conditions?.reduce === true) return;
        let pauser: PauseController | null = null;
        let unregister: (() => void) | null = null;
        try {
          const timeline = gsap
            .timeline({
              paused: true,
              repeat: -1,
              yoyo: true,
              defaults: { ease: motionEase.sink.gsap },
            })
            .to(turbulence, {
              attr: { baseFrequency: drift.baseFrequency },
              duration: (motionDuration.drift / 1000) * drift.pace,
            });
          pauser = createPauseController();
          unregister = pauser.register(root, {
            pause: () => {
              timeline.pause();
            },
            resume: () => {
              timeline.resume();
            },
          });
        } catch {
          // Decorative only: a failed setup leaves the static displacement.
        }
        return () => {
          unregister?.();
          pauser?.dispose();
        };
      });
      return () => mm.revert();
    },
    {
      scope: rootRef,
      dependencies: [reducedMotion, profileKey],
      revertOnUpdate: true,
    },
  );

  return (
    <svg
      ref={rootRef}
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      data-distortion-filter=""
      data-distortion-profile={profileKey}
      className="pointer-events-none fixed top-0 left-0 size-0 overflow-hidden"
    >
      <filter
        id={DISTORTION_FILTER_ID}
        filterUnits="objectBoundingBox"
        x={distortionRegion.x}
        y={distortionRegion.y}
        width={distortionRegion.width}
        height={distortionRegion.height}
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          key={profileKey}
          ref={turbulenceRef}
          type="fractalNoise"
          baseFrequency={profile.baseFrequency}
          numOctaves={profile.octaves}
          seed={TURBULENCE_SEED}
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale={scale}
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  );
}
