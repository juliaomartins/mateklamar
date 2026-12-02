"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { CHALLENGES } from "@/lib/content/challenges";
import type {
  ChallengePersonality,
  PaletteShiftToken,
} from "@/lib/content/types";
import {
  atmosphereOpacity,
  intensityTier,
  motionDuration,
  motionEase,
} from "@/lib/design/tokens";
import { createDustField, type DustField } from "@/lib/motion/dust";
import { resolveIntensityTier } from "@/lib/motion/intensity";
import {
  createPauseController,
  type PauseController,
} from "@/lib/motion/pauseWhenHidden";

export interface AtmosphereProps {
  /** Intensity_Level 0..N; picks the token tier (design.md "Intensity mapping"). */
  intensity: number;
  /** The controller's reduced-motion flag; the media query is also honored. */
  reducedMotion: boolean;
  /** The current Challenge's personality, or `null` outside a Challenge. */
  personality: ChallengePersonality | null;
  /** N, the Challenge count. Defaults to the Challenge_Catalog length. */
  total?: number;
}

/** Media conditions for the ambient loop; together they cover every environment. */
export const ATMOSPHERE_CONDITIONS = {
  full: "(prefers-reduced-motion: no-preference)",
  reduce: "(prefers-reduced-motion: reduce)",
} as const;

/**
 * Full class names per palette tint, written out so Tailwind's scanner sees
 * every one.
 */
const PALETTE_BACKGROUND: Record<PaletteShiftToken, string> = {
  "bg-door": "bg-bg-door",
  "bg-whisper": "bg-bg-whisper",
  "bg-visitor": "bg-bg-visitor",
  "bg-warning": "bg-bg-warning",
  "bg-final": "bg-bg-final",
};

interface FogBlob {
  /** Size and resting position, as static Tailwind classes. */
  readonly placement: string;
  /** Far end of the drift; `scale` stays inside motionLimit 0.9–1.15. */
  readonly x: string;
  readonly y: string;
  readonly scale: number;
  /** Multiplier on `motionDuration.drift`, so the blobs never move in step. */
  readonly pace: number;
}

const FOG_BLOBS: readonly FogBlob[] = [
  {
    placement: "-left-1/4 top-[8%] size-[80vmax]",
    x: "10vw",
    y: "-4vh",
    scale: 1.1,
    pace: 1,
  },
  {
    placement: "-right-1/3 top-[35%] size-[70vmax]",
    x: "-8vw",
    y: "6vh",
    scale: 0.94,
    pace: 1.3,
  },
  {
    placement: "left-[10%] -bottom-1/3 size-[65vmax]",
    x: "6vw",
    y: "-8vh",
    scale: 1.06,
    pace: 0.8,
  },
];

/** Edge length of one grain tile, in CSS pixels. */
const GRAIN_TILE_PX = 160;

/**
 * Film grain: grayscale `feTurbulence` noise baked into a tiled data-URI
 * texture. A pure string, so it is safe to build at module scope.
 */
const GRAIN_TEXTURE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${GRAIN_TILE_PX}" height="${GRAIN_TILE_PX}">` +
    `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/>` +
    `<feColorMatrix type="saturate" values="0"/></filter>` +
    `<rect width="100%" height="100%" filter="url(#grain)"/></svg>`,
)}")`;

/** One transform-only drift loop for a fog blob, built paused. */
function buildDrift(blob: Element, drift: FogBlob): gsap.core.Timeline {
  return gsap
    .timeline({
      paused: true,
      repeat: -1,
      yoyo: true,
      defaults: { ease: motionEase.sink.gsap },
    })
    .to(blob, {
      x: drift.x,
      y: drift.y,
      scale: drift.scale,
      duration: (motionDuration.drift / 1000) * drift.pace,
    });
}

/**
 * The four fixed, decorative atmosphere layers behind all content (design.md
 * "Atmosphere layers"), over a background tint:
 *
 * - Backdrop: the personality's palette tint with the tier background laid
 *   over it at the tier's `tintDarken`, or the tier background itself when
 *   there is no personality. Each tier is strictly darker (Req 9.6).
 * - Fog: blurred blobs that drift by `x`, `y`, and `scale` only. Opacity is the
 *   tier's `fogOpacity`, swapped once per level and never tweened (Req 9.3).
 * - Dust: one canvas drawn by a single `gsap.ticker` callback; the mote count
 *   is the tier's `dustDensity`.
 * - Vignette: the `vignette` atmosphere gradient.
 * - Grain: a tiled noise texture at the grain opacity token (≤ 0.15, Req 13.5).
 *
 * Fog timelines and the dust ticker run only while their layer is on screen
 * and the tab is visible (Req 17.6, 17.7). Under reduced motion there is no
 * fog timeline and no ticker callback: fog and dust render statically at the
 * tier's opacity and density (Req 9.9). A reduced-motion change rebuilds the
 * layers in the new mode.
 *
 * Every layer is `aria-hidden` and holds nothing focusable (Req 15.10).
 */
export function Atmosphere({
  intensity,
  reducedMotion,
  personality,
  total = CHALLENGES.length,
}: AtmosphereProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLDivElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<DustField | null>(null);
  const tier = resolveIntensityTier(intensity, total);
  const densityRef = useRef(tier.dustDensity);
  const tintDarken = intensityTier[tier.index].tintDarken;

  // Builds the ambient loop. Rebuilt only on a reduced-motion change, so a
  // level change never restarts the drift or the dust.
  useGSAP(
    () => {
      const fog = fogRef.current;
      const canvas = dustRef.current;
      if (fog === null || canvas === null) return;
      const blobs = Array.from(fog.querySelectorAll("[data-fog-blob]"));
      const mm = gsap.matchMedia();
      mm.add(ATMOSPHERE_CONDITIONS, (context) => {
        const reduced = reducedMotion || context.conditions?.reduce === true;
        let field: DustField | null = null;
        let pauser: PauseController | null = null;
        const unregister: Array<() => void> = [];
        try {
          const dust = createDustField(canvas, {
            density: densityRef.current,
          });
          field = dust;
          fieldRef.current = dust;
          dust.render();
          if (!reduced) {
            const timelines = blobs.map((blob, index) =>
              buildDrift(blob, FOG_BLOBS[index % FOG_BLOBS.length]),
            );
            pauser = createPauseController();
            unregister.push(
              pauser.register(fog, {
                pause: () => {
                  for (const tl of timelines) tl.pause();
                },
                resume: () => {
                  for (const tl of timelines) tl.resume();
                },
              }),
              pauser.register(canvas, {
                pause: () => dust.stop(),
                resume: () => dust.start(),
              }),
            );
          }
        } catch {
          // Decorative only: a failed setup leaves the layers static.
        }
        return () => {
          for (const off of unregister) off();
          pauser?.dispose();
          field?.destroy();
          if (fieldRef.current === field) fieldRef.current = null;
        };
      });
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [reducedMotion] },
  );

  // A level change swaps the mote count once; motes already drifting stay put.
  useGSAP(
    () => {
      densityRef.current = tier.dustDensity;
      fieldRef.current?.setDensity(tier.dustDensity);
    },
    { scope: rootRef, dependencies: [tier.dustDensity] },
  );

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-atmosphere=""
      data-intensity-tier={tier.index}
      className="pointer-events-none"
    >
      <div
        aria-hidden="true"
        data-atmosphere-layer="backdrop"
        data-palette={personality?.paletteShift ?? "abyss"}
        className={`fixed inset-0 z-(--z-backdrop) ${
          personality === null
            ? ""
            : PALETTE_BACKGROUND[personality.paletteShift]
        }`}
        style={
          personality === null
            ? { backgroundColor: tier.background }
            : undefined
        }
      >
        {personality === null ? null : (
          <div
            data-atmosphere-darken=""
            className="absolute inset-0"
            style={{ backgroundColor: tier.background, opacity: tintDarken }}
          />
        )}
      </div>
      <div
        ref={fogRef}
        aria-hidden="true"
        data-atmosphere-layer="fog"
        className="fixed inset-0 z-(--z-fog) overflow-hidden"
        style={{ opacity: tier.fogOpacity }}
      >
        {FOG_BLOBS.map((blob) => (
          <div
            key={blob.placement}
            data-fog-blob=""
            className={`absolute rounded-full bg-(image:--gradient-fog-blob) blur-3xl ${blob.placement} ${
              reducedMotion ? "" : "will-change-transform"
            }`}
          />
        ))}
      </div>
      <canvas
        ref={dustRef}
        aria-hidden="true"
        data-atmosphere-layer="dust"
        data-dust-density={tier.dustDensity}
        className="fixed inset-0 z-(--z-dust) block size-full"
      />
      <div
        aria-hidden="true"
        data-atmosphere-layer="vignette"
        className="fixed inset-0 z-(--z-vignette) bg-(image:--gradient-vignette)"
      />
      <div
        aria-hidden="true"
        data-atmosphere-layer="grain"
        className="fixed inset-0 z-(--z-grain) bg-repeat"
        style={{
          backgroundImage: GRAIN_TEXTURE,
          opacity: atmosphereOpacity.grain,
        }}
      />
    </div>
  );
}
