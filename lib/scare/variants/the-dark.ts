/**
 * Fallback Scare_Variant `the-dark` (design.md "The five variants plus
 * fallback", item 6; Req 7.12).
 *
 * The engine plays this variant when no other variant is usable. Because it
 * is the last resort, it needs nothing that could be missing: no preloaded
 * asset (`assetsReady` is always true), no canvas, no fetched data. It fills
 * the overlay with abyss and draws one bone-colored sigil, an original
 * abstract mark (a ring, a lidless eye, and a spine through it), with SVG
 * `stroke-dashoffset`. It lasts a full main sequence for the current mode and
 * then calls `onMainSequenceEnd`, so the machine always returns to the same
 * Challenge.
 *
 * Light (Property 7): the sigil wrapper is the toolkit's `lumaTarget`, so its
 * opacity follows the track. The lit keyframe states the luminance of a
 * full-screen bone layer (`veilLuminance(1)`), a conservative upper bound for
 * a few thin strokes. The track rises once while the sigil draws and holds:
 * one change, zero Flashes. The stroke draw rises over the same window with a
 * monotone ease, so the combined light rises once too. No red at all.
 *
 * Intensity (Req 9.10): `sigilDrawMs` is the length of the draw (full motion)
 * or of the opacity reveal (reduced motion). It is pure, non-decreasing in
 * the level, and strictly greater at N − 1 than at 0.
 *
 * Reduced motion (Req 8.3): the sigil is already drawn and is revealed by the
 * bound track alone, opacity only, in 640–940 ms, with no transform tween.
 *
 * Sound: the low scrape is requested by id once, on the first tick, and only
 * when sound is on. This module creates no audio nodes.
 */
import gsap from "gsap";
import { CHALLENGES } from "@/lib/content/challenges";
import { color, motionDuration, motionEase } from "@/lib/design/tokens";
import type { LuminanceKeyframe } from "@/lib/safety/luminance";
import { registerScareVariant } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID } from "@/lib/scare/select";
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
  veilLuminance,
  type ScareTimeline,
} from "@/lib/scare/variants/toolkit";

/** N, the Challenge count; Intensity_Level runs 0..N. */
const TOTAL_LEVELS = CHALLENGES.length;

/**
 * Timings per mode, in ms. Full: 1740–2440 ms in total (Req 7.4). Reduced:
 * 640–940 ms (Req 8.3).
 */
const TIMING = {
  full: {
    lead: motionDuration.quick,
    drawMin: 900,
    drawMax: 1600,
    settle: motionDuration.base,
  },
  reduced: {
    lead: 0,
    drawMin: 400,
    drawMax: 700,
    settle: motionDuration.quick,
  },
} as const;

const DARK = veilLuminance(0);
/** Upper bound for the drawn sigil; maps to full wrapper opacity. */
const LIT = veilLuminance(1);

/**
 * The parameter this variant scales with intensity (Req 9.10): the sigil's
 * draw time in full motion, or its opacity reveal in reduced motion, in ms.
 */
export function sigilDrawMs(intensity: number, reducedMotion = false): number {
  const mode = reducedMotion ? TIMING.reduced : TIMING.full;
  return scaleByIntensity(intensity, TOTAL_LEVELS, mode.drawMin, mode.drawMax);
}

/** The track that drives the sigil's opacity and is checked for flashes. */
export function theDarkTrack(
  intensity: number,
  reducedMotion: boolean,
): LuminanceKeyframe[] {
  const mode = reducedMotion ? TIMING.reduced : TIMING.full;
  const drawn = mode.lead + sigilDrawMs(intensity, reducedMotion);
  const k = (t: number, luminance: number): LuminanceKeyframe => ({
    t,
    luminance,
    redFraction: 0,
  });
  const raw = [k(0, DARK), k(drawn, LIT), k(drawn + mode.settle, LIT)];
  if (mode.lead > 0) raw.splice(1, 0, k(mode.lead, DARK));
  return clampTrack(raw);
}

/* -------------------------------------------------------------------------- */
/* Art                                                                        */
/* -------------------------------------------------------------------------- */

/** Sigil strokes in draw order, with when each starts and how long it takes. */
const STROKES = [
  { at: 0, span: 0.55, el: () => svg("circle", { cx: 200, cy: 200, r: 128 }) },
  {
    at: 0.35,
    span: 0.4,
    el: () => svg("path", { d: "M104 200Q200 128 296 200Q200 272 104 200Z" }),
  },
  {
    at: 0.6,
    span: 0.4,
    el: () =>
      svg("path", {
        d: "M200 60L200 250C200 296 160 312 150 282C142 258 176 246 200 266C224 246 258 258 250 282C240 312 200 296 200 340",
      }),
  },
] as const;

function buildStage(root: Element, drawn: boolean) {
  const doc = root.ownerDocument;
  const fill = (element: HTMLElement) => {
    element.setAttribute("aria-hidden", "true");
    Object.assign(element.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    return element;
  };
  const stage = fill(doc.createElement("div"));
  stage.dataset.scareVariant = FALLBACK_VARIANT_ID;
  stage.style.backgroundColor = color.abyss;
  const sigil = fill(doc.createElement("div"));
  stage.append(sigil);
  const group = svg("g", {
    fill: "none",
    stroke: color.bone,
    "stroke-width": 3,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  const strokes = STROKES.map(({ at, span, el }) => {
    const element = el();
    element.setAttribute("pathLength", "1");
    element.setAttribute("stroke-dasharray", "1");
    element.setAttribute("stroke-dashoffset", drawn ? "0" : "1");
    group.append(element);
    return { at, span, element };
  });
  createSvgRoot(sigil, "0 0 400 400", {
    preserveAspectRatio: "xMidYMid meet",
  }).append(group);
  root.append(stage);
  return { stage, sigil, strokes };
}

/* -------------------------------------------------------------------------- */
/* Variant                                                                    */
/* -------------------------------------------------------------------------- */

/** The handle `play()` returns; the timeline is exposed for tests. */
export interface TheDarkHandle extends ScareHandle {
  readonly timeline: gsap.core.Timeline;
  readonly reduced: boolean;
  readonly durationMs: number;
}

function play(ctx: ScareContext): TheDarkHandle {
  // Resolve the mode first so the track matches the branch the toolkit builds.
  const reduced = resolveReducedMotion(ctx.reducedMotion);
  const parts = buildStage(ctx.root, reduced);
  const lead = TIMING.full.lead / 1000;
  const draw = sigilDrawMs(ctx.intensity) / 1000;

  let scare: ScareTimeline;
  try {
    scare = buildScareTimeline(ctx.root, theDarkTrack(ctx.intensity, reduced), {
      variantId: FALLBACK_VARIANT_ID,
      requestCue: (id) => {
        if (ctx.soundEnabled) ctx.requestCue(id);
      },
      onComplete: () => ctx.onMainSequenceEnd(),
      reducedMotion: reduced,
      lumaTarget: parts.sigil,
      full: (tl) => {
        for (const { at, span, element } of parts.strokes) {
          tl.to(
            element,
            {
              attr: { "stroke-dashoffset": 0 },
              duration: span * draw,
              ease: motionEase.sink.gsap,
            },
            lead + at * draw,
          );
        }
      },
    });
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

export const theDark = {
  id: FALLBACK_VARIANT_ID,
  /** Asset-free: always ready, even before `prepare()` runs. */
  assetsReady: true,
  prepare: () => Promise.resolve(),
  play,
  luminanceTrack: theDarkTrack,
} as const satisfies ScareVariant;

registerScareVariant(theDark);
