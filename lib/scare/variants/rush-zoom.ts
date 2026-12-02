/**
 * Scare_Variant `rush-zoom`: a rapid, camera-like zoom (design.md "The five
 * variants plus fallback", item 3).
 *
 * A gaunt figure waits in a far doorway at the end of a corridor, then rushes
 * at the viewer and stops with its face filling the frame, long fingers
 * reaching in from the bottom edges. The rush is one monotone `scale` tween
 * with an accelerating ease, plus a blur that clears as the figure arrives:
 * no shake, no oscillation, so nothing strobes.
 *
 * Light (Property 7): the authored track rises once (the figure emerges as it
 * nears), holds, and falls once, which is a single Flash. The track drives
 * two layers through the toolkit: a fog haze in front of the figure (the
 * `lumaTarget`) and the figure's own opacity (a monotone mapping of the same
 * track). Every other change is a transform or a blur, which add no light.
 * Saturated red is two pinpoint eyes and the ember glow, declared at 4% of the
 * viewport.
 *
 * Intensity (Req 9.10): `rushZoomDistance` sets how far away the figure
 * starts (its starting scale is `1 / distance`), and `rushStingerGain` is the
 * stinger gain the Audio_Manager uses for this variant's cue. Both are pure,
 * non-decreasing in the level, and strictly greater at N − 1 than at 0. This
 * module creates no audio nodes; it only requests the cue by id.
 *
 * Reduced motion (Req 8.3): the same figure at its near position, revealed by
 * opacity only in 700 ms, with no transform or blur tween.
 *
 * The art is original: an invented figure, corridor, and hands, with no
 * reference to any real folklore figure or practice.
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

export const RUSH_ZOOM_ID = "rush-zoom";

/** N, the number of Challenges; the highest Intensity_Level. */
const INTENSITY_TOTAL = CHALLENGES.length;

/* -------------------------------------------------------------------------- */
/* Intensity-scaled parameters (Req 9.10, Property 9)                         */
/* -------------------------------------------------------------------------- */

/** How many times smaller than its near size the figure starts. */
export const ZOOM_DISTANCE_RANGE = { min: 5, max: 10 } as const;

/** Stinger gain handed to the Audio_Manager for this variant, 0..1. */
export const STINGER_GAIN_RANGE = { min: 0.55, max: 0.9 } as const;

/**
 * Zoom distance at `intensity`: the figure starts at scale `1 / distance` and
 * rushes to scale 1. A larger distance is a longer, faster rush.
 */
export function rushZoomDistance(
  intensity: number,
  total: number = INTENSITY_TOTAL,
): number {
  return scaleByIntensity(
    intensity,
    total,
    ZOOM_DISTANCE_RANGE.min,
    ZOOM_DISTANCE_RANGE.max,
  );
}

/** Stinger gain at `intensity`, for the Audio_Manager's `rush-zoom` cue. */
export function rushStingerGain(
  intensity: number,
  total: number = INTENSITY_TOTAL,
): number {
  return scaleByIntensity(
    intensity,
    total,
    STINGER_GAIN_RANGE.min,
    STINGER_GAIN_RANGE.max,
  );
}

/* -------------------------------------------------------------------------- */
/* Choreography and light                                                     */
/* -------------------------------------------------------------------------- */

/** Full-motion beats, in ms from the start of the main sequence. */
const FULL_MS = {
  /** The figure hangs in the far doorway until here. */
  rushStart: 400,
  /** The figure arrives at its near position. */
  arrive: 1300,
  /** A slow final push ends here. */
  lingerEnd: 1900,
  /** Light falls back; the main sequence ends. */
  end: 2500,
} as const;

/** Reduced-motion beats, in ms. */
const REDUCED_MS = { reveal: 700, end: 900 } as const;

/** Area-weighted viewport luminance at each beat. */
const LUMA = {
  /** The stage's static scrim background. */
  floor: 0.006,
  /** The figure, dim and far, in the doorway. */
  far: 0.02,
  /** The figure up close with the haze lit. */
  near: 0.15,
} as const;

/** Declared saturated-red share: the eyes plus the ember glow, rounded up. */
const RED_FRACTION = 0.04;

/** Accelerating ease for the rush: slow far away, fast at arrival. */
const RUSH_EASE = "expo.in";
/** Scale reached by the slow push after arrival. */
const NEAR_PUSH = 1.04;
/** Scale reached by the corridor as the camera lurches forward. */
const CORRIDOR_PUSH = 1.12;
/** Blur on the distant figure; clears as it arrives. */
const FAR_BLUR = "blur(3px)";
const NEAR_BLUR = "blur(0px)";

const seconds = (ms: number) => ms / 1000;

function rawTrack(reducedMotion: boolean): LuminanceKeyframe[] {
  const k = (t: number, luminance: number): LuminanceKeyframe => ({
    t,
    luminance,
    redFraction: RED_FRACTION,
  });
  if (reducedMotion) {
    return [
      k(0, LUMA.floor),
      k(REDUCED_MS.reveal, LUMA.near),
      k(REDUCED_MS.end, LUMA.near),
    ];
  }
  return [
    k(0, LUMA.floor),
    k(FULL_MS.rushStart, LUMA.far),
    k(FULL_MS.arrive, LUMA.near),
    k(FULL_MS.lingerEnd, LUMA.near),
    k(FULL_MS.end, LUMA.far),
  ];
}

/**
 * The light track. It does not vary with intensity: intensity scales the zoom
 * distance and the stinger gain, never the light.
 */
function luminanceTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  return clampTrack(rawTrack(reducedMotion));
}

/**
 * Figure opacity for a track luminance: 0 at the floor, 1 from `LUMA.near`
 * up. The square root lifts the distant figure out of the dark early. The
 * mapping is monotone, so the figure's light follows the track's direction.
 */
function figureVars(luminance: number): gsap.TweenVars {
  const share = gsap.utils.clamp(
    0,
    1,
    gsap.utils.mapRange(LUMA.floor, LUMA.near, 0, 1, luminance),
  );
  return { opacity: Math.sqrt(share) };
}

/* -------------------------------------------------------------------------- */
/* Art                                                                        */
/* -------------------------------------------------------------------------- */

const VIEWBOX = "0 0 400 400";

/** Corridor edges converging on a far doorway at the vanishing point. */
const CORRIDOR =
  "M0 0L168 160M400 0L232 160M0 400L168 248M400 400L232 248M168 160H232V248H168Z";
const BODY =
  "M28 400C58 334 122 304 166 292C174 274 176 262 174 250L226 250C224 262 226 274 234 292C278 304 342 334 372 400Z";
const HEAD =
  "M200 56C240 56 264 98 263 152C262 204 238 248 200 260C162 248 138 204 137 152C136 98 160 56 200 56Z";
const CHEEKS =
  "M160 182C168 204 178 216 186 222M240 182C232 204 222 216 214 222";
const FINGERS =
  "M46 400C56 352 68 320 90 292M74 400C80 354 94 322 114 300M102 400C106 362 118 334 136 314M130 400C132 372 140 350 152 334" +
  "M354 400C344 352 332 320 310 292M326 400C320 354 306 322 286 300M298 400C294 362 282 334 264 314M270 400C268 372 260 350 248 334";

const OUTLINE = {
  "stroke-linejoin": "round",
  "stroke-linecap": "round",
  "vector-effect": "non-scaling-stroke",
} as const;

interface Stage {
  readonly stage: HTMLElement;
  readonly corridor: HTMLElement;
  readonly figure: HTMLElement;
  readonly haze: HTMLElement;
}

function layer(
  parent: Element,
  name: string,
  style: Partial<CSSStyleDeclaration> = {},
): HTMLDivElement {
  const element = parent.ownerDocument.createElement("div");
  element.setAttribute("aria-hidden", "true");
  element.dataset.rushZoom = name;
  Object.assign(element.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    ...style,
  });
  parent.append(element);
  return element;
}

function drawCorridor(parent: Element): void {
  createSvgRoot(parent, VIEWBOX).append(
    svg("path", {
      d: CORRIDOR,
      fill: "none",
      stroke: color.ashDim,
      "stroke-width": 0.8,
      "stroke-opacity": 0.5,
      ...OUTLINE,
    }),
  );
}

function drawFigure(parent: Element): void {
  const head = svg(
    "g",
    { transform: "rotate(-4 200 160)" },
    svg("path", {
      d: HEAD,
      fill: color.abyss,
      stroke: color.ash,
      "stroke-width": 1.4,
      ...OUTLINE,
    }),
    svg("ellipse", {
      cx: 176,
      cy: 150,
      rx: 16,
      ry: 9,
      fill: color.abyss,
      stroke: color.ashDim,
      "stroke-width": 1,
    }),
    svg("ellipse", {
      cx: 224,
      cy: 150,
      rx: 16,
      ry: 9,
      fill: color.abyss,
      stroke: color.ashDim,
      "stroke-width": 1,
    }),
    svg("circle", { cx: 177, cy: 151, r: 2.6, fill: color.blood }),
    svg("circle", { cx: 223, cy: 151, r: 2.6, fill: color.blood }),
    svg("path", {
      d: CHEEKS,
      fill: "none",
      stroke: color.ashDim,
      "stroke-width": 1,
      ...OUTLINE,
    }),
    svg("ellipse", {
      cx: 200,
      cy: 226,
      rx: 7,
      ry: 15,
      fill: color.abyss,
      stroke: color.ashDim,
      "stroke-width": 1,
    }),
  );
  createSvgRoot(parent, VIEWBOX).append(
    svg("path", {
      d: BODY,
      fill: color.abyss,
      stroke: color.ash,
      "stroke-width": 1.2,
      ...OUTLINE,
    }),
    head,
    svg("path", {
      d: FINGERS,
      fill: "none",
      stroke: color.bone,
      "stroke-width": 1.6,
      ...OUTLINE,
    }),
  );
}

/** Builds the scene, back to front: corridor, figure, vignette, haze. */
function buildStage(root: Element): Stage {
  const stage = layer(root, "stage", {
    overflow: "hidden",
    backgroundColor: color.scrim,
    backgroundImage: atmosphereGradient.emberGlow,
  });
  const corridor = layer(stage, "corridor", { transformOrigin: "50% 50%" });
  drawCorridor(corridor);
  const figure = layer(stage, "figure", {
    transformOrigin: "50% 50%",
    opacity: "0",
  });
  drawFigure(figure);
  layer(stage, "vignette", { backgroundImage: atmosphereGradient.vignette });
  const haze = layer(stage, "haze", {
    backgroundImage: atmosphereGradient.fogBlob,
    opacity: "0",
  });
  return { stage, corridor, figure, haze };
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

/** The handle `play()` returns; the timeline is exposed for tests. */
export interface RushZoomHandle extends ScareHandle {
  readonly timeline: gsap.core.Timeline;
  readonly reduced: boolean;
  readonly durationMs: number;
}

function play(ctx: ScareContext): RushZoomHandle {
  // Resolve the mode first so the track matches the branch the toolkit builds.
  const reduced = resolveReducedMotion(ctx.reducedMotion);
  const parts = buildStage(ctx.root);
  const farScale = 1 / rushZoomDistance(ctx.intensity);

  let scare: ScareTimeline;
  try {
    scare = buildScareTimeline(
      ctx.root,
      luminanceTrack(ctx.intensity, reduced),
      {
        variantId: RUSH_ZOOM_ID,
        requestCue: (id) => {
          if (ctx.soundEnabled) ctx.requestCue(id);
        },
        onComplete: () => ctx.onMainSequenceEnd(),
        reducedMotion: reduced,
        lumaTarget: parts.haze,
        full: (tl, { track }) => {
          bindLuminance(tl, parts.figure, track, figureVars);
          const rushStart = seconds(FULL_MS.rushStart);
          const rush = seconds(FULL_MS.arrive - FULL_MS.rushStart);
          tl.fromTo(
            parts.corridor,
            { scale: 1 },
            {
              scale: CORRIDOR_PUSH,
              duration: rush,
              ease: motionEase.sink.gsap,
            },
            rushStart,
          );
          tl.fromTo(
            parts.figure,
            { scale: farScale, filter: FAR_BLUR },
            {
              scale: 1,
              filter: NEAR_BLUR,
              duration: rush,
              ease: RUSH_EASE,
              immediateRender: true,
            },
            rushStart,
          );
          tl.to(
            parts.figure,
            {
              scale: NEAR_PUSH,
              duration: seconds(FULL_MS.lingerEnd - FULL_MS.arrive),
              ease: motionEase.emerge.gsap,
            },
            seconds(FULL_MS.arrive),
          );
        },
        reduced: (tl) => {
          reducedReveal(tl, parts.figure, REDUCED_MS.reveal);
        },
      },
    );
  } catch (error) {
    parts.stage.remove();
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
      parts.stage.remove();
    },
  };
}

let assetsReady = false;

export const rushZoom = {
  id: RUSH_ZOOM_ID,
  /** The art is built at play time, so there is nothing to fetch. */
  prepare(): Promise<void> {
    assetsReady = true;
    return Promise.resolve();
  },
  get assetsReady() {
    return assetsReady;
  },
  play,
  luminanceTrack,
} satisfies ScareVariant;

registerScareVariant(rushZoom);
