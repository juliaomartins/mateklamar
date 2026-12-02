"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ControlBar } from "@/components/ControlBar";
import { ExitState } from "@/components/ExitState";
import {
  ExperienceContext,
  type Experience,
} from "@/components/ExperienceContext";
import { focusRef } from "@/components/hooks/focusRef";
import { useGameSelector } from "@/components/hooks/useGameSelector";
import { useSoundPreference } from "@/components/hooks/useSoundPreference";
import { JumpScareEngine } from "@/components/JumpScareEngine";
import { LiveRegion } from "@/components/LiveRegion";
import { ScrollExperience } from "@/components/ScrollExperience";
import {
  createBrowserAudioContext,
  createHorrorAudioManager,
} from "@/lib/audio/HorrorAudioManager";
import type { HorrorAudioManager } from "@/lib/audio/types";
import { CHALLENGES } from "@/lib/content/challenges";
import {
  createDomFocus,
  createExperienceController,
  createLazyAudio,
  createLiveAnnouncer,
  type ExperienceController,
} from "@/lib/controller/ExperienceController";
import {
  selectIntensity,
  selectPendingVariantId,
  selectPhase,
  selectSolved,
  selectTotal,
} from "@/lib/game/selectors";
import { createGameStore } from "@/lib/game/store";
import type { Phase } from "@/lib/game/types";
import { createPreferenceStore } from "@/lib/preference/store";
import { createScareEngine, type ScareEngine } from "@/lib/scare/engine";
// Side effect: every Scare_Variant registers itself (Req 19.6).
import "@/lib/scare/variants";

// Registered once for the whole page. Safe under cacheComponents: plugin
// registration reads no clock or random source (design.md "Verified platform
// facts").
gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, useGSAP);

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

interface Runtime extends Experience {
  readonly audio: HorrorAudioManager;
  readonly scareEngine: ScareEngine;
}

/**
 * A new Run starts on REPLAY (`complete` to `challenge`) and on
 * RETURN_TO_ENTRANCE (`exited` to `entrance`). Variants that threw in the
 * last Run get another chance then (Req 18.6).
 */
function startsNewRun(previous: Phase, next: Phase): boolean {
  return (
    (previous === "complete" && next === "challenge") ||
    (previous === "exited" && next === "entrance")
  );
}

/**
 * Builds the stores, the Audio_Manager, the scare engine, and the
 * controller. Runs once, from a `useState` initializer, so it must read no
 * browser API: storage, the AudioContext, idle callbacks, and `Math.random`
 * are only reached through functions that gesture handlers and effects call
 * later.
 */
function createRuntime(): Runtime {
  const preferenceStore = createPreferenceStore(() => window.sessionStorage);
  const gameStore = createGameStore(CHALLENGES.length);
  const scareEngine = createScareEngine();
  const focus = createDomFocus();
  const live = createLiveAnnouncer();
  // Assigned below; the audio callback only runs after a gesture.
  let controller: ExperienceController | null = null;
  const audio = createLazyAudio(() =>
    createHorrorAudioManager({
      createContext: createBrowserAudioContext,
      preferenceStore,
      onUnavailable: () => controller?.soundUnavailable(),
    }),
  );
  controller = createExperienceController({
    gameStore,
    preferenceStore,
    audio,
    catalog: CHALLENGES,
    // Called only from `controller.select`, inside the answer click handler.
    rng: () => Math.random(),
    // Ready and not thrown this Run, never the fallback: `selectVariant`
    // returns the fallback only when this list is empty (Req 7.2, 7.12).
    getUsableVariantIds: () => scareEngine.usableIds(),
    focus,
    announce: live,
  });
  return {
    gameStore,
    preferenceStore,
    controller,
    focus,
    live,
    audio,
    scareEngine,
  };
}

export interface HorrorLandingProps {
  /**
   * Extra nodes rendered inside the Experience, after the sections. The page
   * passes none; tests use it for probes that read `useExperience()`.
   */
  children?: ReactNode;
}

/**
 * The single client root (design.md "Responsibilities and interfaces"). It
 * builds the runtime once, provides it to every section, and lays out the
 * page:
 *
 * ```
 * <header>  ControlBar (fixed; renders nothing while it has no control)
 * <main>    ScrollExperience, or ExitState in `exited`
 *           JumpScareEngine (renders the overlay only in `scaring`)
 *           LiveRegion (always mounted, so announcements are heard)
 * ```
 *
 * The JumpScareEngine sits directly in `<main>`, a sibling of the sections,
 * so no ancestor of its fixed overlay has a `transform`, `filter`, or
 * `contain` style (Req 16.8). Its retry goes through `controller.retry()`.
 *
 * The ControlBar sits outside `<main>` in the banner landmark, so it stays a
 * top-level sibling the scare overlay can leave un-inert (Req 11.2, 15.12).
 * `data-control-bar-region` on the `<header>` and `data-live-region` inside
 * LiveRegion are the markers JumpScareOverlay keeps out of its `inert`.
 * The wordmark in HauntedEntrance is the page's only `<h1>`.
 *
 * Scroll_Gate in `exited`: only ExitState and the ControlBar are rendered.
 * ScrollExperience unmounts, so every section's `useGSAP` context reverts its
 * tweens and ScrollTriggers (Req 11.4, 17.8). The controller stops all sound,
 * announces the exit, and focuses the `exit-return` control registered here
 * (Req 11.6, 15.13).
 */
export function HorrorLanding({ children }: HorrorLandingProps) {
  const [runtime] = useState(createRuntime);
  const {
    gameStore,
    preferenceStore,
    controller,
    focus,
    audio,
    live,
    scareEngine,
  } = runtime;
  const announcement = useSyncExternalStore(
    live.subscribe,
    live.getSnapshot,
    live.getServerSnapshot,
  );
  const phase = useGameSelector(gameStore, selectPhase);
  const solved = useGameSelector(gameStore, selectSolved);
  const total = useGameSelector(gameStore, selectTotal);
  const intensity = useGameSelector(gameStore, selectIntensity);
  const pendingVariantId = useGameSelector(gameStore, selectPendingVariantId);
  const preference = useSoundPreference(preferenceStore);
  // Read on the render that enters `scaring`; the scare keeps the value it
  // started with, so a mid-scare change applies to the next one (Req 8.9).
  const reducedMotion = controller.isReducedMotion();
  // Stable, so the overlay's Escape listener is not re-bound on every render.
  const retry = useCallback(() => controller.retry(), [controller]);
  const returnRef = useMemo(
    () => focusRef(focus, { kind: "exit-return" }),
    [focus],
  );

  // Req 11.9: returning from the exit screen starts at the top of the
  // Entrance_Section. This is a reset, not one of the two animated
  // programmatic scrolls (Req 3.5), so it is an instant jump. A layout effect
  // runs it after React mounts the entrance and before the browser paints,
  // so no frame shows the old scroll position. The controller focuses START
  // on the next frame, with `preventScroll`, so the two never fight.
  const previousPhase = useRef(phase);
  useLayoutEffect(() => {
    const previous = previousPhase.current;
    previousPhase.current = phase;
    if (previous === "exited" && phase === "entrance") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [phase]);

  // Scare assets prepare in idle time after load and never block gameplay
  // (Req 7.8). A new Run clears the variants that threw in the last one.
  useEffect(() => {
    scareEngine.preload();
    let previousRunPhase = gameStore.getState().phase;
    const unsubscribe = gameStore.subscribe(() => {
      const next = gameStore.getState().phase;
      if (startsNewRun(previousRunPhase, next)) scareEngine.resetRun();
      previousRunPhase = next;
    });
    return () => {
      unsubscribe();
      scareEngine.dispose();
    };
  }, [gameStore, scareEngine]);

  useEffect(() => {
    controller.connect();

    const motion =
      typeof window.matchMedia === "function"
        ? window.matchMedia(REDUCED_MOTION_QUERY)
        : null;
    const onMotionChange = () =>
      controller.setReducedMotion(motion?.matches ?? false);
    onMotionChange();
    motion?.addEventListener("change", onMotionChange);

    const onVisibilityChange = () =>
      controller.onVisibilityChange(document.hidden);
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      motion?.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller.dispose();
      audio.dispose();
    };
  }, [controller, audio]);

  return (
    <ExperienceContext value={runtime}>
      <header data-control-bar-region="">
        <ControlBar
          phase={phase}
          preference={preference}
          solved={solved}
          total={total}
          onToggleMute={() => controller.toggleMute()}
          onExit={() => controller.exit()}
        />
      </header>
      <main>
        {phase === "exited" ? (
          <ExitState
            onReturn={() => controller.returnToEntrance()}
            returnRef={returnRef}
          />
        ) : (
          <ScrollExperience />
        )}
        <JumpScareEngine
          engine={scareEngine}
          active={phase === "scaring"}
          variantId={pendingVariantId}
          intensity={intensity}
          reducedMotion={reducedMotion}
          soundEnabled={preference === "enabled"}
          onRetry={retry}
        />
        {children}
        <LiveRegion
          politeMessage={announcement.politeMessage}
          politeNonce={announcement.politeNonce}
          assertiveMessage={announcement.assertiveMessage}
          assertiveNonce={announcement.assertiveNonce}
        />
      </main>
    </ExperienceContext>
  );
}
