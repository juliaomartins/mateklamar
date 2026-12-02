import { copy } from "@/lib/content/copy";
import type { Phase } from "@/lib/game/types";
import type { SoundPreference } from "@/lib/preference/store";
import { ExitIcon } from "./icons/ExitIcon";
import { SoundOffIcon } from "./icons/SoundOffIcon";
import { SoundOnIcon } from "./icons/SoundOnIcon";
import { ProgressIndicator } from "./ProgressIndicator";

/**
 * The persistent Control_Bar (Req 11.1, 11.2, 11.7, 12.7, 12.15, 15.9, 16.2,
 * 16.4, 16.9). Props-driven: it never imports the controller or a store, so
 * HorrorLanding wires `onToggleMute` and `onExit` to the controller.
 *
 * Visibility rules, each derived from props alone:
 * - Exit_Control: only in `descent`, `challenge`, `scaring`, and `complete`,
 *   the Phases that EXIT can leave (Req 11.1). Hidden in `entrance`, where
 *   there is no horror to leave yet, and in `exited` (Req 11.7).
 * - ProgressIndicator: in the same four Phases (Req 5.12). In `entrance` the
 *   count is always 0, and in `exited` the run is over, so it would be noise.
 * - Mute_Control: whenever the preference is `enabled` or `disabled`, in any
 *   Phase, including `entrance` and `exited` (Req 12.15). Unmuting in those
 *   two Phases starts no layers (Req 12.8), so the exit screen stays silent.
 * - Nothing visible (`entrance` or `exited` with the preference `unset`):
 *   render nothing at all, so no empty bar sits over the page.
 *
 * Layout. Fixed at the top, full width, stacked at `--z-control-bar` above
 * the scare overlay so Exit stays reachable during a scare (Req 11.2). The
 * top, left, and right padding is the larger of `--spacing-3` and the
 * safe-area inset, keeping every control inside the visible viewport on
 * notched devices (Req 16.4). The bar itself has no background and ignores
 * pointer events; only the progress pill and the two buttons take them, so
 * the bar covers no more than its own controls (Req 16.9). With 44 px
 * controls, 12 px above and 8 px below, the bar is 64 px tall, which matches
 * the `pt-16` clearance in the entrance and the sections.
 *
 * Controls are native `<button>` elements of at least 44x44 px with an 8 px
 * gap (Req 16.2). The icons are `aria-hidden`, so each accessible name comes
 * from `aria-label` alone. The Mute name states the action and the current
 * sound state, and there is no `aria-pressed` (Req 12.15, 15.9). Bone icons
 * on the scrim are 14.8:1 and the blood hover is 4.58:1, both above 3:1.
 */
export interface ControlBarProps {
  phase: Phase;
  preference: SoundPreference;
  solved: number;
  total: number;
  onToggleMute: () => void;
  onExit: () => void;
}

const ACTIVE_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  "descent",
  "challenge",
  "scaring",
  "complete",
]);

const controlButton =
  "pointer-events-auto inline-flex size-(--layout-touch-target) shrink-0 cursor-pointer items-center justify-center rounded-sm bg-scrim/95 text-bone hover:text-blood";

export function ControlBar({
  phase,
  preference,
  solved,
  total,
  onToggleMute,
  onExit,
}: ControlBarProps) {
  const active = ACTIVE_PHASES.has(phase);
  const showMute = preference !== "unset";

  if (!active && !showMute) {
    return null;
  }

  const soundOn = preference === "enabled";

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-(--z-control-bar) flex items-center gap-(--layout-touch-gap) pt-[max(var(--spacing-3),env(safe-area-inset-top))] pr-[max(var(--spacing-3),env(safe-area-inset-right))] pb-2 pl-[max(var(--spacing-3),env(safe-area-inset-left))]">
      {active ? (
        <div className="pointer-events-auto min-w-0">
          <ProgressIndicator solved={solved} total={total} />
        </div>
      ) : null}
      <div className="ml-auto flex items-center gap-(--layout-touch-gap)">
        {showMute ? (
          <button
            type="button"
            aria-label={soundOn ? copy.mute.on : copy.mute.off}
            className={controlButton}
            onClick={onToggleMute}
          >
            {soundOn ? (
              <SoundOnIcon className="size-6" />
            ) : (
              <SoundOffIcon className="size-6" />
            )}
          </button>
        ) : null}
        {active ? (
          <button
            type="button"
            aria-label={copy.exit.control}
            className={controlButton}
            onClick={onExit}
          >
            <ExitIcon className="size-6" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
