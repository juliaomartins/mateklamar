/**
 * Shared toolkit for every Scare_Variant (tasks 8.4 to 8.9).
 *
 * Effects layer: imports GSAP, the design tokens, and the flash-safety
 * analyzer's types and limits. Nothing here touches a browser API at module
 * scope; DOM and `matchMedia` are read only inside `buildScareTimeline` and the
 * SVG builders, which variants call from `play()`.
 *
 * ## Contract for variant authors
 *
 * 1. `luminanceTrack(intensity, reducedMotion)` returns `clampTrack(raw)`.
 *    `buildScareTimeline` clamps again (idempotent), so the track the
 *    flash-safety test checks is exactly the track that plays.
 * 2. `play(ctx)` calls `buildScareTimeline(ctx.root, track, opts)` once and
 *    returns its `stop` as the `ScareHandle`.
 * 3. **Light comes only from the track.** The toolkit binds the track to the
 *    opacity of one light layer (see "Luminance binding" below). Motion added
 *    in `full` may animate `transform` and luminance-neutral `filter` values
 *    (blur, hue-rotate) freely. Any other change that adds or removes
 *    viewport light (an art layer's opacity, `brightness()`, a stroke draw
 *    that lights a large area) must follow the same track, through
 *    `bindLuminance(tl, target, scope.track, toVars)`, or be already counted
 *    in the authored track. Never use an overshooting ease (`back`,
 *    `elastic`) on a light change: it adds an extremum the track lacks.
 * 4. **Reduced motion** (`reduced` callback): opacity only. Use
 *    `reducedReveal` for the art, keep the whole sequence inside 300–1000 ms,
 *    and add no `x`, `y`, `scale`, or `rotation` tweens (Req 8.3). Prefer
 *    passing the art group as `lumaTarget`, so the reveal itself is the track.
 * 5. Keep the full-motion sequence at or under 3000 ms (Req 7.4). The toolkit
 *    pads a short sequence up to the mode's minimum but never compresses a
 *    long one, because compressing time would shorten the flash spacing.
 *
 * ## Branch choice (Req 8.9)
 *
 * The motion branch is decided once, when `buildScareTimeline` runs from
 * `play()`: reduced if the controller's `reducedMotion` flag is set or
 * `(prefers-reduced-motion: reduce)` matches right now. The query is read
 * through a `gsap.matchMedia()` that is reverted immediately after reading.
 * The timeline is deliberately not built inside the matchMedia handler: GSAP
 * reverts a matchMedia context whenever one of its queries changes, which
 * would kill a running scare halfway. Reading once means a mid-scare change
 * leaves the current scare alone and applies to the next `play()`.
 *
 * ## Luminance binding (design.md "Flash-safety model", Property 7)
 *
 * Each keyframe's `luminance` is the target WCAG relative luminance of the
 * viewport. `opacityForLuminance` inverts the sRGB composite of a full-screen
 * bone (`color.bone`) layer over abyss (`color.abyss`), so a full-coverage
 * veil at that opacity produces exactly that luminance, clamped to the range
 * the two colors can reach (about 0.002 to 0.76). Clamping and partial
 * coverage (when the caller passes its own art group as `lumaTarget`) only
 * scale changes down, never up, and every ease used is monotone, so the
 * rendered light has no more, and no larger, changes than the tested track.
 *
 * ## `clampTrack` spacing (why 334 ms provably passes `maxFlashesPerSecond`)
 *
 * A "run" is a maximal stretch of keyframes whose luminance moves in one
 * direction (flat steps ignored), measured from the keyframe it leaves to the
 * first keyframe at its final value. `clampTrack` delays the tail of the
 * track until every run spans at least `MIN_OPPOSING_GAP_MS` (334 ms), so
 * any two opposing extrema are ≥ 334 ms apart.
 *
 * Under the analyzer's counting rule (lib/safety/luminance.ts), each counted
 * change `[s, e]` starts at a raw turning point and contains a whole run that
 * starts there, so `e - s ≥ 334`. Consecutive changes satisfy
 * `s[k+1] ≥ e[k]`. Changes `i..i+4` touch one closed 1000 ms window only if
 * `s[i+4] - e[i] ≤ 1000`, but that gap contains the three whole changes
 * `i+1..i+3`, so it is ≥ 3 × 334 = 1002 ms. At most 4 changes touch any
 * window, which is at most 2 Flashes, inside the limit of 3. (The tight bound
 * for 3 Flashes, 7 changes, would be a run span above 1000 / 6 ≈ 167 ms;
 * 334 ms follows the design text and keeps one Flash of margin.)
 *
 * ## Build failures
 *
 * If the timeline cannot be built, `buildScareTimeline` kills whatever it
 * created and throws `ScareBuildError`. The engine catches the throw from
 * `variant.play()`, marks the variant unusable for the Run, and shows retry
 * (Req 18.6). Calling `onComplete` instead would hide the failure and keep
 * selecting a broken variant.
 */
import gsap from "gsap";
import { hexToRgb } from "@/lib/design/color";
import { color, motionEase } from "@/lib/design/tokens";
import {
  MAX_RED_FRACTION,
  type LuminanceKeyframe,
} from "@/lib/safety/luminance";

/* -------------------------------------------------------------------------- */
/* Limits                                                                     */
/* -------------------------------------------------------------------------- */

/** Minimum span of every one-direction luminance run, in ms. */
export const MIN_OPPOSING_GAP_MS = 334;

/** Main-sequence length bounds per motion mode (Req 7.4, 8.3). */
export const SEQUENCE_BOUNDS_MS = {
  full: { min: 1200, max: 3000 },
  reduced: { min: 300, max: 1000 },
} as const;

/** Float slack so a track that `clampTrack` already spaced is left unchanged. */
const SPACING_SLACK_MS = 1e-6;

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

/* -------------------------------------------------------------------------- */
/* Track helpers (pure)                                                       */
/* -------------------------------------------------------------------------- */

function toUnit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** Time of the last keyframe in ms, or 0 for an empty track. */
export function trackDuration(track: readonly LuminanceKeyframe[]): number {
  let end = 0;
  for (const { t } of track) if (Number.isFinite(t)) end = Math.max(end, t);
  return end;
}

/**
 * Returns a flash-safe copy of `track`:
 *
 * - keyframes with a non-finite `t` are dropped, negative `t` becomes 0, and
 *   the rest are stably sorted by `t`;
 * - `luminance` is clamped into [0, 1] and `redFraction` into [0, 0.25];
 *   non-finite values become 0 (dark, no red);
 * - every one-direction luminance run is stretched to at least 334 ms by
 *   delaying the rest of the track (see the module comment for the proof).
 *
 * Pure and idempotent: a track that already satisfies the rules comes back
 * with identical values.
 */
export function clampTrack(
  track: readonly LuminanceKeyframe[],
): LuminanceKeyframe[] {
  const points = track
    .filter((k) => Number.isFinite(k.t))
    .map((k) => ({
      t: Math.max(0, k.t),
      luminance: toUnit(k.luminance),
      redFraction: Math.min(MAX_RED_FRACTION, toUnit(k.redFraction)),
    }))
    .sort((a, b) => a.t - b.t);

  const out: { t: number; luminance: number; redFraction: number }[] = [];
  let shift = 0;
  let direction = 0;
  let runStart = 0;
  let runEnd = 0;

  // Delays out[runEnd..] until the run [runStart, runEnd] spans the minimum.
  const closeRun = () => {
    const from = out[runStart];
    const to = out[runEnd];
    if (from === undefined || to === undefined) return;
    const deficit = MIN_OPPOSING_GAP_MS - (to.t - from.t);
    if (deficit <= SPACING_SLACK_MS) return;
    for (let i = runEnd; i < out.length; i += 1) {
      const point = out[i];
      if (point !== undefined) point.t += deficit;
    }
    shift += deficit;
  };

  points.forEach((point, index) => {
    const previous = out[index - 1];
    if (previous !== undefined) {
      const step = Math.sign(point.luminance - previous.luminance);
      if (step !== 0 && step !== direction) {
        if (direction !== 0) closeRun();
        direction = step;
        runStart = index - 1;
      }
      if (step !== 0) runEnd = index;
    }
    out.push({ ...point, t: point.t + shift });
  });
  if (direction !== 0) closeRun();

  return out;
}

/**
 * Maps a Challenge-relative Intensity_Level to a value in [min, max]
 * (Req 9.10). Level 0 gives the lower bound and level `total - 1` (N − 1)
 * gives the upper bound; level N and above also give the upper bound.
 *
 * - Always non-decreasing in `level`: if `min > max` the bounds are swapped.
 * - Strictly greater at N − 1 than at 0 whenever `total ≥ 2` and the bounds
 *   differ.
 * - `total ≤ 1` (or non-finite) maps level 0 to the lower bound and level 1
 *   up to the upper bound. A `NaN` level counts as level 0.
 *
 * @throws RangeError when `min` or `max` is not finite.
 */
export function scaleByIntensity(
  level: number,
  total: number,
  min: number,
  max: number,
): number {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new RangeError(
      `scaleByIntensity bounds must be finite: ${min}, ${max}`,
    );
  }
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  const span = Number.isFinite(total) && total > 1 ? total - 1 : 1;
  const safeLevel = Number.isNaN(level) ? 0 : level;
  const mapped = gsap.utils.mapRange(0, span, low, high, safeLevel);
  return gsap.utils.clamp(low, high, Number.isNaN(mapped) ? low : mapped);
}

/* -------------------------------------------------------------------------- */
/* Luminance binding                                                          */
/* -------------------------------------------------------------------------- */

const LIGHT = hexToRgb(color.bone);
const DARK = hexToRgb(color.abyss);

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * WCAG relative luminance of a full-screen bone layer at `opacity` over
 * abyss, composited in sRGB as browsers do. Strictly increasing in `opacity`.
 */
export function veilLuminance(opacity: number): number {
  const a = toUnit(opacity);
  const mix = (dark: number, light: number) => dark + (light - dark) * a;
  return (
    0.2126 * linearize(mix(DARK.r, LIGHT.r)) +
    0.7152 * linearize(mix(DARK.g, LIGHT.g)) +
    0.0722 * linearize(mix(DARK.b, LIGHT.b))
  );
}

const VEIL_MIN = veilLuminance(0);
const VEIL_MAX = veilLuminance(1);

/**
 * The veil opacity whose composite luminance equals `luminance`, clamped to
 * what bone over abyss can reach. Monotone non-decreasing; solved by
 * bisection (40 halvings, error below 1e-12).
 */
export function opacityForLuminance(luminance: number): number {
  if (!(luminance > VEIL_MIN)) return 0;
  if (luminance >= VEIL_MAX) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2;
    if (veilLuminance(mid) < luminance) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Default binding: the light layer's opacity follows the track. */
export function veilVars(luminance: number): gsap.TweenVars {
  return { opacity: opacityForLuminance(luminance) };
}

/**
 * Adds the track to `tl` as keyframes on `target`: the first keyframe's value
 * is set at time 0 (held until its `t`), and each later keyframe is reached
 * by a tween that starts at the previous keyframe's `t`. The track is passed
 * through `clampTrack` first. `toVars` must be monotone in luminance.
 */
export function bindLuminance(
  tl: gsap.core.Timeline,
  target: gsap.TweenTarget,
  track: readonly LuminanceKeyframe[],
  toVars: (luminance: number) => gsap.TweenVars = veilVars,
): void {
  const [first, ...rest] = clampTrack(track);
  if (first === undefined) return;
  tl.set(target, { ...toVars(first.luminance), immediateRender: true }, 0);
  let previous = first;
  for (const keyframe of rest) {
    tl.to(
      target,
      {
        ...toVars(keyframe.luminance),
        duration: (keyframe.t - previous.t) / 1000,
      },
      previous.t / 1000,
    );
    previous = keyframe;
  }
}

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Adds an opacity-only reveal of `targets` to `tl` at `positionSeconds`
 * (default 0). The duration is clamped into 300–1000 ms (a non-finite value
 * becomes 300). Returns the duration used, in ms.
 */
export function reducedReveal(
  tl: gsap.core.Timeline,
  targets: gsap.TweenTarget,
  durationMs: number,
  positionSeconds = 0,
): number {
  const { min, max } = SEQUENCE_BOUNDS_MS.reduced;
  const ms = gsap.utils.clamp(
    min,
    max,
    Number.isFinite(durationMs) ? durationMs : min,
  );
  tl.fromTo(
    targets,
    { autoAlpha: 0 },
    { autoAlpha: 1, duration: ms / 1000, ease: motionEase.sink.gsap },
    positionSeconds,
  );
  return ms;
}

/** Reads `(prefers-reduced-motion: reduce)` once through gsap.matchMedia(). */
export function prefersReducedMotionNow(): boolean {
  let reduce = false;
  const mm = gsap.matchMedia();
  try {
    mm.add({ reduce: REDUCE_QUERY }, (context) => {
      reduce = context.conditions?.reduce === true;
    });
  } catch {
    // No matchMedia (old browser, test DOM): the controller's flag decides.
  } finally {
    mm.revert();
  }
  return reduce;
}

/**
 * The motion mode `buildScareTimeline` will choose for this `flag`: reduced
 * if the controller's flag is set or the media query matches now. A variant
 * calls this first and passes the result as `reducedMotion`, so the track
 * and parameters it picks match the branch the toolkit builds (Property 7).
 */
export function resolveReducedMotion(flag: boolean): boolean {
  return flag || prefersReducedMotionNow();
}

/* -------------------------------------------------------------------------- */
/* Timeline builder                                                           */
/* -------------------------------------------------------------------------- */

/** What the `full` and `reduced` callbacks receive. */
export interface ScareBuildScope {
  readonly root: Element;
  /** The clamped track the toolkit already bound to the light layer. */
  readonly track: readonly LuminanceKeyframe[];
  readonly reduced: boolean;
}

export type ScareBranch = (
  tl: gsap.core.Timeline,
  scope: ScareBuildScope,
) => void;

export interface ScareTimelineOptions {
  readonly variantId: string;
  /** Called once, on the timeline's first update tick (Req 12.6). */
  readonly requestCue: (variantId: string) => void;
  /** Called once when the main sequence ends; never after `stop()`. */
  readonly onComplete: () => void;
  /** The controller's view of Reduced_Motion_Mode. */
  readonly reducedMotion: boolean;
  /** Full-motion choreography. */
  readonly full: ScareBranch;
  /** Reduced-motion choreography: opacity only, 300–1000 ms. */
  readonly reduced?: ScareBranch;
  /** Element whose opacity carries the track; default is a bone veil. */
  readonly lumaTarget?: Element;
}

export interface ScareTimeline {
  readonly timeline: gsap.core.Timeline;
  /** Which branch was built. */
  readonly reduced: boolean;
  /** Main-sequence length in ms. */
  readonly durationMs: number;
  /** Kills every tween and removes the veil. Idempotent; never throws. */
  stop(): void;
}

/** Thrown when a variant's timeline could not be built. */
export class ScareBuildError extends Error {
  readonly variantId: string;

  constructor(variantId: string, cause: unknown) {
    super(`Scare variant "${variantId}" failed to build its timeline`, {
      cause,
    });
    this.name = "ScareBuildError";
    this.variantId = variantId;
  }
}

function createVeil(root: Element): HTMLElement {
  const veil = root.ownerDocument.createElement("div");
  veil.setAttribute("aria-hidden", "true");
  veil.dataset.scareVeil = "";
  Object.assign(veil.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    backgroundColor: color.bone,
    opacity: "0",
  });
  root.append(veil);
  return veil;
}

/**
 * Builds and starts one scare's main sequence. See the module comment for the
 * branch choice, the luminance binding, and the failure contract.
 *
 * `stop()` kills the animations without reverting them: reverting would put
 * hidden art back to its CSS opacity for a frame, an unplanned light step
 * outside the tested track. The overlay unmount removes the art itself.
 *
 * @throws ScareBuildError when the timeline cannot be built.
 */
export function buildScareTimeline(
  root: Element,
  track: readonly LuminanceKeyframe[],
  opts: ScareTimelineOptions,
): ScareTimeline {
  const reduced = resolveReducedMotion(opts.reducedMotion);
  const safeTrack = clampTrack(track);
  let cued = false;
  let completed = false;
  let stopped = false;
  let veil: HTMLElement | null = null;
  const result: { timeline?: gsap.core.Timeline; error?: unknown } = {};

  const build = (): gsap.core.Timeline => {
    const tl = gsap.timeline({
      defaults: { ease: motionEase.sink.gsap },
      onUpdate() {
        if (cued || stopped) return;
        cued = true;
        try {
          opts.requestCue(opts.variantId);
        } catch {
          // A sound that fails to start is skipped (Req 12.17); visuals go on.
        }
      },
      onComplete() {
        if (completed || stopped) return;
        completed = true;
        opts.onComplete();
      },
    });
    const target = opts.lumaTarget ?? (veil = createVeil(root));
    bindLuminance(tl, target, safeTrack);
    const scope: ScareBuildScope = { root, track: safeTrack, reduced };
    if (reduced) opts.reduced?.(tl, scope);
    else opts.full(tl, scope);
    const minSeconds =
      (reduced ? SEQUENCE_BOUNDS_MS.reduced : SEQUENCE_BOUNDS_MS.full).min /
      1000;
    if (tl.duration() < minSeconds) tl.set({}, {}, minSeconds);
    return tl;
  };

  // GSAP leaves its global context active if the context function throws,
  // so the error is caught inside and rethrown after the context returns.
  const ctx = gsap.context(() => {
    try {
      result.timeline = build();
    } catch (error) {
      result.error = error ?? new Error("unknown build failure");
    }
  }, root);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      ctx.kill();
    } catch {
      // Killing is best effort; the overlay unmount removes the nodes anyway.
    }
    veil?.remove();
  };

  const { timeline } = result;
  if (result.error !== undefined || timeline === undefined) {
    stop();
    throw new ScareBuildError(opts.variantId, result.error);
  }

  return {
    timeline,
    reduced,
    durationMs: timeline.duration() * 1000,
    stop,
  };
}

/* -------------------------------------------------------------------------- */
/* Inspection                                                                 */
/* -------------------------------------------------------------------------- */

const NON_PROPERTY_KEYS = new Set([
  "autoRevert",
  "callbackScope",
  "data",
  "defaults",
  "delay",
  "duration",
  "ease",
  "id",
  "immediateRender",
  "inherit",
  "keyframes",
  "lazy",
  "overwrite",
  "parent",
  "paused",
  "repeat",
  "repeatDelay",
  "repeatRefresh",
  "reversed",
  "runBackwards",
  "stagger",
  "startAt",
  "yoyo",
  "yoyoEase",
]);

function propertyKeys(vars: object): string[] {
  return Object.keys(vars).filter(
    (key) => !NON_PROPERTY_KEYS.has(key) && !/^on[A-Z]/.test(key),
  );
}

/**
 * Every property animated by the tweens nested in `tl` (including
 * `keyframes` entries). Used to check that a reduced-motion timeline moves
 * nothing (no `x`, `y`, `scale`, or `rotation`).
 */
export function animatedProperties(tl: gsap.core.Timeline): Set<string> {
  const found = new Set<string>();
  for (const child of tl.getChildren(true, true, false)) {
    const vars: object = child.vars;
    propertyKeys(vars).forEach((key) => found.add(key));
    const keyframes: unknown = Reflect.get(vars, "keyframes");
    const frames: unknown[] = Array.isArray(keyframes)
      ? keyframes
      : keyframes
        ? [keyframes]
        : [];
    for (const frame of frames) {
      if (typeof frame === "object" && frame !== null) {
        propertyKeys(frame).forEach((key) => found.add(key));
      }
    }
  }
  return found;
}

/* -------------------------------------------------------------------------- */
/* SVG builders (call at play time only)                                      */
/* -------------------------------------------------------------------------- */

const SVG_NS = "http://www.w3.org/2000/svg";

/** Creates an SVG element with attributes and children. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | number>> = {},
  ...children: Node[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    element.setAttribute(name, String(value));
  }
  element.append(...children);
  return element;
}

/**
 * Appends a full-size, decorative `<svg>` to `parent`: `aria-hidden="true"`,
 * `focusable="false"`, scaled to cover the overlay.
 */
export function createSvgRoot(
  parent: Element,
  viewBox: string,
  attrs: Readonly<Record<string, string | number>> = {},
): SVGSVGElement {
  const root = svg("svg", {
    viewBox,
    width: "100%",
    height: "100%",
    preserveAspectRatio: "xMidYMid slice",
    ...attrs,
    "aria-hidden": "true",
    focusable: "false",
  });
  parent.append(root);
  return root;
}
