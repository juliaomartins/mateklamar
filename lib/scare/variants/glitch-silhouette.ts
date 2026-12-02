/**
 * `glitch-silhouette`: a broken signal tears across the dark, three
 * channel-split copies of a crouched creature drift apart in ash, blood, and
 * black, then snap together into one silhouette backlit in bone with two
 * pinpoint eyes (design.md "The five variants plus fallback", item 2).
 *
 * ## Drawing
 *
 * One `<canvas>` covers the overlay. A single `gsap.ticker` callback repaints
 * it while the main sequence runs: the three copies are composed into an
 * offscreen buffer, then the buffer is copied onto a bone field in horizontal
 * bands, each band shifted by its own tear offset. The timeline only tweens a
 * plain `{ split, tear }` object and the canvas `scale`; the ticker reads that
 * object. The callback is removed when the sequence ends or `stop()` runs.
 *
 * ## Light (toolkit contract, rule 3)
 *
 * The canvas is the toolkit's `lumaTarget`, so its opacity follows the
 * luminance track. Its content is a full bone field minus the dark figure, so
 * the rendered light is at most the track's value. Tearing shifts rows of the
 * figure sideways without changing its area, and the channel split only
 * swaps bone pixels for darker ash or blood fringe, bounded below 0.1 of
 * luminance, so neither adds a change the analyzer would count.
 *
 * ## Intensity (Req 9.10)
 *
 * The scaled parameter is the distortion amount, `glitchDistortion(level)`,
 * which multiplies both the split width and the tear offsets. Displacement is
 * bounded by `GLITCH_LIMITS` at every level. The track's `redFraction` is the
 * honest upper bound of the blood fringe for that distortion.
 *
 * ## Reduced motion (Req 8.3)
 *
 * The same silhouette is painted once, already converged, with no tearing
 * and no ticker. The only tween is the track bound to the canvas opacity: an
 * opacity-only reveal of 900 ms.
 */
import gsap from "gsap";
import { CHALLENGES } from "@/lib/content/challenges";
import { color, motionDuration, motionEase } from "@/lib/design/tokens";
import { registerScareVariant } from "@/lib/scare/registry";
import type {
  Rng,
  ScareContext,
  ScareHandle,
  ScareVariant,
} from "@/lib/scare/types";
import {
  MAX_RED_FRACTION,
  type LuminanceKeyframe,
} from "@/lib/safety/luminance";
import {
  buildScareTimeline,
  clampTrack,
  resolveReducedMotion,
  scaleByIntensity,
} from "@/lib/scare/variants/toolkit";

export const GLITCH_SILHOUETTE_ID = "glitch-silhouette";

/** N, the Challenge count, for intensity mapping. */
const TOTAL = CHALLENGES.length;

/* -------------------------------------------------------------------------- */
/* Limits and scaling                                                         */
/* -------------------------------------------------------------------------- */

/** Distortion amount at level 0 and at level N − 1 and above. */
export const GLITCH_DISTORTION_BOUNDS = { min: 0.4, max: 1 } as const;

/**
 * Displacement bounds, as fractions of the canvas width. No band moves
 * further than `maxSliceFraction`, and no channel copy further than
 * `maxSplitFraction`, at any intensity.
 */
export const GLITCH_LIMITS = {
  maxSliceFraction: 0.06,
  maxSplitFraction: 0.035,
} as const;

/** Number of horizontal bands the frame is torn into. */
export const SLICE_BANDS = 28;

/** Share of bands torn per frame at full tear. */
const TEAR_CHANCE = 0.45;
/** Per-frame split jitter keeps the fringe alive without growing past the bound. */
const SPLIT_JITTER_MIN = 0.7;
/** Tear amount of the single aftershock once the figure has converged. */
const AFTERSHOCK_TEAR = 0.35;
/** Slow camera push while the copies converge; never below 1 so the edges stay covered. */
const PUSH_SCALE = 1.04;

/** Figure placement: at most this share of the viewport height and width. */
const FIGURE_HEIGHT_FRACTION = 0.6;
const FIGURE_WIDTH_FRACTION = 0.8;
/** Where the figure's feet rest, as a share of the height. */
const GROUND_FRACTION = 0.88;
/** Most separate spans any one row of the figure crosses (two arms, two legs). */
const ROW_SPANS = 4;

/**
 * The distortion amount for an Intensity_Level: non-decreasing, 0.4 at level
 * 0 and 1 at level N − 1 and above (Req 9.10, Property 9).
 */
export function glitchDistortion(level: number): number {
  return scaleByIntensity(
    level,
    TOTAL,
    GLITCH_DISTORTION_BOUNDS.min,
    GLITCH_DISTORTION_BOUNDS.max,
  );
}

function unit(value: number): number {
  return Number.isFinite(value) ? gsap.utils.clamp(0, 1, value) : 0;
}

/**
 * Upper bound on the viewport share covered by the blood copy's fringe. The
 * fringe of a copy shifted by `d` is at most `d` wide on every span of every
 * row, so its area is at most spans × split width × figure height, scaled by
 * the push. Capped at the 25% limit (Req 8.2).
 */
export function redFringeFraction(distortion: number): number {
  const bound =
    ROW_SPANS *
    GLITCH_LIMITS.maxSplitFraction *
    unit(distortion) *
    FIGURE_HEIGHT_FRACTION *
    PUSH_SCALE ** 2;
  return Math.min(MAX_RED_FRACTION, bound);
}

/* -------------------------------------------------------------------------- */
/* Luminance track                                                            */
/* -------------------------------------------------------------------------- */

/** Main-sequence beats, in ms. */
const PHASE = {
  /** Signal flickers in; the copies are torn and apart. */
  tearEnd: 800,
  /** The three copies have become one figure. */
  converged: 1700,
  /** One last tear across the converged figure. */
  aftershock: 2000,
  /** The push ends and the light starts to sink. */
  holdEnd: 2400,
  end: 2800,
} as const;

/** `[t ms, luminance]`. One rise and one fall: a single Flash at most. */
const FULL_LUMA: readonly (readonly [number, number])[] = [
  [0, 0],
  [400, 0.08],
  [PHASE.tearEnd, 0.05],
  [1200, 0.16],
  [PHASE.converged, 0.22],
  [PHASE.holdEnd, 0.22],
  [PHASE.end, 0.02],
];

/** Opacity-only reveal of the converged figure, 900 ms. */
const REDUCED_LUMA: readonly (readonly [number, number])[] = [
  [0, 0],
  [500, 0.2],
  [900, 0.2],
];

function luminanceTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  if (reducedMotion) {
    return clampTrack(
      REDUCED_LUMA.map(([t, luminance]) => ({ t, luminance, redFraction: 0 })),
    );
  }
  const red = redFringeFraction(glitchDistortion(intensity));
  return clampTrack(
    FULL_LUMA.map(([t, luminance]) => ({
      t,
      luminance,
      redFraction: t < PHASE.converged ? red : 0,
    })),
  );
}

/* -------------------------------------------------------------------------- */
/* Glitch offsets (pure)                                                      */
/* -------------------------------------------------------------------------- */

/** What the timeline tweens and the ticker reads; both 0..1. */
export interface GlitchFrame {
  /** How far apart the three channel copies are. */
  split: number;
  /** How hard the frame is torn into shifted bands. */
  tear: number;
}

export interface GlitchOffsets {
  /** Horizontal distance of the ash and blood copies from the black one, px. */
  readonly split: number;
  /** Horizontal shift of each band, px. */
  readonly slices: readonly number[];
}

/**
 * The displacement for one painted frame. Pure given `rng`: the split lies in
 * `[0, maxSplitFraction × width]` and every slice in
 * `[−maxSliceFraction × width, maxSliceFraction × width]`, for any inputs.
 */
export function glitchOffsets(
  frame: GlitchFrame,
  distortion: number,
  width: number,
  rng: Rng,
  bands: number = SLICE_BANDS,
): GlitchOffsets {
  const amount = unit(distortion);
  const w = Number.isFinite(width) ? Math.max(0, width) : 0;
  const splitMax = GLITCH_LIMITS.maxSplitFraction * w;
  const sliceMax = GLITCH_LIMITS.maxSliceFraction * w;
  const tear = unit(frame.tear);
  const jitter = gsap.utils.mapRange(0, 1, SPLIT_JITTER_MIN, 1, unit(rng()));
  const split = gsap.utils.clamp(
    0,
    splitMax,
    unit(frame.split) * amount * splitMax * jitter,
  );
  const count = Number.isFinite(bands) ? Math.max(0, Math.floor(bands)) : 0;
  const slices = Array.from({ length: count }, () => {
    const torn = unit(rng()) < TEAR_CHANCE * tear;
    const direction = gsap.utils.mapRange(0, 1, -1, 1, unit(rng()));
    if (!torn) return 0;
    return gsap.utils.clamp(
      -sliceMax,
      sliceMax,
      direction * tear * amount * sliceMax,
    );
  });
  return { split, slices };
}

/* -------------------------------------------------------------------------- */
/* Art                                                                        */
/* -------------------------------------------------------------------------- */

type PathCommand =
  | readonly ["M" | "L", number, number]
  | readonly ["C", number, number, number, number, number, number];

/**
 * A crouched figure in a 100 × 100 box, feet on y = 100: a long lowered
 * skull, hunched shoulders, arms hanging to the floor on knuckles, knees
 * splayed. Original drawing.
 */
const FIGURE: readonly PathCommand[] = [
  ["M", 50, 18],
  ["C", 58, 18, 63, 25, 62, 33],
  ["C", 61, 38, 58, 41, 56, 43],
  ["C", 64, 42, 72, 46, 76, 54],
  ["C", 80, 62, 82, 74, 84, 86],
  ["L", 88, 98],
  ["L", 83, 99],
  ["L", 80, 92],
  ["C", 78, 86, 75, 80, 71, 76],
  ["C", 72, 84, 74, 92, 72, 100],
  ["L", 60, 100],
  ["C", 60, 92, 57, 86, 50, 84],
  ["C", 43, 86, 40, 92, 40, 100],
  ["L", 28, 100],
  ["C", 26, 92, 28, 84, 29, 76],
  ["C", 25, 80, 22, 86, 20, 92],
  ["L", 17, 99],
  ["L", 12, 98],
  ["L", 16, 86],
  ["C", 18, 74, 20, 62, 24, 54],
  ["C", 28, 46, 36, 42, 44, 43],
  ["C", 42, 41, 39, 38, 38, 33],
  ["C", 37, 25, 42, 18, 50, 18],
];
const FIGURE_BOX = { left: 12, right: 88, top: 18, bottom: 100 } as const;
/** Eye centers and radii in the same box. */
const EYES = [
  [45.5, 30.5],
  [54.5, 30.5],
] as const;
const EYE_RADIUS = { x: 2.2, y: 0.8 } as const;

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Placement {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** Fallback canvas size when the root has no layout yet (test DOM). */
const FALLBACK_SIZE: Size = { width: 360, height: 640 };
const MAX_PIXEL_RATIO = 2;

function measure(root: HTMLElement): Size {
  const ratio = Math.min(
    MAX_PIXEL_RATIO,
    Math.max(1, root.ownerDocument.defaultView?.devicePixelRatio ?? 1),
  );
  const cssWidth = root.clientWidth || FALLBACK_SIZE.width;
  const cssHeight = root.clientHeight || FALLBACK_SIZE.height;
  return {
    width: Math.round(cssWidth * ratio),
    height: Math.round(cssHeight * ratio),
  };
}

function place({ width, height }: Size): Placement {
  const boxWidth = FIGURE_BOX.right - FIGURE_BOX.left;
  const boxHeight = FIGURE_BOX.bottom - FIGURE_BOX.top;
  const scale = Math.min(
    (FIGURE_HEIGHT_FRACTION * height) / boxHeight,
    (FIGURE_WIDTH_FRACTION * width) / boxWidth,
  );
  return {
    scale,
    x: width / 2 - 50 * scale,
    y: height * GROUND_FRACTION - FIGURE_BOX.bottom * scale,
  };
}

function traceFigure(
  ctx: CanvasRenderingContext2D,
  at: Placement,
  dx: number,
): void {
  const px = (x: number) => at.x + dx + x * at.scale;
  const py = (y: number) => at.y + y * at.scale;
  ctx.beginPath();
  for (const command of FIGURE) {
    if (command[0] === "C") {
      const [, x1, y1, x2, y2, x, y] = command;
      ctx.bezierCurveTo(px(x1), py(y1), px(x2), py(y2), px(x), py(y));
    } else if (command[0] === "M") {
      ctx.moveTo(px(command[1]), py(command[2]));
    } else {
      ctx.lineTo(px(command[1]), py(command[2]));
    }
  }
  ctx.closePath();
}

interface Painter {
  draw(frame: GlitchFrame): void;
}

/**
 * Returns `null` when the browser (or test DOM) has no 2D context; the scare
 * then still runs its timeline over a blank canvas.
 */
function createPainter(
  canvas: HTMLCanvasElement,
  size: Size,
  distortion: number,
  rng: Rng,
): Painter | null {
  const main = canvas.getContext("2d", { alpha: false });
  if (main === null) return null;
  const buffer = canvas.ownerDocument.createElement("canvas");
  buffer.width = size.width;
  buffer.height = size.height;
  const off = buffer.getContext("2d");
  if (off === null) return null;
  const at = place(size);
  const { width, height } = size;

  const copy = (dx: number, fill: string) => {
    off.fillStyle = fill;
    traceFigure(off, at, dx);
    off.fill();
  };

  return {
    draw(frame) {
      const { split, slices } = glitchOffsets(frame, distortion, width, rng);
      off.clearRect(0, 0, width, height);
      copy(-split, color.ash);
      copy(split, color.blood);
      copy(0, color.abyss);
      off.fillStyle = color.bone;
      for (const [x, y] of EYES) {
        off.beginPath();
        off.ellipse(
          at.x + x * at.scale,
          at.y + y * at.scale,
          EYE_RADIUS.x * at.scale,
          EYE_RADIUS.y * at.scale,
          0,
          0,
          Math.PI * 2,
        );
        off.fill();
      }

      main.fillStyle = color.bone;
      main.fillRect(0, 0, width, height);
      const band = height / Math.max(1, slices.length);
      slices.forEach((dx, i) => {
        const top = Math.round(i * band);
        const bandHeight = Math.round((i + 1) * band) - top;
        if (bandHeight <= 0) return;
        main.drawImage(
          buffer,
          0,
          top,
          width,
          bandHeight,
          dx,
          top,
          width,
          bandHeight,
        );
      });
    },
  };
}

function createCanvas(root: HTMLElement, size: Size): HTMLCanvasElement {
  const canvas = root.ownerDocument.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.scareArt = GLITCH_SILHOUETTE_ID;
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    display: "block",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    transformOrigin: `50% ${GROUND_FRACTION * 100}%`,
  });
  root.append(canvas);
  return canvas;
}

/* -------------------------------------------------------------------------- */
/* Play                                                                       */
/* -------------------------------------------------------------------------- */

const randomUnit: Rng = () => gsap.utils.random(0, 1);

function play(ctx: ScareContext): ScareHandle {
  // Resolve the mode first so the track matches the branch the toolkit builds.
  const reduced = resolveReducedMotion(ctx.reducedMotion);
  const distortion = glitchDistortion(ctx.intensity);
  const size = measure(ctx.root);
  const canvas = createCanvas(ctx.root, size);
  const painter = createPainter(canvas, size, distortion, randomUnit);
  const frame: GlitchFrame = reduced
    ? { split: 0, tear: 0 }
    : { split: 1, tear: 1 };
  let tick: (() => void) | null = null;
  let stopped = false;

  const detach = () => {
    if (tick === null) return;
    gsap.ticker.remove(tick);
    tick = null;
  };

  const seconds = (ms: number) => ms / 1000;

  const scare = buildScareTimeline(
    ctx.root,
    luminanceTrack(ctx.intensity, reduced),
    {
      variantId: GLITCH_SILHOUETTE_ID,
      requestCue: (id) => {
        if (ctx.soundEnabled) ctx.requestCue(id);
      },
      onComplete: () => {
        detach();
        painter?.draw(frame);
        ctx.onMainSequenceEnd();
      },
      reducedMotion: reduced,
      lumaTarget: canvas,
      full: (tl) => {
        tl.set(frame, { split: 1, tear: 1 }, 0);
        tl.to(
          frame,
          {
            split: 0,
            tear: 0,
            duration: seconds(PHASE.converged - PHASE.tearEnd),
            ease: motionEase.emerge.gsap,
          },
          seconds(PHASE.tearEnd),
        );
        tl.to(
          frame,
          {
            tear: AFTERSHOCK_TEAR,
            duration: seconds(motionDuration.instant),
            ease: motionEase.sink.gsap,
          },
          seconds(PHASE.aftershock),
        );
        tl.to(
          frame,
          {
            tear: 0,
            duration: seconds(motionDuration.quick),
            ease: motionEase.sink.gsap,
          },
          seconds(PHASE.aftershock + motionDuration.instant),
        );
        tl.fromTo(
          canvas,
          { scale: 1 },
          {
            scale: PUSH_SCALE,
            duration: seconds(PHASE.holdEnd - PHASE.tearEnd),
            ease: motionEase.sink.gsap,
          },
          seconds(PHASE.tearEnd),
        );
      },
      // The track on the canvas opacity is the whole reveal: nothing moves.
      reduced: () => undefined,
    },
  );

  painter?.draw(frame);
  if (painter !== null && !scare.reduced) {
    const draw = () => {
      if (!stopped) painter.draw(frame);
    };
    tick = draw;
    gsap.ticker.add(draw);
  }

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      detach();
      scare.stop();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

let ready = false;

export const glitchSilhouette: ScareVariant = {
  id: GLITCH_SILHOUETTE_ID,
  prepare() {
    // The art is drawn in code at play time; there is nothing to fetch.
    ready = true;
    return Promise.resolve();
  },
  get assetsReady() {
    return ready;
  },
  play,
  luminanceTrack,
};

registerScareVariant(glitchSilhouette);
