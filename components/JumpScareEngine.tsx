"use client";

import { catchError, type ErrorInfo } from "next/error";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useExperience } from "@/components/ExperienceContext";
import { focusRef } from "@/components/hooks/focusRef";
import { JumpScareOverlay } from "@/components/JumpScareOverlay";
import type { ScareEngine } from "@/lib/scare/engine";
import type { ScareHandle, ScareVariant } from "@/lib/scare/types";
import { startWatchdog } from "@/lib/scare/watchdog";

/**
 * The JumpScareEngine host (design.md "Jump-Scare Architecture"). While
 * `active`, it mounts the JumpScareOverlay, plays the pending variant into
 * it, and guarantees the scare ends with the retry control.
 *
 * One scare is one mount of `ActiveScare`: each activation (and each new
 * `variantId`) gets fresh state, and leaving `scaring` unmounts it, which
 * stops the variant, cancels the watchdog, and removes the overlay in the
 * same commit (EXIT within 200 ms, Req 8.7, 11.4; release within 100 ms,
 * Req 7.11).
 *
 * The retry control appears when the first of these happens:
 * - the variant calls `onMainSequenceEnd()` (Req 7.4);
 * - the 5000 ms watchdog fires: the scare is stopped first (Req 18.7);
 * - the variant throws, synchronously from `play()` (including the toolkit's
 *   `ScareBuildError`) or while rendering: the `catchError` boundary catches
 *   it, the variant is stopped, its art unmounts, and it is marked unusable
 *   for the Run (Req 18.6). Retry shows in the boundary's commit, well
 *   inside 1000 ms.
 *
 * Sound (Req 7.13): `requestCue` reaches `controller.requestScareCue` only
 * while `soundEnabled` is true at the moment of the cue, so with sound off
 * zero cues are requested. The controller gates on the preference too. The
 * visual timeline is the same either way. The scare never calls `stopAll`,
 * which would kill the ambience.
 *
 * Mounting: the host renders the overlay in place, so mount it where no
 * ancestor has a `transform`, `filter`, or `contain` style (Req 16.8).
 */
export interface JumpScareEngineProps {
  engine: ScareEngine;
  /** True while the Game_State_Machine is in `scaring`. */
  active: boolean;
  /** `pendingVariantId` from the game state. */
  variantId: string | null;
  intensity: number;
  reducedMotion: boolean;
  soundEnabled: boolean;
  onRetry: () => void;
}

export function JumpScareEngine({
  active,
  variantId,
  ...rest
}: JumpScareEngineProps) {
  if (!active) return null;
  return <ActiveScare key={variantId ?? ""} variantId={variantId} {...rest} />;
}

type ActiveScareProps = Omit<JumpScareEngineProps, "active">;

/** Values fixed when the scare starts (Req 8.9: motion applies to the next scare). */
interface ScareSession {
  readonly variant: ScareVariant | null;
  readonly intensity: number;
  readonly reducedMotion: boolean;
  readonly soundEnabled: boolean;
}

function ActiveScare({
  engine,
  variantId,
  intensity,
  reducedMotion,
  soundEnabled,
  onRetry,
}: ActiveScareProps) {
  const { controller, focus } = useExperience();
  const [session] = useState<ScareSession>(() => ({
    variant: engine.resolve(variantId),
    intensity,
    reducedMotion,
    soundEnabled,
  }));
  // With nothing to play, the scare is over before it starts (Req 7.12).
  const [retryVisible, setRetryVisible] = useState(session.variant === null);
  const handle = useRef<ScareHandle | null>(null);
  const sound = useRef(soundEnabled);

  useEffect(() => {
    sound.current = soundEnabled;
  }, [soundEnabled]);

  const containerRef = useMemo(
    () => focusRef(focus, { kind: "scare-overlay" }),
    [focus],
  );
  const retryRef = useMemo(() => focusRef(focus, { kind: "retry" }), [focus]);

  const stopScare = useCallback(() => {
    const current = handle.current;
    handle.current = null;
    current?.stop();
  }, []);

  // Set the moment retry is requested, before React commits it, so a
  // watchdog that fires in between cannot stop a scare that already ended.
  const retryRequested = useRef(false);
  const showRetry = useCallback(() => {
    retryRequested.current = true;
    setRetryVisible(true);
  }, []);

  const play = useCallback(
    (root: HTMLDivElement): ScareHandle | null => {
      const { variant } = session;
      if (variant === null) return null;
      let ended = false;
      const started = variant.play({
        root,
        intensity: session.intensity,
        reducedMotion: session.reducedMotion,
        soundEnabled: session.soundEnabled,
        requestCue(id) {
          if (!ended && sound.current) controller.requestScareCue(id);
        },
        onMainSequenceEnd() {
          if (!ended) showRetry();
        },
      });
      // Stops once, whoever asks first: the watchdog, the boundary, or unmount.
      const once: ScareHandle = {
        stop() {
          if (ended) return;
          ended = true;
          started.stop();
        },
      };
      handle.current = once;
      return once;
    },
    [session, controller, showRetry],
  );

  const onVariantError = useCallback(() => {
    stopScare();
    if (session.variant) engine.markThrown(session.variant.id);
    showRetry();
  }, [engine, session, stopScare, showRetry]);

  // Watchdog (Req 18.7): armed from the scare's start until retry shows.
  useEffect(() => {
    if (retryVisible) return;
    const watchdog = startWatchdog(() => {
      if (retryRequested.current) return;
      stopScare();
      showRetry();
    });
    return () => watchdog.cancel();
  }, [retryVisible, stopScare, showRetry]);

  useEffect(() => {
    if (retryVisible) controller.retryShown();
  }, [retryVisible, controller]);

  return (
    <JumpScareOverlay
      open
      retryVisible={retryVisible}
      onRetry={onRetry}
      containerRef={containerRef}
      retryRef={retryRef}
    >
      {session.variant ? (
        <VariantBoundary onError={onVariantError}>
          <VariantArt play={play} />
        </VariantBoundary>
      ) : null}
    </JumpScareOverlay>
  );
}

/**
 * The element the variant draws into. `play` runs in a layout effect, so the
 * scare starts in the commit that opens the overlay (Req 7.3) and a throw
 * from `play()` reaches the boundary like a render error. Unmounting stops
 * the variant and removes everything it appended.
 */
function VariantArt({
  play,
}: {
  play: (root: HTMLDivElement) => ScareHandle | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (root.current === null) return;
    const started = play(root.current);
    return () => started?.stop();
  }, [play]);
  return <div ref={root} data-scare-root="" className="absolute inset-0" />;
}

type VariantBoundaryProps = { onError: (error: unknown) => void };

/**
 * The variant's `catchError` boundary. Its fallback renders no art and
 * reports the error once from an effect, so the host's state update runs
 * after the failed subtree is gone.
 */
const VariantBoundary = catchError(function VariantFailed(
  { onError }: VariantBoundaryProps,
  { error }: ErrorInfo,
) {
  useEffect(() => {
    onError(error);
  }, [onError, error]);
  return null;
});
