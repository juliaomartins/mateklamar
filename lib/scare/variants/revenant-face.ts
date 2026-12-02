/**
 * Scare_Variant `revenant-face`: a full-screen supernatural face (Req 7.1).
 *
 * A gaunt face drawn as inline SVG strokes in bone and ash on abyss. Its
 * fragments (cranium, cheeks, jaw, brow, nose, mouth, cracks) start pushed
 * outward and drift inward until the face resolves, while the whole face
 * scales slowly from 0.92 to 1.08. A crimson vignette tightens around it
 * through an animated `blur()` filter, and the eyes open last as two mask
 * reveals with a pale glow behind each pupil. All art is original and drawn
 * in code at play time.
 *
 * ## Intensity (Req 9.10)
 *
 * `revenantFaceParams` is the scaled parameter set: the main-sequence
 * duration (full 1600–2600 ms, reduced 600–900 ms) and the eye-glow gain
 * (0.5–1) both rise with the Intensity_Level, reaching their maximum at N − 1.
 *
 * ## Light (design.md "Flash-safety model")
 *
 * The art wrapper is the toolkit's `lumaTarget`, so its opacity follows
 * `luminanceTrack` exactly: one slow rise to the eyes-open peak and one fall,
 * which is a single Flash at most. Inside the wrapper, fragments and the face
 * move by transform only and the vignette changes only `blur()`, which moves
 * light but adds none. The one inner light change is the eye glow, two small
 * circles (well under 2% of the viewport, so under 0.02 of luminance) whose
 * opacity rises monotonically during the track's rising run. It cannot add a
 * change of 0.1 or a new extremum. The track's luminance is the full-coverage
 * value; the real face covers part of the screen, so it only ever lights less.
 *
 * `redFraction` is declared conservatively as the vignette's alpha-weighted
 * crimson coverage plus the pupils, scaled by visibility. Neither
 * `crimsonDeep` nor `blood` reaches WCAG's saturated-red ratio, so the true
 * value is lower still.
 *
 * ## Reduced motion (Req 8.3)
 *
 * The same face is built already resolved, eyes open and glow at its gain,
 * and revealed by the wrapper's opacity alone through the track. Nothing else
 * is tweened, so position, scale, and rotation never change.
 */
import gsap from "gsap";
import { CHALLENGES } from "@/lib/content/challenges";
import { hexToRgb } from "@/lib/design/color";
import { color, motionEase } from "@/lib/design/tokens";
import type { LuminanceKeyframe } from "@/lib/safety/luminance";
import { registerScareVariant } from "@/lib/scare/registry";
import type {
  ScareContext,
  ScareHandle,
  ScareVariant,
} from "@/lib/scare/types";
import {
  buildScareTimeline,
  clampTrack,
  createSvgRoot,
  resolveReducedMotion,
  scaleByIntensity,
  svg,
  type ScareTimeline,
} from "@/lib/scare/variants/toolkit";

export const REVENANT_FACE_ID = "revenant-face";

/** N, the Challenge count; Intensity_Level runs 0..N. */
const TOTAL_LEVELS = CHALLENGES.length;

/* -------------------------------------------------------------------------- */
/* Scaled parameters (pure)                                                   */
/* -------------------------------------------------------------------------- */

/** Bounds of the intensity-scaled parameters, per motion mode. */
export const REVENANT_FACE_BOUNDS = {
  durationMs: {
    full: { min: 1600, max: 2600 },
    reduced: { min: 600, max: 900 },
  },
  eyeGlowGain: { min: 0.5, max: 1 },
} as const;

export interface RevenantFaceParams {
  /** Main-sequence length in ms for the given motion mode. */
  readonly durationMs: number;
  /** Peak opacity of the glow behind each pupil, 0..1. */
  readonly eyeGlowGain: number;
}

/**
 * The parameters `revenant-face` scales with the Intensity_Level. Both are
 * non-decreasing in `intensity` and strictly greater at N − 1 than at 0
 * (through `scaleByIntensity`). The duration stays inside the mode's bounds
 * (full 1200–3000 ms, reduced 300–1000 ms).
 */
export function revenantFaceParams(
  intensity: number,
  reducedMotion: boolean,
  total: number = TOTAL_LEVELS,
): RevenantFaceParams {
  const duration = reducedMotion
    ? REVENANT_FACE_BOUNDS.durationMs.reduced
    : REVENANT_FACE_BOUNDS.durationMs.full;
  const glow = REVENANT_FACE_BOUNDS.eyeGlowGain;
  return {
    durationMs: scaleByIntensity(intensity, total, duration.min, duration.max),
    eyeGlowGain: scaleByIntensity(intensity, total, glow.min, glow.max),
  };
}

/* -------------------------------------------------------------------------- */
/* Luminance track (pure)                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Track shape as fractions of the sequence: `[time, luminance, red]`.
 * Full: faint fragments, face resolving, eyes-open peak, recede. One rise
 * (72% of ≥ 1600 ms) and one fall (28%, ≥ 448 ms), both above 334 ms, so
 * `clampTrack` leaves the times unchanged.
 */
const FULL_SHAPE = [
  [0, 0, 0],
  [0.12, 0.06, 0.04],
  [0.55, 0.34, 0.12],
  [0.72, 0.5, 0.15],
  [1, 0.14, 0.06],
] as const;

/** Reduced: one opacity reveal (70% of ≥ 600 ms = 420 ms), then a hold. */
const REDUCED_SHAPE = [
  [0, 0, 0],
  [0.7, 0.42, 0.15],
  [1, 0.42, 0.15],
] as const;

/** Time, as a fraction of the sequence, at which the eyes are fully open. */
const EYES_OPEN_AT = 0.7;

/** The luminance track that drives the art wrapper's opacity. */
export function revenantFaceTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  const { durationMs } = revenantFaceParams(intensity, reducedMotion);
  const shape = reducedMotion ? REDUCED_SHAPE : FULL_SHAPE;
  return clampTrack(
    shape.map(([at, luminance, redFraction]) => ({
      t: at * durationMs,
      luminance,
      redFraction,
    })),
  );
}

/* -------------------------------------------------------------------------- */
/* Art (built at play time)                                                   */
/* -------------------------------------------------------------------------- */

const VIEW = 1000;
const CENTER = VIEW / 2;
/** How far each fragment starts from its resting place, as a share of its offset from center. */
const DRIFT = 0.45;

interface Fragment {
  readonly d: string;
  readonly stroke: string;
  readonly width: number;
  /** Fragment anchor in view units, used to push it outward. */
  readonly anchor: readonly [number, number];
  readonly rotation: number;
}

const FRAGMENTS: readonly Fragment[] = [
  // Cranium arc and a sunken temple line.
  {
    d: "M300 372 C 300 170, 700 170, 700 372 M330 300 C 360 250, 420 228, 470 226",
    stroke: color.bone,
    width: 5,
    anchor: [CENTER, 230],
    rotation: -6,
  },
  // Left cheek, hollowed under the bone.
  {
    d: "M300 372 C 284 480, 318 606, 404 704 M352 520 C 372 560, 392 584, 420 596",
    stroke: color.bone,
    width: 5,
    anchor: [320, 540],
    rotation: 8,
  },
  // Right cheek.
  {
    d: "M700 372 C 716 480, 682 606, 596 704 M648 520 C 628 560, 608 584, 580 596",
    stroke: color.bone,
    width: 5,
    anchor: [680, 540],
    rotation: -8,
  },
  // Long, narrow jaw.
  {
    d: "M404 704 C 448 788, 552 788, 596 704",
    stroke: color.bone,
    width: 5,
    anchor: [CENTER, 760],
    rotation: 4,
  },
  // Heavy brow ridges.
  {
    d: "M344 408 Q 412 372 474 414 M526 414 Q 588 372 656 408",
    stroke: color.ash,
    width: 4,
    anchor: [CENTER, 396],
    rotation: -3,
  },
  // Nose cavity.
  {
    d: "M490 502 L 466 566 L 500 578 L 534 566 L 510 502",
    stroke: color.ash,
    width: 3,
    anchor: [CENTER, 540],
    rotation: 5,
  },
  // Stretched mouth with hairline teeth.
  {
    d: "M408 640 C 458 664, 542 664, 592 640 M440 648 L 443 668 M470 655 L 471 676 M500 657 L 500 679 M530 655 L 529 676 M560 648 L 557 668",
    stroke: color.ash,
    width: 3,
    anchor: [CENTER, 660],
    rotation: -4,
  },
  // Fine cracks across the skull.
  {
    d: "M528 238 L 548 292 L 530 338 L 552 372 M372 330 L 392 352 L 384 380",
    stroke: color.ashDim,
    width: 2,
    anchor: [470, 310],
    rotation: 10,
  },
];

const EYES = [
  { cx: 412, cy: 452 },
  { cx: 588, cy: 452 },
] as const;

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/** Crimson vignette, built from palette colors only (scare art, Req 13.4). */
const VIGNETTE_GRADIENT = `radial-gradient(ellipse 75% 70% at 50% 48%, ${rgba(color.crimsonDeep, 0)} 62%, ${rgba(color.crimsonDeep, 0.5)} 88%, ${rgba(color.crimsonDeep, 0.78)} 100%)`;
const VIGNETTE_BLUR_FROM = "blur(28px)";
const VIGNETTE_BLUR_TO = "blur(6px)";

/** Unique suffix per play, so mask and filter ids never collide. */
let playSequence = 0;

interface RevenantArt {
  readonly wrapper: HTMLElement;
  readonly face: SVGGElement;
  readonly fragments: SVGPathElement[];
  readonly lids: SVGEllipseElement[];
  readonly glows: SVGCircleElement[];
  readonly vignette: HTMLElement;
}

function buildArt(
  root: HTMLElement,
  reducedMotion: boolean,
  eyeGlowGain: number,
): RevenantArt {
  playSequence += 1;
  const uid = `${REVENANT_FACE_ID}-${playSequence}`;
  const doc = root.ownerDocument;

  const wrapper = doc.createElement("div");
  wrapper.setAttribute("aria-hidden", "true");
  wrapper.dataset.scareArt = REVENANT_FACE_ID;
  Object.assign(wrapper.style, {
    position: "absolute",
    inset: "0",
    overflow: "hidden",
    pointerEvents: "none",
    opacity: "0",
  });

  const stage = createSvgRoot(wrapper, `0 0 ${VIEW} ${VIEW}`);
  const glowFilterId = `${uid}-glow`;
  const defs = svg(
    "defs",
    {},
    svg(
      "filter",
      {
        id: glowFilterId,
        x: "-100%",
        y: "-100%",
        width: "300%",
        height: "300%",
      },
      svg("feGaussianBlur", { stdDeviation: 9 }),
    ),
  );
  stage.append(
    svg("rect", { width: VIEW, height: VIEW, fill: color.abyss }),
    defs,
  );

  const face = svg("g", { "data-part": "face" });
  stage.append(face);

  const fragments = FRAGMENTS.map((fragment) =>
    svg("path", {
      d: fragment.d,
      fill: "none",
      stroke: fragment.stroke,
      "stroke-width": fragment.width,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "data-part": "fragment",
    }),
  );
  face.append(...fragments);

  const lids: SVGEllipseElement[] = [];
  const glows: SVGCircleElement[] = [];
  EYES.forEach(({ cx, cy }, index) => {
    const maskId = `${uid}-eye-${index}`;
    // `mask-type: alpha` makes the lid's fill color irrelevant to the reveal.
    const lid = svg("ellipse", {
      cx,
      cy,
      rx: 62,
      ry: 34,
      fill: color.bone,
    });
    defs.append(svg("mask", { id: maskId, "mask-type": "alpha" }, lid));
    lids.push(lid);

    const glow = svg("circle", {
      cx,
      cy,
      r: 24,
      fill: color.bloodVeil,
      filter: `url(#${glowFilterId})`,
      opacity: reducedMotion ? eyeGlowGain : 0,
      "data-part": "eye-glow",
    });
    glows.push(glow);

    face.append(
      svg(
        "g",
        { mask: `url(#${maskId})`, "data-part": "eye" },
        svg("ellipse", {
          cx,
          cy,
          rx: 56,
          ry: 28,
          fill: "none",
          stroke: color.ash,
          "stroke-width": 3,
        }),
        glow,
        svg("circle", { cx, cy, r: 6, fill: color.blood }),
      ),
    );
  });

  const vignette = doc.createElement("div");
  Object.assign(vignette.style, {
    position: "absolute",
    inset: "0",
    backgroundImage: VIGNETTE_GRADIENT,
    filter: reducedMotion ? VIGNETTE_BLUR_TO : VIGNETTE_BLUR_FROM,
  });
  wrapper.append(vignette);

  root.append(wrapper);
  return { wrapper, face, fragments, lids, glows, vignette };
}

/* -------------------------------------------------------------------------- */
/* Choreography                                                               */
/* -------------------------------------------------------------------------- */

function addFullMotion(
  tl: gsap.core.Timeline,
  art: RevenantArt,
  { durationMs, eyeGlowGain }: RevenantFaceParams,
): void {
  const seconds = durationMs / 1000;
  const at = (fraction: number) => fraction * seconds;

  // The whole face breathes forward across the sequence.
  tl.fromTo(
    art.face,
    { scale: 0.92, transformOrigin: "50% 50%" },
    { scale: 1.08, duration: seconds, ease: motionEase.sink.gsap },
    0,
  );

  // Fragments start pushed outward and drift in until the face resolves.
  tl.from(
    art.fragments,
    {
      x: (i: number) => ((FRAGMENTS[i]?.anchor[0] ?? CENTER) - CENTER) * DRIFT,
      y: (i: number) => ((FRAGMENTS[i]?.anchor[1] ?? CENTER) - CENTER) * DRIFT,
      rotation: (i: number) => FRAGMENTS[i]?.rotation ?? 0,
      transformOrigin: "50% 50%",
      duration: at(0.45),
      ease: motionEase.emerge.gsap,
      stagger: { amount: at(0.08), from: "edges" },
    },
    0,
  );

  // The crimson vignette tightens: blur only, so it moves light but adds none.
  tl.fromTo(
    art.vignette,
    { filter: VIGNETTE_BLUR_FROM },
    {
      filter: VIGNETTE_BLUR_TO,
      duration: at(0.72),
      ease: motionEase.sink.gsap,
    },
    0,
  );

  // Eyes open last, during the track's rising run, then the glow swells.
  const openStart = at(0.5);
  const openEnd = at(EYES_OPEN_AT);
  tl.fromTo(
    art.lids,
    { scaleY: 0.02, transformOrigin: "50% 50%" },
    {
      scaleY: 1,
      duration: openEnd - openStart,
      ease: motionEase.emerge.gsap,
    },
    openStart,
  );
  tl.fromTo(
    art.glows,
    { opacity: 0 },
    {
      opacity: eyeGlowGain,
      duration: at(0.72) - openStart,
      ease: motionEase.sink.gsap,
    },
    openStart,
  );
}

function startRevenantFace(ctx: ScareContext): ScareTimeline {
  // Resolve the mode first so the art, params, and track match the branch
  // the toolkit builds, including when only the media query asks for it.
  const reduced = resolveReducedMotion(ctx.reducedMotion);
  const params = revenantFaceParams(ctx.intensity, reduced);
  const art = buildArt(ctx.root, reduced, params.eyeGlowGain);
  try {
    return buildScareTimeline(
      ctx.root,
      revenantFaceTrack(ctx.intensity, reduced),
      {
        variantId: REVENANT_FACE_ID,
        requestCue: (id) => ctx.requestCue(id),
        onComplete: () => ctx.onMainSequenceEnd(),
        reducedMotion: reduced,
        lumaTarget: art.wrapper,
        full: (tl) => addFullMotion(tl, art, params),
        // The wrapper's track-bound opacity is the whole reduced reveal.
        reduced: () => undefined,
      },
    );
  } catch (error) {
    art.wrapper.remove();
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

let ready = false;

export const revenantFace: ScareVariant = {
  id: REVENANT_FACE_ID,
  prepare() {
    // The art is pure path data drawn at play time; nothing to fetch or decode.
    ready = true;
    return Promise.resolve();
  },
  get assetsReady() {
    return ready;
  },
  play(ctx: ScareContext): ScareHandle {
    const scare = startRevenantFace(ctx);
    return { stop: scare.stop };
  },
  luminanceTrack: revenantFaceTrack,
};

registerScareVariant(revenantFace);
