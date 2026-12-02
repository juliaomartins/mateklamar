/**
 * Scare_Variant `entity-whisper`: an entity appears with a short horror sound
 * (design.md "The five variants plus fallback", item 5).
 *
 * A gaunt, too-tall figure in a ragged shroud stands in low fog. It fades up
 * out of the mist and lifts slightly, as if standing up out of it, while thin
 * breath trails curl from its open mouth. The whisper stinger is requested on
 * the timeline's first tick, so the sound and the first frame land together.
 * The only motion is a subtle `y` float of the figure, the breath trails, and
 * the fog, all transform tweens with non-overshooting token eases.
 *
 * ## Intensity (Req 9.10)
 *
 * `entityWhisperDurationMs` sets the main-sequence length (full 1800–2800 ms,
 * reduced 600–900 ms) and `whisperLayers` sets how many breath trails curl
 * from the mouth (1–4). The same count is the whisper layering the
 * Audio_Manager may use for this variant's cue; this module creates no audio
 * nodes and only requests the cue by id. Both functions are pure,
 * non-decreasing in the level, and strictly greater at N − 1 than at 0.
 *
 * ## Light (design.md "Flash-safety model")
 *
 * The art wrapper is the toolkit's `lumaTarget`, so its opacity follows the
 * track: one slow rise as the figure emerges, a hold, and one fall as it
 * recedes, which is a single Flash at most. In full motion the figure's own
 * opacity follows a monotone mapping of the same track, so the composite
 * light still moves only in the track's direction. Everything else is a `y`
 * transform, which moves light but adds none. The track's luminance is the
 * full-coverage value; the real art is mostly dark, so it only lights less.
 * Saturated red is two pinpoint pupils, declared at 2% of the viewport.
 *
 * ## Reduced motion (Req 8.3)
 *
 * The same figure, trails, and fog, at rest, revealed by opacity only: the
 * wrapper follows the reduced track and the figure fades in with
 * `reducedReveal` during the track's rising run. No transform is tweened.
 *
 * The art is original: an invented figure, with no reference to any real
 * folklore figure or practice.
 */
import gsap from "gsap";
import { CHALLENGES } from "@/lib/content/challenges";
import { atmosphereGradient, color, motionEase } from "@/lib/design/tokens";
import type { LuminanceKeyframe } from "@/lib/safety/luminance";
import { registerScareVariant } from "@/lib/scare/registry";
import type {
  ScareContext,
  ScareHandle,
  ScareVariant,
} from "@/lib/scare/types";
import {
  bindLuminance,
  buildScareTimeline,
  clampTrack,
  createSvgRoot,
  reducedReveal,
  resolveReducedMotion,
  scaleByIntensity,
  svg,
  type ScareTimeline,
} from "@/lib/scare/variants/toolkit";

export const ENTITY_WHISPER_ID = "entity-whisper";

/** N, the number of Challenges; the highest Intensity_Level. */
const INTENSITY_TOTAL = CHALLENGES.length;

/* -------------------------------------------------------------------------- */
/* Intensity-scaled parameters (Req 9.10, Property 9)                         */
/* -------------------------------------------------------------------------- */

/** Bounds of the intensity-scaled parameters. */
export const ENTITY_WHISPER_BOUNDS = {
  durationMs: {
    full: { min: 1800, max: 2800 },
    reduced: { min: 600, max: 900 },
  },
  whisperLayers: { min: 1, max: 4 },
} as const;

/**
 * Main-sequence length in ms at `intensity` for the given motion mode. Stays
 * inside the mode's bounds (full 1200–3000 ms, reduced 300–1000 ms).
 */
export function entityWhisperDurationMs(
  intensity: number,
  reducedMotion: boolean,
  total: number = INTENSITY_TOTAL,
): number {
  const { min, max } = reducedMotion
    ? ENTITY_WHISPER_BOUNDS.durationMs.reduced
    : ENTITY_WHISPER_BOUNDS.durationMs.full;
  return scaleByIntensity(intensity, total, min, max);
}

/**
 * Number of whisper layers at `intensity`: the breath trails drawn from the
 * mouth, and the layering of this variant's whisper cue. A whole number;
 * rounding a non-decreasing value keeps it non-decreasing.
 */
export function whisperLayers(
  intensity: number,
  total: number = INTENSITY_TOTAL,
): number {
  const { min, max } = ENTITY_WHISPER_BOUNDS.whisperLayers;
  return Math.round(scaleByIntensity(intensity, total, min, max));
}

/* -------------------------------------------------------------------------- */
/* Luminance track (pure)                                                     */
/* -------------------------------------------------------------------------- */

/** Area-weighted viewport luminance at each beat. */
const LUMA = {
  dark: 0,
  /** The fog alone, before the figure shows. */
  mist: 0.04,
  /** The figure fully up out of the fog. */
  peak: 0.22,
  /** The figure sinking back as the sequence ends. */
  recede: 0.08,
} as const;

/** Declared saturated-red share: the two pupils, rounded well up. */
const RED_FRACTION = 0.02;

/**
 * Track shape as fractions of the sequence: `[time, luminance]`.
 * Full: one rise (60% of ≥ 1800 ms = 1080 ms), a hold, and one fall
 * (20%, ≥ 360 ms). Both runs exceed 334 ms, so `clampTrack` leaves the times
 * unchanged.
 */
const FULL_SHAPE = [
  [0, LUMA.dark],
  [0.15, LUMA.mist],
  [0.6, LUMA.peak],
  [0.8, LUMA.peak],
  [1, LUMA.recede],
] as const;

/** Reduced: one reveal (70% of ≥ 600 ms = 420 ms), then a hold. */
const REDUCED_SHAPE = [
  [0, LUMA.dark],
  [0.7, LUMA.peak],
  [1, LUMA.peak],
] as const;

/** Fraction of the sequence at which the figure is fully up. */
const RISE_END = 0.6;
/** Reduced: fraction of the sequence the figure's reveal takes. */
const REDUCED_REVEAL = 0.7;

/** The luminance track that drives the art wrapper's opacity. */
export function entityWhisperTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  const durationMs = entityWhisperDurationMs(intensity, reducedMotion);
  const shape = reducedMotion ? REDUCED_SHAPE : FULL_SHAPE;
  return clampTrack(
    shape.map(([at, luminance]) => ({
      t: at * durationMs,
      luminance,
      redFraction: RED_FRACTION,
    })),
  );
}

/**
 * Figure opacity for a track luminance: 0 up to the fog-only level, 1 at the
 * peak. Monotone, so the figure's light follows the track's direction.
 */
function figureVars(luminance: number): gsap.TweenVars {
  return {
    opacity: gsap.utils.clamp(
      0,
      1,
      gsap.utils.mapRange(LUMA.mist, LUMA.peak, 0, 1, luminance),
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Motion amounts                                                             */
/* -------------------------------------------------------------------------- */

/** Vertical travel in px: the rise out of the fog, then the slow float up. */
export const ENTITY_MOTION_PX = {
  rise: 24,
  float: 8,
  wispFrom: 6,
  wispTo: -10,
  fogLift: 14,
} as const;

/** Share of the sequence over which the breath trails are staggered. */
const WISP_STAGGER = 0.1;
const WISP_START = 0.15;
const WISP_SPAN = 0.7;

const seconds = (ms: number) => ms / 1000;

/* -------------------------------------------------------------------------- */
/* Art (built at play time)                                                   */
/* -------------------------------------------------------------------------- */

const VIEWBOX = "0 0 400 400";
const MIRROR = "matrix(-1 0 0 1 400 0)";

const HEAD =
  "M200 62C222 62 234 84 233 112C232 140 220 160 200 166C180 160 168 140 167 112C166 84 178 62 200 62Z";
const SHROUD =
  "M188 164C186 178 184 186 176 194C150 204 138 222 134 250C128 300 126 350 120 400L280 400C274 350 272 300 266 250C262 222 250 204 224 194C216 186 214 178 212 164Z";
const RIBS =
  "M176 236C188 242 212 242 224 236M172 256C186 264 214 264 228 256M170 276C186 284 214 284 230 276";
const HEM =
  "M126 372L118 400M146 378L140 400M170 374L166 400M230 374L234 400M254 378L260 400M274 372L282 400";
/** The left arm, hanging past the hips, with long splayed fingers. */
const ARM =
  "M146 212C134 252 128 296 126 338M126 338C120 356 112 370 106 384M126 338C124 358 120 374 118 390M126 338C130 356 132 370 132 386";

const OUTLINE = {
  "stroke-linejoin": "round",
  "stroke-linecap": "round",
  "vector-effect": "non-scaling-stroke",
} as const;

const MOUTH = { cx: 200, cy: 146 } as const;

interface EntityArt {
  readonly wrapper: HTMLElement;
  readonly figure: HTMLElement;
  readonly wisps: SVGPathElement[];
  readonly fog: HTMLElement[];
}

function layer(
  parent: Element,
  name: string,
  style: Partial<CSSStyleDeclaration> = {},
): HTMLDivElement {
  const element = parent.ownerDocument.createElement("div");
  element.setAttribute("aria-hidden", "true");
  element.dataset.entityWhisper = name;
  Object.assign(element.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    ...style,
  });
  parent.append(element);
  return element;
}

/** One breath trail curling out of the mouth; layers alternate sides and widen. */
function wispPath(index: number): string {
  const side = index % 2 === 0 ? 1 : -1;
  const reach = 40 + index * 14;
  const lift = 10 + index * 8;
  const x = (offset: number) => MOUTH.cx + side * offset;
  return (
    `M${x(6)} ${MOUTH.cy}` +
    `C${x(reach * 0.5)} ${MOUTH.cy - lift} ${x(reach * 0.8)} ${MOUTH.cy - lift * 1.6}` +
    ` ${x(reach)} ${MOUTH.cy - lift * 1.2}`
  );
}

function drawFigure(parent: Element, layers: number): SVGPathElement[] {
  const eye = (cx: number) => [
    svg("ellipse", {
      cx,
      cy: 112,
      rx: 8,
      ry: 11,
      fill: color.abyss,
      stroke: color.ashDim,
      "stroke-width": 1,
    }),
    svg("circle", { cx, cy: 114, r: 2, fill: color.blood }),
  ];
  const wisps = Array.from({ length: layers }, (_, index) =>
    svg("path", {
      d: wispPath(index),
      fill: "none",
      stroke: color.ash,
      "stroke-width": 1,
      "stroke-opacity": 0.5 - index * 0.08,
      "data-part": "wisp",
      ...OUTLINE,
    }),
  );
  createSvgRoot(parent, VIEWBOX).append(
    svg("path", {
      d: SHROUD,
      fill: color.abyss,
      stroke: color.ash,
      "stroke-width": 1.2,
      ...OUTLINE,
    }),
    svg("path", {
      d: `${RIBS}${HEM}`,
      fill: "none",
      stroke: color.ashDim,
      "stroke-width": 0.8,
      ...OUTLINE,
    }),
    svg("path", {
      d: ARM,
      fill: "none",
      stroke: color.bone,
      "stroke-width": 1.4,
      ...OUTLINE,
    }),
    svg("path", {
      d: ARM,
      transform: MIRROR,
      fill: "none",
      stroke: color.bone,
      "stroke-width": 1.4,
      ...OUTLINE,
    }),
    svg("path", {
      d: HEAD,
      fill: color.abyss,
      stroke: color.ash,
      "stroke-width": 1.4,
      ...OUTLINE,
    }),
    ...eye(186),
    ...eye(214),
    svg("ellipse", {
      cx: MOUTH.cx,
      cy: MOUTH.cy,
      rx: 5,
      ry: 10,
      fill: color.abyss,
      stroke: color.ashDim,
      "stroke-width": 1,
    }),
    ...wisps,
  );
  return wisps;
}

/** Builds the scene, back to front: figure, two fog banks, vignette. */
function buildArt(root: HTMLElement, layers: number): EntityArt {
  const wrapper = layer(root, "art", {
    overflow: "hidden",
    backgroundColor: color.abyss,
    opacity: "0",
  });
  wrapper.dataset.scareArt = ENTITY_WHISPER_ID;
  const figure = layer(wrapper, "figure");
  const wisps = drawFigure(figure, layers);
  const fog = [
    layer(wrapper, "fog", {
      inset: "auto -20% -12% -20%",
      height: "55%",
      backgroundImage: atmosphereGradient.fogBlob,
    }),
    layer(wrapper, "fog", {
      inset: "auto -35% -20% 5%",
      height: "45%",
      backgroundImage: atmosphereGradient.fogBlob,
    }),
  ];
  layer(wrapper, "vignette", { backgroundImage: atmosphereGradient.vignette });
  return { wrapper, figure, wisps, fog };
}

/* -------------------------------------------------------------------------- */
/* Choreography                                                               */
/* -------------------------------------------------------------------------- */

function addFullMotion(
  tl: gsap.core.Timeline,
  art: EntityArt,
  track: readonly LuminanceKeyframe[],
  durationMs: number,
): void {
  const total = seconds(durationMs);
  const at = (fraction: number) => fraction * total;

  // The figure's own opacity follows the track, so it fades up from the fog.
  bindLuminance(tl, art.figure, track, figureVars);

  // It lifts out of the mist, then keeps floating up a little.
  tl.fromTo(
    art.figure,
    { y: ENTITY_MOTION_PX.rise },
    {
      y: 0,
      duration: at(RISE_END),
      ease: motionEase.emerge.gsap,
      immediateRender: true,
    },
    0,
  );
  tl.to(
    art.figure,
    {
      y: -ENTITY_MOTION_PX.float,
      duration: total - at(RISE_END),
      ease: motionEase.sink.gsap,
    },
    at(RISE_END),
  );

  // Breath trails drift upward one after another.
  tl.fromTo(
    art.wisps,
    { y: ENTITY_MOTION_PX.wispFrom },
    {
      y: ENTITY_MOTION_PX.wispTo,
      duration: at(WISP_SPAN),
      ease: motionEase.sink.gsap,
      stagger: { amount: at(WISP_STAGGER) },
      immediateRender: true,
    },
    at(WISP_START),
  );

  // The fog banks rise slowly at different rates.
  art.fog.forEach((bank, index) => {
    tl.fromTo(
      bank,
      { y: 0 },
      {
        y: -ENTITY_MOTION_PX.fogLift * (index + 1),
        duration: total,
        ease: motionEase.sink.gsap,
      },
      0,
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

/** The handle `play()` returns; the timeline is exposed for tests. */
export interface EntityWhisperHandle extends ScareHandle {
  readonly timeline: gsap.core.Timeline;
  readonly reduced: boolean;
  readonly durationMs: number;
}

function play(ctx: ScareContext): EntityWhisperHandle {
  // Resolve the mode first so the track matches the branch the toolkit builds.
  const reduced = resolveReducedMotion(ctx.reducedMotion);
  const durationMs = entityWhisperDurationMs(ctx.intensity, reduced);
  const art = buildArt(ctx.root, whisperLayers(ctx.intensity));

  let scare: ScareTimeline;
  try {
    scare = buildScareTimeline(
      ctx.root,
      entityWhisperTrack(ctx.intensity, reduced),
      {
        variantId: ENTITY_WHISPER_ID,
        requestCue: (id) => {
          if (ctx.soundEnabled) ctx.requestCue(id);
        },
        onComplete: () => ctx.onMainSequenceEnd(),
        reducedMotion: reduced,
        lumaTarget: art.wrapper,
        full: (tl, { track }) => addFullMotion(tl, art, track, durationMs),
        reduced: (tl) => {
          reducedReveal(tl, art.figure, durationMs * REDUCED_REVEAL);
        },
      },
    );
  } catch (error) {
    art.wrapper.remove();
    throw error;
  }

  let stopped = false;
  return {
    timeline: scare.timeline,
    reduced: scare.reduced,
    durationMs: scare.durationMs,
    stop() {
      if (stopped) return;
      stopped = true;
      scare.stop();
      art.wrapper.remove();
    },
  };
}

let assetsReady = false;

export const entityWhisper = {
  id: ENTITY_WHISPER_ID,
  /** The art is path data drawn at play time, so there is nothing to fetch. */
  prepare(): Promise<void> {
    assetsReady = true;
    return Promise.resolve();
  },
  get assetsReady() {
    return assetsReady;
  },
  play,
  luminanceTrack: entityWhisperTrack,
} satisfies ScareVariant;

registerScareVariant(entityWhisper);
