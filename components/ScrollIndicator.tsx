"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { copy } from "@/lib/content/copy";
import { motionDuration, motionEase } from "@/lib/design/tokens";

export interface ScrollIndicatorProps {
  /** `false` fades the cue out within `motionDuration.quick` (240 ms, Req 3.3). */
  visible: boolean;
  /** Static cue with no drift and an instant fade (Req 8.4). */
  reducedMotion: boolean;
}

/** Distance in px the glyph drifts down on each breath. */
const DRIFT_PX = 12;

/**
 * The "keep scrolling" cue (Req 3.3). Decorative and `aria-hidden`: the descent
 * copy already tells screen-reader users to keep scrolling, so the visible cue
 * text is not read twice. It contains nothing focusable or interactive.
 *
 * Visibility is carried by a CSS class first, so the cue is correct even if
 * GSAP never runs; GSAP only smooths the change and drifts the glyph.
 */
export function ScrollIndicator({
  visible,
  reducedMotion,
}: ScrollIndicatorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const glyphRef = useRef<SVGSVGElement>(null);
  const shownRef = useRef(visible);

  // Fade when `visible` changes. The first run only records the initial state.
  useGSAP(
    () => {
      const root = rootRef.current;
      if (root === null || shownRef.current === visible) return;
      shownRef.current = visible;
      const to = visible ? 1 : 0;
      try {
        if (reducedMotion) {
          gsap.set(root, { autoAlpha: to });
        } else {
          gsap.fromTo(
            root,
            { autoAlpha: 1 - to },
            {
              autoAlpha: to,
              duration: motionDuration.quick / 1000,
              ease: motionEase.sink.gsap,
              overwrite: true,
            },
          );
        }
      } catch {
        // The opacity class already shows the right state.
      }
    },
    { dependencies: [visible], scope: rootRef },
  );

  // Slow downward drift of the glyph while shown, full motion only.
  useGSAP(
    () => {
      const glyph = glyphRef.current;
      if (!visible || reducedMotion || glyph === null) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        try {
          gsap.fromTo(
            glyph,
            { y: 0, autoAlpha: 1 },
            {
              y: DRIFT_PX,
              autoAlpha: 0.35,
              duration: motionDuration.cinematic / 1000,
              ease: motionEase.sink.gsap,
              repeat: -1,
              yoyo: true,
            },
          );
        } catch {
          // A static glyph is an acceptable cue.
        }
      });
      return () => mm.revert();
    },
    {
      dependencies: [visible, reducedMotion],
      scope: rootRef,
      revertOnUpdate: true,
    },
  );

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-visible={visible}
      className={`pointer-events-none flex flex-col items-center gap-3 select-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <span className="h-12 w-px bg-ash-dim/50" />
      <svg
        ref={glyphRef}
        viewBox="0 0 12 18"
        width="12"
        height="18"
        className="fill-none stroke-ochre"
        focusable="false"
      >
        <path d="M6 1 L11 6 L6 11 L1 6 Z" strokeWidth="1.25" />
        <path d="M6 11 L6 17" strokeWidth="1.25" />
      </svg>
      <span className="rounded-sm bg-scrim/92 px-3 py-1 font-body text-body text-ash">
        {copy.scrollIndicator}
      </span>
    </div>
  );
}
