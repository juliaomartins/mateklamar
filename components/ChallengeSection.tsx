"use client";

import type { Ref } from "react";
import type { Challenge, PaletteShiftToken } from "@/lib/content/types";
import { DISTORTION_CLASS } from "./DistortionFilter";
import { MultipleChoice, type MultipleChoiceSelection } from "./MultipleChoice";

/** What the parent knows about one Challenge's progress. */
export interface ChallengeViewState {
  status: "unsolved" | "scaring" | "solved";
  /** The option the Visitor picked; `null` after a retry clears the marker. */
  selectedOptionId: string | null;
  result: "correct" | "incorrect" | null;
}

export interface ChallengeSectionProps {
  challenge: Challenge;
  /** 0-based position in the Challenge_Catalog. */
  index: number;
  /** N, the Challenge count. */
  total: number;
  state: ChallengeViewState;
  onSelect: (optionId: string) => void;
  /** The `tabindex="-1"` heading, focused when the section unlocks (Req 15.6). */
  headingRef?: Ref<HTMLHeadingElement>;
  /** The first Answer_Option, focused after a retry (Req 15.5). */
  firstOptionRef?: Ref<HTMLButtonElement>;
  /** Exposed as `data-motion` for the entrance transition (task 10.4). */
  reducedMotion: boolean;
}

/**
 * Full class names per palette tint, written out so Tailwind's scanner sees
 * every one. Building `bg-${token}` at runtime would emit no CSS.
 */
const PALETTE_BACKGROUND: Record<PaletteShiftToken, string> = {
  "bg-door": "bg-bg-door",
  "bg-whisper": "bg-bg-whisper",
  "bg-visitor": "bg-bg-visitor",
  "bg-warning": "bg-bg-warning",
  "bg-final": "bg-bg-final",
};

/**
 * The solved state always shows the correct marker on the correct option,
 * whatever the parent last recorded (Req 5.7).
 */
function toSelection(
  challenge: Challenge,
  state: ChallengeViewState,
): MultipleChoiceSelection {
  if (state.status === "solved") {
    return { optionId: challenge.correctOptionId, result: "correct" };
  }
  if (state.selectedOptionId === null) {
    return { optionId: null, result: null };
  }
  return { optionId: state.selectedOptionId, result: state.result };
}

/**
 * One Challenge scene (Req 4.7, 5.1, 9.5, 9.7).
 *
 * Personality reaches three places only: the section background tint, the
 * display heading (`data-distortion` plus `DISTORTION_CLASS`, the filter
 * from `DistortionFilter`), and the section's `data-transition` (task 10.4). Scenario,
 * question, and options are body text with no distortion hooks.
 *
 * Content is fully visible in CSS. This component adds no animation.
 */
export function ChallengeSection({
  challenge,
  index,
  total,
  state,
  onSelect,
  headingRef,
  firstOptionRef,
  reducedMotion,
}: ChallengeSectionProps) {
  const { personality } = challenge;
  const headingId = `challenge-${challenge.id}-title`;
  const questionId = `challenge-${challenge.id}-question`;

  return (
    <section
      aria-labelledby={headingId}
      data-section="challenge"
      data-challenge-id={challenge.id}
      data-challenge-index={index}
      data-final-challenge={index === total - 1}
      data-transition={personality.transitionStyle}
      data-motion={reducedMotion ? "reduced" : "full"}
      className={`relative z-(--z-content) flex min-h-(--layout-section-height) flex-col items-center justify-center px-4 py-24 ${PALETTE_BACKGROUND[personality.paletteShift]}`}
    >
      <div className="flex w-full max-w-(--layout-column-text) flex-col gap-8 rounded-sm bg-scrim/92 p-6 text-left sm:p-8">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          data-distortion={personality.typographyDistortion}
          className={`${DISTORTION_CLASS} font-display text-h2 leading-tight text-bone`}
        >
          {challenge.title}
        </h2>
        <p className="font-body text-body leading-relaxed text-bone">
          {challenge.scenario}
        </p>
        <MultipleChoice
          question={challenge.question}
          questionId={questionId}
          options={challenge.options}
          selection={toSelection(challenge, state)}
          disabled={state.status !== "unsolved"}
          onSelect={onSelect}
          firstOptionRef={firstOptionRef}
        />
      </div>
    </section>
  );
}
