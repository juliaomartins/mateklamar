import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { motionDuration, motionEase } from "@/lib/design/tokens";

/**
 * The programmatic scroll used by the only two automatic scrolls in the
 * Experience: START to the descent (Req 3.4) and replay to the first Challenge
 * (Req 10.8). Nothing else may scroll the page (Req 3.5).
 *
 * Call only from an event handler or effect: it reads layout and `window`.
 */

export interface ScrollToSectionOptions {
  /** Pixels to stop above the target. Added to the target's `scroll-margin-top`. Default 0. */
  offsetY?: number;
}

/** Full-motion scroll length: `motionDuration.cinematic` (1400 ms), within the 2000 ms limit. */
const SCROLL_SECONDS = motionDuration.cinematic / 1000;

let activeTween: gsap.core.Tween | null = null;

function scrollMarginTop(element: Element): number {
  const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop);
  return Number.isFinite(margin) ? margin : 0;
}

function documentTop(element: Element): number {
  return element.getBoundingClientRect().top + window.scrollY;
}

/**
 * Scrolls the window to `target`, an element or a y offset in pixels.
 *
 * - Full motion: one GSAP ScrollToPlugin tween over 1400 ms with the `sink`
 *   ease. `autoKill` sits inside `scrollTo` (where GSAP 3 reads it), so the
 *   Visitor's own scroll cancels the tween instead of fighting it.
 * - Reduced motion: one instant `window.scrollTo` jump with no tween (Req 3.8).
 *
 * While a previous scroll tween is still running, the call starts nothing and
 * returns that tween, so a repeated activation never starts a second automatic
 * scroll (Req 3.9).
 *
 * @returns the running tween, or `null` for the instant jump.
 */
export function scrollToSection(
  target: Element | number,
  reducedMotion: boolean,
  opts: ScrollToSectionOptions = {},
): gsap.core.Tween | null {
  if (activeTween !== null && activeTween.isActive()) return activeTween;
  activeTween = null;

  const margin = typeof target === "number" ? 0 : scrollMarginTop(target);
  const offsetY = (opts.offsetY ?? 0) + margin;

  if (reducedMotion) {
    const y = typeof target === "number" ? target : documentTop(target);
    window.scrollTo({ top: Math.max(0, y - offsetY), behavior: "instant" });
    return null;
  }

  // HorrorLanding registers the plugin once; registering again is a no-op and
  // keeps this function usable on its own.
  gsap.registerPlugin(ScrollToPlugin);
  activeTween = gsap.to(window, {
    scrollTo: { y: target, offsetY, autoKill: true },
    duration: SCROLL_SECONDS,
    ease: motionEase.sink.gsap,
    overwrite: "auto",
  });
  return activeTween;
}
