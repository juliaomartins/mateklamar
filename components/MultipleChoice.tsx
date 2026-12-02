"use client";

import type { Ref } from "react";
import { copy } from "@/lib/content/copy";
import type { AnswerOption } from "@/lib/content/types";

/** The marker shown on the selected option, or no marker. */
export interface MultipleChoiceSelection {
  optionId: string | null;
  result: "correct" | "incorrect" | null;
}

export interface MultipleChoiceProps {
  /** The Challenge question; it names the option group (Req 15.2). */
  question: string;
  /** Deterministic id for the question element. Never random during render. */
  questionId: string;
  options: readonly AnswerOption[];
  selection: MultipleChoiceSelection;
  /** `true` while scaring or once solved. */
  disabled: boolean;
  onSelect: (id: string) => void;
  /** Receives the first option button, the retry focus target (Req 15.5). */
  firstOptionRef?: Ref<HTMLButtonElement>;
}

const optionBase =
  "flex min-h-(--layout-touch-target) w-full min-w-(--layout-touch-target) items-start justify-between gap-4 rounded-sm border bg-abyss px-4 py-3 text-left font-body text-body leading-snug text-bone enabled:cursor-pointer enabled:hover:border-blood disabled:cursor-default";

const optionBorder = {
  none: "border-ash-dim",
  correct: "border-bone",
  incorrect: "border-blood",
} as const;

function IncorrectIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      width="20"
      height="20"
      className="shrink-0 fill-none stroke-blood"
      data-marker-icon="incorrect"
    >
      <path d="M5 5 L15 15 M15 5 L5 15" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CorrectIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      width="20"
      height="20"
      className="shrink-0 fill-none stroke-bone"
      data-marker-icon="correct"
    >
      <path
        d="M4 10.5 L8.5 15 L16 5.5"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The Answer_Options of one Challenge (Req 5.1, 15.2, 12.13).
 *
 * One `role="group"` labelled by the question, holding one native button per
 * option, so each option is its own Tab stop with Enter and Space for free.
 *
 * Marker: the selected option shows text ("Correct" / "Wrong") plus an
 * `aria-hidden` icon, never color alone. The marker text sits inside the
 * button, so it is part of the button's accessible name: a screen reader
 * hears "<label> Wrong" on the option itself, and the outcome is visible
 * whether or not sound plays.
 *
 * Disabling uses native `disabled`. While scaring, the overlay owns the
 * interaction and a selection must produce no feedback (Req 5.6); once
 * solved, the answer is final and the correct marker stays (Req 5.7).
 * Native `disabled` blocks pointer and keyboard activation and removes the
 * buttons from the Tab order, while the labels and the marker stay in the
 * accessibility tree for reading.
 */
export function MultipleChoice({
  question,
  questionId,
  options,
  selection,
  disabled,
  onSelect,
  firstOptionRef,
}: MultipleChoiceProps) {
  return (
    <div className="flex flex-col gap-6">
      <p id={questionId} className="font-body text-lead text-bone">
        {question}
      </p>
      <div
        role="group"
        aria-labelledby={questionId}
        className="flex flex-col gap-3"
      >
        {options.map((option, position) => {
          const marked =
            selection.optionId === option.id ? selection.result : null;
          return (
            <button
              key={option.id}
              ref={position === 0 ? firstOptionRef : undefined}
              type="button"
              disabled={disabled}
              data-option-id={option.id}
              data-marker={marked ?? "none"}
              className={`${optionBase} ${optionBorder[marked ?? "none"]}`}
              onClick={() => onSelect(option.id)}
            >
              <span>{option.label}</span>{" "}
              {marked === "incorrect" && (
                <span className="inline-flex shrink-0 items-center gap-2 font-bold text-blood">
                  <IncorrectIcon />
                  {copy.marker.incorrect}
                </span>
              )}
              {marked === "correct" && (
                <span className="inline-flex shrink-0 items-center gap-2 font-bold text-bone">
                  <CorrectIcon />
                  {copy.marker.correct}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
