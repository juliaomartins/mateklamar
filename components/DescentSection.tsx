"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useId, useRef, type Ref } from "react";
import { copy } from "@/lib/content/copy";
import { motionDuration, motionEase } from "@/lib/design/tokens";
import { ScrollIndicator } from "./ScrollIndicator";

export interface DescentSectionProps {
  /** The controller's reduced-motion flag; the media query is also honored. */
  reducedMotion: boolean;
  /** `phase === "descent"`; hides the Scroll_Indicator once the Challenge is reached. */
  indicatorVisible: boolean;
  /** Ref to the "You are not alone." heading (`tabindex="-1"`). */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** Media conditions for the entrance; together they cover every environment. */
export const DESCENT_CONDITIONS = {
  full: "(prefers-reduced-motion: no-preference)",
  reduce: "(prefers-reduced-motion: reduce)",
} as const;

/** Rise distance in px for each line in full motion. */
const RISE_PX = 24;
/** Starting blur for the blur-to-sharp reveal. */
const START_BLUR = "blur(8px)";

type EntranceState = "idle" | "playing" | "done";

/**
 * Builds the descent entrance on `lines`.
 *
 * - Full motion: blur-to-sharp, rise, and fade, `cinematic` (1400 ms) per line
 *   staggered by `quick` (240 ms). Two lines total 1640 ms, inside the
 *   800–2000 ms window of Req 3.1.
 * - Reduced motion: opacity only over `instant` (120 ms), inside the 200 ms cap
 *   of Req 3.8.
 *
 * Hidden start states are applied here, never in CSS (Req 18.5).
 */
function buildEntrance(
  lines: Element[],
  reduced: boolean,
  callbacks: { onStart: () => void; onComplete: () => void },
): void {
  const tl = gsap.timeline({ ...callbacks });
  if (reduced) {
    tl.fromTo(
      lines,
      { autoAlpha: 0 },
      {
        autoAlpha: 1,
        duration: motionDuration.instant / 1000,
        ease: motionEase.emerge.gsap,
      },
    );
    return;
  }
  tl.fromTo(
    lines,
    { autoAlpha: 0, y: RISE_PX, filter: START_BLUR },
    {
      autoAlpha: 1,
      y: 0,
      filter: "blur(0px)",
      duration: motionDuration.cinematic / 1000,
      stagger: motionDuration.quick / 1000,
      ease: motionEase.emerge.gsap,
      clearProps: "filter",
    },
  );
}

/**
 * The First Descent scene (Req 3). Shows "You are not alone." and "Keep
 * scrolling. Whatever happens, do not look away." with the Scroll_Indicator.
 *
 * The section mounts when the phase enters `descent` (Scroll_Gate), so its
 * entrance starts on the phase change. The entrance plays once: `useGSAP` runs
 * only on mount, and if the media query changes later, an entrance that has
 * already started is not restarted (Req 3.9). Both lines are readable in CSS
 * without GSAP.
 */
export function DescentSection({
  reducedMotion,
  indicatorVisible,
  headingRef,
}: DescentSectionProps) {
  const rootRef = useRef<HTMLElement>(null);
  const entranceRef = useRef<EntranceState>("idle");
  const headingId = useId();

  useGSAP(
    () => {
      const root = rootRef.current;
      if (root === null) return;
      const lines = Array.from(root.querySelectorAll("[data-descent-line]"));
      const mm = gsap.matchMedia();
      mm.add(DESCENT_CONDITIONS, (context) => {
        // A started entrance is never replayed; a reverted one stays visible.
        if (entranceRef.current !== "idle") return;
        const reduced = reducedMotion || context.conditions?.reduce === true;
        try {
          buildEntrance(lines, reduced, {
            onStart: () => {
              entranceRef.current = "playing";
            },
            onComplete: () => {
              entranceRef.current = "done";
            },
          });
        } catch {
          // Leave the lines readable if the timeline could not be built.
          gsap.set(lines, {
            clearProps: "opacity,visibility,transform,filter",
          });
        }
      });
      return () => mm.revert();
    },
    { scope: rootRef },
  );

  return (
    <section
      ref={rootRef}
      aria-labelledby={headingId}
      data-section="descent"
      className="relative z-(--z-content) flex min-h-dvh flex-col items-center justify-center px-4 py-24"
    >
      <div className="flex w-full max-w-(--layout-column-text) flex-col gap-6 rounded-sm bg-scrim/92 p-8">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          data-descent-line=""
          className="font-display text-h2 text-bone"
        >
          {copy.descent.notAlone}
        </h2>
        <p data-descent-line="" className="font-body text-lead text-ash">
          {copy.descent.keepScrolling}
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-8 flex justify-center">
        <ScrollIndicator
          visible={indicatorVisible}
          reducedMotion={reducedMotion}
        />
      </div>
    </section>
  );
}
