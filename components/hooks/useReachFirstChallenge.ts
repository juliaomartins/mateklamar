"use client";

import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type RefObject } from "react";

/**
 * Fires `onReach` once when the top edge of the first ChallengeSection reaches
 * the vertical midpoint of the viewport (Req 3.6). That is exactly
 * ScrollTrigger's `start: "top center"`.
 *
 * - `once: true` kills the trigger after it fires, and a guard ref makes sure
 *   `onReach` runs at most once per enable even if ScrollTrigger reports
 *   `onEnter` again.
 * - `enabled` should be `phase === "descent"`. Each time it turns on, a new
 *   trigger is created and the guard resets, so every Run gets one transition.
 * - The trigger lives in a `useGSAP` context and is reverted on unmount or when
 *   `enabled` changes.
 *
 * The caller passes `onReach` (for example, a dispatch of
 * `REACH_FIRST_CHALLENGE`); this hook knows nothing about the controller.
 * ScrollTrigger must already be registered (HorrorLanding does it once).
 */
export function useReachFirstChallenge(
  targetRef: RefObject<Element | null>,
  onReach: () => void,
  enabled: boolean,
): void {
  const onReachRef = useRef(onReach);
  const firedRef = useRef(false);

  useEffect(() => {
    onReachRef.current = onReach;
  }, [onReach]);

  useGSAP(
    () => {
      if (!enabled) return;
      const trigger = targetRef.current;
      if (trigger === null) return;
      firedRef.current = false;
      ScrollTrigger.create({
        trigger,
        start: "top center",
        once: true,
        onEnter: () => {
          if (firedRef.current) return;
          firedRef.current = true;
          onReachRef.current();
        },
      });
    },
    { dependencies: [enabled, targetRef], revertOnUpdate: true },
  );
}
