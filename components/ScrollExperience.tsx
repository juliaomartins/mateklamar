"use client";

import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChallengeSection, type ChallengeViewState } from "./ChallengeSection";
import { DescentSection } from "./DescentSection";
import { useExperience } from "./ExperienceContext";
import { HauntedEntrance } from "./HauntedEntrance";
import { focusRef } from "./hooks/focusRef";
import { useGameSelector } from "./hooks/useGameSelector";
import { useReachFirstChallenge } from "./hooks/useReachFirstChallenge";
import { useSoundPreference } from "./hooks/useSoundPreference";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import type { Challenge } from "@/lib/content/types";
import type { DomFocus } from "@/lib/controller/ExperienceController";
import {
  challengeIndexOf,
  deriveSections,
  hasSealedPassage,
} from "@/lib/game/sections";
import { selectPhase, selectSolved, selectTotal } from "@/lib/game/selectors";
import type { GameState, Phase } from "@/lib/game/types";
import { scrollToSection } from "@/lib/motion/scroll";

const selectChallengeIndex = (state: GameState): number => state.challengeIndex;

/** The last option the Visitor picked, kept only to show the scare marker. */
interface Selection {
  readonly index: number;
  readonly optionId: string;
}

const SOLVED: ChallengeViewState = {
  status: "solved",
  selectedOptionId: null,
  result: null,
};
const UNSOLVED: ChallengeViewState = {
  status: "unsolved",
  selectedOptionId: null,
  result: null,
};

/**
 * One Challenge's view state, derived from game state plus the last pick:
 *
 * - index below `solved`: solved (ChallengeSection shows the correct marker).
 * - current Challenge while `scaring`: disabled, with the "Wrong" marker on
 *   the option that started the scare.
 * - otherwise (current Challenge in `descent` or `challenge`): unsolved with
 *   no marker. RETRY returns the phase to `challenge`, so the marker clears
 *   with no extra bookkeeping.
 */
function challengeViewState(
  index: number,
  phase: Phase,
  solved: number,
  selection: Selection | null,
): ChallengeViewState {
  if (index < solved) return SOLVED;
  if (phase !== "scaring") return UNSOLVED;
  const picked = selection?.index === index ? selection.optionId : null;
  return {
    status: "scaring",
    selectedOptionId: picked,
    result: picked === null ? null : "incorrect",
  };
}

interface GatedChallengeProps {
  challenge: Challenge;
  index: number;
  total: number;
  state: ChallengeViewState;
  reducedMotion: boolean;
  focus: DomFocus;
  onSelect: (index: number, optionId: string) => void;
}

/** A ChallengeSection with its heading and first option registered for focus. */
function GatedChallenge({
  challenge,
  index,
  total,
  state,
  reducedMotion,
  focus,
  onSelect,
}: GatedChallengeProps) {
  const headingRef = useMemo(
    () => focusRef(focus, { kind: "challenge-heading", index }),
    [focus, index],
  );
  const firstOptionRef = useMemo(
    () => focusRef(focus, { kind: "answer", index, option: 0 }),
    [focus, index],
  );
  const select = useCallback(
    (optionId: string) => onSelect(index, optionId),
    [onSelect, index],
  );
  return (
    <ChallengeSection
      challenge={challenge}
      index={index}
      total={total}
      state={state}
      onSelect={select}
      headingRef={headingRef}
      firstOptionRef={firstOptionRef}
      reducedMotion={reducedMotion}
    />
  );
}

/**
 * Placeholder for the Final_Reveal_Section: one heading, registered as the
 * `final-heading` focus target, and no controls. Task 11.2 replaces it with
 * FinalReveal.
 */
function FinalRevealStub({ focus }: { focus: DomFocus }) {
  const headingId = useId();
  const headingRef = useMemo(
    () => focusRef(focus, { kind: "final-heading" }),
    [focus],
  );
  return (
    <section
      aria-labelledby={headingId}
      data-section="final"
      className="relative z-(--z-content) flex min-h-(--layout-section-height) flex-col items-center justify-center px-4 py-24"
    >
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="rounded-sm bg-scrim/92 px-6 py-4 text-center font-display text-h2 text-bone"
      >
        {copy.final.survived}
      </h2>
    </section>
  );
}

/**
 * The decorative cap below the last rendered section. It is `aria-hidden`,
 * `inert`, and holds no focusable element, so nothing past the gate can be
 * reached by scrolling, Tab, or a screen reader (Req 2.11, 15.11).
 */
function SealedPassage() {
  return (
    <div
      aria-hidden="true"
      inert
      data-sealed-passage=""
      className="relative z-(--z-sealed-passage) flex min-h-48 items-start justify-center bg-(image:--gradient-ember-glow) pt-12"
    >
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 48 48"
        className="h-12 w-12 fill-none stroke-crimson-deep"
      >
        <circle cx="24" cy="24" r="20" strokeWidth="1.5" />
        <path
          d="M24 8 L24 40 M10 24 L38 24 M14 14 L34 34 M34 14 L14 34"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

/**
 * The Scroll_Gate (design.md "Scroll_Gate rendering rule"). Renders exactly
 * the sections `deriveSections` lists, then the sealed passage while
 * anything is still locked. Locked sections are never rendered, so they are
 * absent from the DOM, the accessibility tree, and the Tab order (Req 1.2,
 * 2.11, 3.7, 5.8, 15.11). In `exited` it renders nothing; HorrorLanding
 * shows ExitState instead.
 *
 * Decisions:
 * - Focus has one owner, the controller. This component only registers the
 *   focus targets (START, ENABLE SOUND, each Challenge heading and first
 *   option, the final heading) with the DomFocus registry. When `solved`
 *   rises, the controller focuses the new heading on the next frame with
 *   `preventScroll: true` (Req 15.6), so this component must not focus it a
 *   second time.
 * - After `solved` rises, `ScrollTrigger.refresh()` runs on the next frame,
 *   once the new section has laid out, so triggers below the unlock point
 *   are re-measured (Req 5.4).
 * - The START scroll to the descent lives here, not in the controller: it
 *   needs the descent element, which exists only after React commits the
 *   `entrance` to `descent` change. An effect on that phase change is the
 *   first moment the element can be measured.
 * - `reducedMotion` is read from the controller once per render. The
 *   controller does not notify, so a media-query change shows up at the next
 *   re-render. The START scroll re-reads it at scroll time, and
 *   DescentSection also honors the media query through `gsap.matchMedia()`.
 * - `REACH_FIRST_CHALLENGE` comes from a ScrollTrigger, not a gesture, so it
 *   is dispatched to the store directly; the controller sees it through its
 *   store subscription like any other transition.
 */
export function ScrollExperience() {
  const { gameStore, preferenceStore, controller, focus } = useExperience();
  const phase = useGameSelector(gameStore, selectPhase);
  const solved = useGameSelector(gameStore, selectSolved);
  const challengeIndex = useGameSelector(gameStore, selectChallengeIndex);
  const total = useGameSelector(gameStore, selectTotal);
  const preference = useSoundPreference(preferenceStore);
  const reducedMotion = controller.isReducedMotion();

  const sections = useMemo(
    () => deriveSections({ phase, total, challengeIndex }),
    [phase, total, challengeIndex],
  );

  const [selection, setSelection] = useState<Selection | null>(null);
  const select = useCallback(
    (index: number, optionId: string) => {
      setSelection({ index, optionId });
      controller.select(index, optionId);
    },
    [controller],
  );

  const startRef = useMemo(() => focusRef(focus, { kind: "start" }), [focus]);
  const enableRef = useMemo(
    () => focusRef(focus, { kind: "enable-sound" }),
    [focus],
  );

  const descentRef = useRef<HTMLDivElement>(null);
  const firstChallengeRef = useRef<HTMLDivElement>(null);

  const reachFirstChallenge = useCallback(
    () => gameStore.dispatch({ type: "REACH_FIRST_CHALLENGE" }),
    [gameStore],
  );
  useReachFirstChallenge(
    firstChallengeRef,
    reachFirstChallenge,
    phase === "descent",
  );

  // START: the one programmatic scroll to the descent (Req 3.4). It runs
  // after the commit that mounts DescentSection, so the target exists.
  const previousPhase = useRef(phase);
  useEffect(() => {
    const previous = previousPhase.current;
    previousPhase.current = phase;
    const descent = descentRef.current;
    if (previous === "entrance" && phase === "descent" && descent) {
      scrollToSection(descent, controller.isReducedMotion());
    }
  }, [phase, controller]);

  // Re-measure ScrollTriggers once the unlocked section has laid out. The
  // baseline moves only when the refresh runs, so a StrictMode re-run of
  // this effect (which cancels the first frame) schedules it again.
  const refreshedSolved = useRef(solved);
  useEffect(() => {
    if (solved <= refreshedSolved.current) {
      refreshedSolved.current = solved;
      return;
    }
    const frame = requestAnimationFrame(() => {
      refreshedSolved.current = solved;
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(frame);
  }, [solved]);

  if (sections.length === 0) return null;

  return (
    <div data-scroll-experience="">
      {sections.map((id) => {
        if (id === "entrance") {
          return (
            <HauntedEntrance
              key={id}
              preference={preference}
              onEnable={() => controller.enableSound()}
              onDisable={() => controller.disableSound()}
              onStart={() => controller.start()}
              startRef={startRef}
              enableRef={enableRef}
            />
          );
        }
        if (id === "descent") {
          return (
            <div key={id} ref={descentRef} data-gate-section={id}>
              <DescentSection
                reducedMotion={reducedMotion}
                indicatorVisible={phase === "descent"}
              />
            </div>
          );
        }
        if (id === "final") {
          return <FinalRevealStub key={id} focus={focus} />;
        }
        const index = challengeIndexOf(id);
        const challenge = index === null ? undefined : CHALLENGES[index];
        if (index === null || !challenge) return null;
        return (
          // The wrapper is the first Challenge's ScrollTrigger target; its
          // top edge is the section's top edge.
          <div
            key={challenge.id}
            ref={index === 0 ? firstChallengeRef : undefined}
            data-gate-section={id}
          >
            <GatedChallenge
              challenge={challenge}
              index={index}
              total={total}
              state={challengeViewState(index, phase, solved, selection)}
              reducedMotion={reducedMotion}
              focus={focus}
              onSelect={select}
            />
          </div>
        );
      })}
      {hasSealedPassage({ phase }) && <SealedPassage />}
    </div>
  );
}
