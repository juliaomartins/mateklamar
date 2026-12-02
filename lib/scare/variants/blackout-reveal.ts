/**
 * `blackout-reveal` Scare_Variant (design.md "The five variants plus
 * fallback", item 4).
 *
 * The overlay holds near-black, then cross-fades, opacity only, to a close,
 * static composition: a long pale face with hollow eyes and a too-wide mouth,
 * and two long-fingered hands rising from below and resting on its cheeks.
 * The art is original inline SVG drawn in code from palette tokens.
 *
 * Intensity scales the hold: the higher the Intensity_Level, the longer the
 * dark lasts before the face arrives (`holdDurationMs`, Req 9.10).
 *
 * ## Luminance binding
 *
 * The art group is the toolkit's `lumaTarget`, so its opacity is driven by
 * the luminance track and nothing else (toolkit contract 3). The toolkit maps
 * track luminance to the opacity of a full-screen bone veil. For the art to
 * reach full opacity, the revealed keyframe therefore states the luminance of
 * a full-screen bone layer (`veilLuminance(1)`, about 0.76). The face and
 * hands cover far less than the whole viewport, so the real light is lower:
 * the track is a conservative upper bound, which is what the flash check
 * needs. The track is dark → revealed → held: one change, zero Flashes.
 *
 * Full motion adds a focus pull (`blur` → sharp) on the picture during the
 * cross-fade. Blur is luminance-neutral, and nothing moves: the composition
 * is static in both modes. Reduced motion is the same imagery with a shorter
 * hold, revealed by the bound track alone, so the only animated property is
 * `opacity` (Req 8.3). `reducedReveal` is not used because it would tween the
 * same element's opacity a second time, outside the tested track.
 *
 * ## Saturated red
 *
 * Blood-red appears only in two pinpoint pupils, a hairline crack, and the
 * crimson-deep mouth. Together they cover under 3% of the viewport even on a
 * narrow portrait screen (where `slice` crops the sides), stated as 4%.
 */
import { CHALLENGES } from "@/lib/content/challenges";
import { color, motionDuration, motionEase } from "@/lib/design/tokens";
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
  trackDuration,
  veilLuminance,
  type ScareTimeline,
} from "@/lib/scare/variants/toolkit";

export const BLACKOUT_REVEAL_ID = "blackout-reveal";

/** N, the Challenge count; Intensity_Level runs 0..N. */
const TOTAL_LEVELS = CHALLENGES.length;

/**
 * Timings per motion mode, in ms. Full: 1440–2240 ms in total (Req 7.4).
 * Reduced: 720–840 ms (Req 8.3).
 */
const TIMING = {
  full: {
    holdMin: motionDuration.base,
    holdMax: motionDuration.cinematic,
    reveal: motionDuration.base,
    settle: motionDuration.quick,
  },
  reduced: {
    holdMin: motionDuration.instant,
    holdMax: motionDuration.quick,
    reveal: motionDuration.base,
    settle: 0,
  },
} as const;

/** Viewport luminance while the overlay is black (abyss). */
const DARK_LUMINANCE = veilLuminance(0);
/** Conservative upper bound for the revealed composition (see module comment). */
const REVEALED_LUMINANCE = veilLuminance(1);
/** Upper bound on the saturated-red viewport fraction once revealed. */
export const REVEALED_RED_FRACTION = 0.04;

/** Starting blur of the full-motion focus pull, in px. */
const FOCUS_BLUR_PX = 10;

/**
 * The parameter this variant scales with intensity (Req 9.10): the length of
 * the near-black hold in ms. Non-decreasing in `intensity`, lowest at level 0
 * and highest at N − 1 and above.
 */
export function holdDurationMs(
  intensity: number,
  reducedMotion = false,
): number {
  const mode = reducedMotion ? TIMING.reduced : TIMING.full;
  return scaleByIntensity(intensity, TOTAL_LEVELS, mode.holdMin, mode.holdMax);
}

/** The luminance track that drives the animation and is checked for flashes. */
export function blackoutRevealTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  const mode = reducedMotion ? TIMING.reduced : TIMING.full;
  const hold = holdDurationMs(intensity, reducedMotion);
  const revealed = hold + mode.reveal;
  const raw: LuminanceKeyframe[] = [
    { t: 0, luminance: DARK_LUMINANCE, redFraction: 0 },
    { t: hold, luminance: DARK_LUMINANCE, redFraction: 0 },
    {
      t: revealed,
      luminance: REVEALED_LUMINANCE,
      redFraction: REVEALED_RED_FRACTION,
    },
  ];
  if (mode.settle > 0) {
    raw.push({
      t: revealed + mode.settle,
      luminance: REVEALED_LUMINANCE,
      redFraction: REVEALED_RED_FRACTION,
    });
  }
  return clampTrack(raw);
}

/** Main-sequence length in ms; grows with intensity like the hold. */
export function sequenceDurationMs(
  intensity: number,
  reducedMotion = false,
): number {
  return trackDuration(blackoutRevealTrack(intensity, reducedMotion));
}

/* -------------------------------------------------------------------------- */
/* Art                                                                        */
/* -------------------------------------------------------------------------- */

const VIEWBOX = "0 0 1600 900";

/** One tapered finger pointing up from (x, 0), in hand-local coordinates. */
function finger(x: number, length: number, width: number, angle: number) {
  const h = width / 2;
  const tip = -length;
  const creases = [0.3, 0.52, 0.74]
    .map((f) => `M${x - h * 0.6} ${tip * f}L${x + h * 0.6} ${tip * f}`)
    .join("");
  return svg(
    "g",
    { transform: `rotate(${angle} ${x} 0)` },
    svg("path", {
      d: `M${x - h} 0L${x - h * 0.7} ${tip + h}Q${x} ${tip - h * 0.6} ${x + h * 0.7} ${tip + h}L${x + h} 0Z`,
      fill: color.ash,
      stroke: color.abyss,
      "stroke-width": 2,
    }),
    svg("path", {
      d: creases,
      stroke: color.abyss,
      "stroke-width": 2,
      fill: "none",
    }),
    svg("ellipse", {
      cx: x,
      cy: tip + h * 1.4,
      rx: h * 0.5,
      ry: h * 0.8,
      fill: color.ashDim,
    }),
  );
}

/** A long-fingered hand rising from below; `flip` mirrors it. */
function hand(baseX: number, baseY: number, flip: boolean) {
  const mirror = flip ? " scale(-1 1)" : "";
  return svg(
    "g",
    { transform: `translate(${baseX} ${baseY})${mirror} rotate(16)` },
    svg("path", {
      d: "M-92 -6C-104 90 -96 190 -78 300L84 300C100 190 104 90 92 -6Z",
      fill: color.ash,
    }),
    finger(-70, 230, 32, -9),
    finger(-24, 300, 32, -3),
    finger(22, 310, 32, 3),
    finger(66, 250, 32, 9),
    svg(
      "g",
      { transform: "translate(92 70) rotate(52)" },
      finger(0, 150, 36, 0),
    ),
  );
}

/** Upper teeth hanging into the lens-shaped mouth, as one path. */
function teethPath(): string {
  const [x0, x1, edge, topControl, bottomControl] = [680, 920, 612, 600, 692];
  const segments: string[] = [];
  for (let k = 1; k < 16; k += 1) {
    const t = k / 16;
    const bulge = 2 * t * (1 - t);
    const x = x0 + (x1 - x0) * t;
    const top = edge + bulge * (topControl - edge);
    const bottom = edge + bulge * (bottomControl - edge);
    segments.push(`M${x} ${top}L${x} ${top + (bottom - top) * 0.55}`);
  }
  return segments.join("");
}

function face() {
  return svg(
    "g",
    {},
    svg("path", {
      d: "M742 700C748 780 738 850 722 900L878 900C862 850 852 780 858 700Z",
      fill: color.ash,
    }),
    svg("path", {
      d: "M800 90C945 90 1010 205 1010 370C1010 515 958 632 878 708C850 734 826 748 800 750C774 748 750 734 722 708C642 632 590 515 590 370C590 205 655 90 800 90Z",
      fill: color.bone,
    }),
    svg("path", {
      d: "M640 455C668 515 690 575 724 640C688 610 650 552 640 455ZM960 455C932 515 910 575 876 640C912 610 950 552 960 455Z",
      fill: color.ash,
    }),
    svg("path", {
      d: "M650 345C690 325 745 330 780 352M950 345C910 325 855 330 820 352",
      stroke: color.ash,
      "stroke-width": 10,
      "stroke-linecap": "round",
      fill: "none",
    }),
    svg("ellipse", {
      cx: 712,
      cy: 400,
      rx: 64,
      ry: 46,
      transform: "rotate(8 712 400)",
      fill: color.abyss,
    }),
    svg("ellipse", {
      cx: 888,
      cy: 400,
      rx: 64,
      ry: 46,
      transform: "rotate(-8 888 400)",
      fill: color.abyss,
    }),
    svg("circle", { cx: 722, cy: 396, r: 6, fill: color.blood }),
    svg("circle", { cx: 878, cy: 405, r: 6, fill: color.blood }),
    svg("path", {
      d: "M700 446C702 500 696 560 704 620M896 446C894 492 900 548 892 600",
      stroke: color.ashDim,
      "stroke-width": 3,
      fill: "none",
    }),
    svg("path", {
      d: "M786 505L776 548L792 544ZM814 505L824 548L808 544Z",
      fill: color.abyss,
    }),
    svg("path", {
      d: "M680 612Q800 600 920 612Q800 692 680 612Z",
      fill: color.crimsonDeep,
    }),
    svg("path", {
      d: teethPath(),
      stroke: color.bone,
      "stroke-width": 5,
      fill: "none",
    }),
    svg("path", {
      d: "M806 112L797 150L810 188L795 232L804 270",
      stroke: color.blood,
      "stroke-width": 3,
      "stroke-linejoin": "round",
      fill: "none",
    }),
  );
}

/** Builds the full composition as a detached, `aria-hidden` `<svg>`. */
function buildComposition(): SVGSVGElement {
  const root = createSvgRoot(document.createElement("div"), VIEWBOX);
  root.append(
    svg("ellipse", { cx: 800, cy: 420, rx: 430, ry: 470, fill: color.scrim }),
    face(),
    hand(610, 770, false),
    hand(990, 770, true),
  );
  root.remove();
  return root;
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

let template: SVGSVGElement | null = null;

function composition(): SVGSVGElement {
  if (template === null) return buildComposition();
  const copy = template.cloneNode(true);
  return copy instanceof SVGSVGElement ? copy : buildComposition();
}

function startScare(
  ctx: ScareContext,
  art: HTMLElement,
  picture: SVGSVGElement,
  reducedMotion: boolean,
): ScareTimeline {
  const mode = reducedMotion ? TIMING.reduced : TIMING.full;
  const hold = holdDurationMs(ctx.intensity, reducedMotion);
  return buildScareTimeline(
    ctx.root,
    blackoutRevealTrack(ctx.intensity, reducedMotion),
    {
      variantId: BLACKOUT_REVEAL_ID,
      requestCue: (id) => {
        if (ctx.soundEnabled) ctx.requestCue(id);
      },
      onComplete: () => ctx.onMainSequenceEnd(),
      reducedMotion,
      lumaTarget: art,
      full: (tl) => {
        tl.fromTo(
          picture,
          { filter: `blur(${FOCUS_BLUR_PX}px)` },
          {
            filter: "blur(0px)",
            duration: mode.reveal / 1000,
            ease: motionEase.emerge.gsap,
          },
          hold / 1000,
        );
      },
    },
  );
}

export const blackoutReveal: ScareVariant = {
  id: BLACKOUT_REVEAL_ID,

  get assetsReady() {
    return template !== null;
  },

  async prepare() {
    template ??= buildComposition();
  },

  play(ctx): ScareHandle {
    const picture = composition();
    const art = ctx.root.ownerDocument.createElement("div");
    art.setAttribute("aria-hidden", "true");
    art.dataset.scareVariant = BLACKOUT_REVEAL_ID;
    Object.assign(art.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    art.append(picture);
    ctx.root.append(art);

    try {
      // Resolve the mode first (the toolkit also honours the media query),
      // so the bound track matches the branch the toolkit builds.
      const reduced = resolveReducedMotion(ctx.reducedMotion);
      const scare = startScare(ctx, art, picture, reduced);
      return { stop: scare.stop };
    } catch (error) {
      art.remove();
      throw error;
    }
  },

  luminanceTrack: blackoutRevealTrack,
};

registerScareVariant(blackoutReveal);
