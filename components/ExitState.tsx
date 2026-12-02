import { useId, type Ref } from "react";
import { copy } from "@/lib/content/copy";

/**
 * The exit screen, rendered on `/` when the Phase is `exited` (Req 11.5).
 *
 * Calm, silent, and flash-free by construction: a full-viewport abyss
 * surface with a heading, the Fiction_Notice, and one return control. It has
 * no animation hooks, no scare art, no audio requests, and no live region;
 * the controller makes the "horror has ended" announcement through the
 * shared LiveRegion (Req 11.6).
 *
 * Props contract:
 * - `onReturn`: called when the return control is activated. The controller
 *   dispatches RETURN_TO_ENTRANCE (Req 11.8).
 * - `returnRef` (optional): receives the return button. Task 7.10 registers
 *   it with the focus registry as `exit-return`, the focus target on entering
 *   `exited` (Req 11.6, 15.13).
 *
 * `pt-16` keeps the fixed Control_Bar (Mute only, in this Phase) clear of
 * the content (Req 16.9).
 */
export interface ExitStateProps {
  onReturn: () => void;
  returnRef?: Ref<HTMLButtonElement>;
}

export function ExitState({ onReturn, returnRef }: ExitStateProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-h-dvh w-full flex-col items-center justify-center bg-abyss px-4 pt-16 pb-8"
    >
      <div className="flex w-full max-w-(--layout-column-text) flex-col items-start gap-6">
        <h2
          id={headingId}
          className="font-display text-h2 leading-tight font-bold text-bone"
        >
          {copy.exit.heading}
        </h2>
        <p className="rounded-sm bg-scrim/95 px-3 py-2 font-body text-body leading-snug text-ash">
          {copy.fictionNotice}
        </p>
        <button
          ref={returnRef}
          type="button"
          className="inline-flex min-h-(--layout-touch-target) min-w-(--layout-touch-target) cursor-pointer items-center justify-center rounded-sm border border-ash-dim bg-abyss px-4 py-2 text-center font-body text-body leading-tight font-bold text-bone hover:border-blood"
          onClick={onReturn}
        >
          {copy.exit.return}
        </button>
      </div>
    </section>
  );
}
