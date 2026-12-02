"use client";

import { useCallback, useLayoutEffect, useRef, type Ref } from "react";
import { copy } from "@/lib/content/copy";
import type { SoundPreference } from "@/lib/preference/store";

/**
 * The entrance controls (Req 2.5 to 2.9, 12.2).
 *
 * While the preference is `unset`: ENABLE SOUND and CONTINUE WITHOUT SOUND,
 * and no START. Once it is `enabled` or `disabled`: START YOUR NIGHTMARE only.
 *
 * Props contract:
 * - `preference`: the current Sound_Preference, from `useSoundPreference`.
 * - `onEnable`: called synchronously, first, inside the ENABLE SOUND click
 *   handler. The controller's `enableSound` runs `audio.unlock()` there, so
 *   the AudioContext starts within the User_Gesture (Req 2.6, 12.2).
 * - `onDisable`: called inside the CONTINUE WITHOUT SOUND click handler.
 * - `onStart`: called inside the START click handler. Repeat activations are
 *   ignored by the reducer, not here (Req 2.10).
 * - `startRef` / `enableRef` (optional): receive the START and ENABLE SOUND
 *   buttons, so the controller can focus them (load focus on ENABLE SOUND,
 *   and START after return-to-entrance).
 *
 * Focus decision: the move to START after a sound choice (Req 2.8) is owned
 * here, not by the controller. The click handlers flag the choice, and a
 * layout effect focuses START in the commit that mounts it, well inside
 * 600 ms and before the next paint. A restored
 * preference (initial mount, or the hydration re-render from `'unset'` to the
 * stored value) is not a choice, so it never steals focus. Task 7.10 must not
 * add a second focus move for this moment; it uses `startRef` only for the
 * other focus-map rows.
 */
export interface SoundPermissionProps {
  preference: SoundPreference;
  onEnable: () => void;
  onDisable: () => void;
  onStart: () => void;
  startRef?: Ref<HTMLButtonElement>;
  enableRef?: Ref<HTMLButtonElement>;
}

const buttonBase =
  "inline-flex min-h-(--layout-touch-target) min-w-(--layout-touch-target) cursor-pointer items-center justify-center rounded-sm border px-4 py-2 text-center font-body text-body leading-tight font-bold text-bone hover:border-blood";
const primaryButton = `${buttonBase} border-crimson-deep bg-crimson-deep`;
const secondaryButton = `${buttonBase} border-ash-dim bg-abyss`;

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
}

export function SoundPermission({
  preference,
  onEnable,
  onDisable,
  onStart,
  startRef,
  enableRef,
}: SoundPermissionProps) {
  const startButton = useRef<HTMLButtonElement | null>(null);
  // Set by a sound-choice click; consumed by the focus effect below.
  const choiceMade = useRef(false);

  const setStartButton = useCallback(
    (node: HTMLButtonElement | null) => {
      startButton.current = node;
      assignRef(startRef, node);
    },
    [startRef],
  );

  // A layout effect, so START takes focus in the same commit that removes the
  // clicked choice. Focus never rests on document.body across a paint
  // (Req 15.13).
  useLayoutEffect(() => {
    if (preference !== "unset" && choiceMade.current) {
      choiceMade.current = false;
      startButton.current?.focus();
    }
  }, [preference]);

  if (preference === "unset") {
    return (
      <div className="grid grid-cols-2 gap-(--layout-touch-gap)">
        <button
          ref={enableRef}
          type="button"
          className={primaryButton}
          onClick={() => {
            onEnable();
            choiceMade.current = true;
          }}
        >
          {copy.sound.enable}
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            onDisable();
            choiceMade.current = true;
          }}
        >
          {copy.sound.disable}
        </button>
      </div>
    );
  }

  return (
    <button
      ref={setStartButton}
      type="button"
      className={`${primaryButton} w-full`}
      onClick={onStart}
    >
      {copy.start}
    </button>
  );
}
