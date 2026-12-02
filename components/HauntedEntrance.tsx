"use client";

import { useId, type Ref } from "react";
import { copy } from "@/lib/content/copy";
import type { SoundPreference } from "@/lib/preference/store";
import { DISTORTION_CLASS } from "./DistortionFilter";
import { SoundPermission } from "./SoundPermission";

/**
 * Section 01, the Haunted Entrance (Req 1.3, 1.4, 1.9, 2.1, 2.2, 2.4, 14.6).
 *
 * Renders the wordmark as the page's only `<h1>`, the tagline and supporting
 * line, the entrance copy, the Tetum name-meaning branding with its pending
 * note, the Content_Warning, the Fiction_Notice, and `SoundPermission`. Every
 * string comes from the Brand_Copy_Module; none is inlined (Req 14.1, 19.1).
 *
 * Layout budget (Req 1.3, 1.4, 2.1, 2.4, 16.5). The section is `min-h-dvh`
 * and vertically centered. Every copy line is body size (16 px) or larger.
 * The order is: wordmark, tagline and supporting line, the entrance lines,
 * one scrim block holding the Content_Warning and Fiction_Notice, the sound
 * choices, and last the name-meaning colophon with the tais band. That keeps
 * the hero lines, the warning, the notice, and both choices inside a 320x800
 * portrait viewport. The colophon is branding, not a gate notice, so it may
 * sit below the fold on small screens. On short landscape viewports (height
 * up to 32rem, e.g. 640x360) the hero and the gate split into two columns so
 * the warning, notice, and choices still share the first viewport. `pt-16`
 * keeps the fixed Control_Bar clear of the wordmark (Req 16.9).
 *
 * It is presentational: it reads the preference and forwards gestures through
 * props. The ENABLE SOUND / CONTINUE WITHOUT SOUND / START handlers and the
 * focus move to START live in `SoundPermission`.
 */
export interface HauntedEntranceProps {
  preference: SoundPreference;
  onEnable: () => void;
  onDisable: () => void;
  onStart: () => void;
  startRef?: Ref<HTMLButtonElement>;
  enableRef?: Ref<HTMLButtonElement>;
}

const textBlock = "rounded-sm bg-scrim/95 px-3 py-2";

export function HauntedEntrance({
  preference,
  onEnable,
  onDisable,
  onStart,
  startRef,
  enableRef,
}: HauntedEntranceProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="relative flex min-h-dvh w-full flex-col items-center justify-center px-4 pt-16 pb-8"
    >
      <div className="grid w-full max-w-(--layout-column-hero) grid-cols-1 justify-items-center gap-4 text-center sm:gap-6 [@media(orientation:landscape)_and_(max-height:32rem)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:32rem)]:items-center [@media(orientation:landscape)_and_(max-height:32rem)]:gap-4">
        <div className="flex flex-col items-center gap-4 sm:gap-6">
          <header className="flex flex-col items-center gap-2">
            <h1
              id={headingId}
              className={`${DISTORTION_CLASS} font-display text-display leading-none font-black text-bone [@media(orientation:landscape)_and_(max-height:32rem)]:text-h2`}
            >
              {copy.wordmark}
            </h1>
            <p className="font-body text-lead leading-snug font-bold text-bone">
              {copy.tagline}
            </p>
            <p className="font-body text-body leading-snug text-ash">
              {copy.supporting}
            </p>
          </header>

          <div className="flex flex-col items-center gap-1">
            <p className="font-body text-body leading-snug font-bold text-bone">
              {copy.entrance.entered}
            </p>
            <p className="font-body text-body leading-snug text-ash">
              {copy.entrance.waiting}
            </p>
            <p className="font-body text-body leading-snug text-ash">
              {copy.entrance.dare}
            </p>
          </div>
        </div>

        <div className="flex w-full max-w-(--layout-column-text) flex-col gap-3">
          <div className={`${textBlock} flex flex-col gap-2 text-left`}>
            <p className="font-body text-body leading-snug text-ash">
              {copy.contentWarning}
            </p>
            <p className="font-body text-body leading-snug text-ash">
              {copy.fictionNotice}
            </p>
          </div>

          <SoundPermission
            preference={preference}
            onEnable={onEnable}
            onDisable={onDisable}
            onStart={onStart}
            startRef={startRef}
            enableRef={enableRef}
          />
        </div>

        <div className="flex flex-col items-center gap-3 [@media(orientation:landscape)_and_(max-height:32rem)]:col-span-2">
          <TaisMotif />
          <dl className="flex flex-col items-center gap-2">
            {copy.tetum.map((entry) => (
              <div
                key={entry.id}
                className={`${textBlock} flex flex-col items-center gap-1`}
              >
                <dt
                  className="font-body text-body leading-snug font-bold text-bone"
                  lang="tet"
                >
                  {entry.words}
                </dt>
                <dd className="font-body text-body leading-snug text-ash">
                  {entry.meaning}
                </dd>
                {entry.verification === "unverified" ? (
                  <dd className="font-body text-body leading-snug text-ash-dim">
                    {entry.pendingNote}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

/**
 * A tais-inspired geometric band, the one culturally grounded ornament
 * (Req 14.5). Decorative only, so it is hidden from assistive tech.
 */
function TaisMotif() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 120 12"
      className="h-3 w-40 text-ochre"
      preserveAspectRatio="none"
    >
      <g fill="currentColor">
        {Array.from({ length: 10 }, (_, i) => (
          <polygon
            key={i}
            points={`${i * 12 + 6},1 ${i * 12 + 11},6 ${i * 12 + 6},11 ${i * 12 + 1},6`}
          />
        ))}
      </g>
    </svg>
  );
}
