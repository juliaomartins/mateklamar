/**
 * ExperienceController (design.md "Architecture" and "Components and
 * Interfaces"). The one place where game-state transitions become side
 * effects: audio cues, focus moves, and live-region announcements.
 *
 * Effects layer: plain TypeScript, no React. Every dependency is injected, so
 * tests drive it with real stores, a fake Audio_Manager, and fake ports.
 *
 * Two kinds of entry point:
 * - **Gesture handlers** (`enableSound`, `start`, `select`, ...) run inside a
 *   click or key handler. A handler that needs sound calls `audio.unlock()`
 *   synchronously, before any dispatch, because browsers only let an
 *   AudioContext start inside a User_Gesture (Req 2.6, 12.2).
 * - **Transition effects** run from the game-store subscription. Each one
 *   compares the previous and next state, so effects follow what actually
 *   changed and a no-op event (which the store never notifies) does nothing.
 *
 * Transition-to-effect table (cues run only while the preference is
 * `enabled`; `stopAll`, suspend, and resume always run):
 *
 * | Transition                        | Audio                                   | Live region                      | Focus                     |
 * | --------------------------------- | --------------------------------------- | -------------------------------- | ------------------------- |
 * | entrance -> descent (START)       | startAmbience                           | none                             | stays on START            |
 * | enter challenge, or index changes | setPersonalityAmbient, setIntensity     | none                             | none                      |
 * | solved rises, not last            | playTick('unlock')                      | polite live.correct              | new Challenge heading     |
 * | solved rises to N (complete)      | playTick('unlock'), setIntensity(N)     | polite live.correct + complete   | Final_Reveal heading      |
 * | challenge -> scaring              | none (the scare engine asks for it)     | assertive live.incorrect, once   | scare overlay             |
 * | scaring -> challenge (RETRY)      | stopScareSounds (ambience keeps on)     | none                             | first Answer_Option       |
 * | any -> exited (EXIT)              | stopAll                                 | assertive live.exited            | exit return control       |
 * | exited -> entrance                | none                                    | none                             | START                     |
 * | complete -> challenge (REPLAY)    | setPersonalityAmbient, setIntensity(0)  | none                             | first Challenge heading   |
 *
 * Focus timing: the transition that moves focus also changes what React
 * renders (a new heading, the overlay, the exit screen). The move is
 * therefore scheduled with `requestAnimationFrame`, which fires after React
 * has committed the update from the same event and before the next paint, so
 * the target element exists and is registered. Only the latest scheduled move
 * runs; an older one still pending is dropped.
 */
import type { HorrorAudioManager } from "@/lib/audio/types";
import { resolveAnswer } from "@/lib/content/challenges";
import { copy, fillTemplate } from "@/lib/content/copy";
import type { AmbientLayerId, Challenge } from "@/lib/content/types";
import type { GameStore } from "@/lib/game/store";
import type { GameState, Phase } from "@/lib/game/types";
import type { PreferenceStore } from "@/lib/preference/store";
import { selectVariant } from "@/lib/scare/select";
import type { Rng } from "@/lib/scare/types";

// ---------------------------------------------------------------------------
// Focus

/** Every element the controller can move focus to (design.md "Focus map"). */
export type FocusTarget =
  | { readonly kind: "enable-sound" }
  | { readonly kind: "start" }
  | { readonly kind: "challenge-heading"; readonly index: number }
  | {
      readonly kind: "answer";
      readonly index: number;
      readonly option: number;
    }
  | { readonly kind: "scare-overlay" }
  | { readonly kind: "retry" }
  | { readonly kind: "final-heading" }
  | { readonly kind: "exit-return" };

/** Moves focus to a target. A target with no element is ignored. */
export interface FocusPort {
  focusTarget(target: FocusTarget): void;
}

/** A focus port backed by a registry of the elements components render. */
export interface DomFocus extends FocusPort {
  /**
   * Registers the element for `target` and returns an unregister function.
   * Unregistering removes the entry only if it still points at this element,
   * so a re-mounted element is never dropped by its predecessor's cleanup.
   */
  register(target: FocusTarget, element: HTMLElement): () => void;
}

function focusKey(target: FocusTarget): string {
  switch (target.kind) {
    case "challenge-heading":
      return `${target.kind}:${target.index}`;
    case "answer":
      return `${target.kind}:${target.index}:${target.option}`;
    default:
      return target.kind;
  }
}

/**
 * Creates the DOM focus registry. Components register their focusable
 * elements from ref callbacks; `focusTarget` focuses with
 * `preventScroll: true`, so a focus move never scrolls the page (Req 15.6).
 */
export function createDomFocus(): DomFocus {
  const elements = new Map<string, HTMLElement>();
  return {
    register(target, element) {
      const key = focusKey(target);
      elements.set(key, element);
      return () => {
        if (elements.get(key) === element) elements.delete(key);
      };
    },
    focusTarget(target) {
      const element = elements.get(focusKey(target));
      if (!element?.isConnected) return;
      element.focus({ preventScroll: true });
    },
  };
}

// ---------------------------------------------------------------------------
// Live announcements

/** Posts a message to the polite or the assertive live region. */
export interface AnnouncePort {
  polite(message: string): void;
  assertive(message: string): void;
}

/** What `LiveRegion` renders. A nonce bump re-announces identical text. */
export interface LiveAnnouncement {
  readonly politeMessage: string;
  readonly politeNonce: number;
  readonly assertiveMessage: string;
  readonly assertiveNonce: number;
}

/** An announce port that is also a `useSyncExternalStore` source. */
export interface LiveAnnouncer extends AnnouncePort {
  getSnapshot(): LiveAnnouncement;
  getServerSnapshot(): LiveAnnouncement;
  subscribe(listener: () => void): () => void;
}

const EMPTY_ANNOUNCEMENT: LiveAnnouncement = {
  politeMessage: "",
  politeNonce: 0,
  assertiveMessage: "",
  assertiveNonce: 0,
};

/**
 * Creates the announcement view behind `LiveRegion`. Every post replaces the
 * snapshot with a new object and bumps that region's nonce, so the same text
 * posted twice is announced twice (Req 15.7, 15.8).
 */
export function createLiveAnnouncer(): LiveAnnouncer {
  let snapshot = EMPTY_ANNOUNCEMENT;
  const listeners = new Set<() => void>();
  const publish = (next: LiveAnnouncement) => {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    polite(message) {
      publish({
        ...snapshot,
        politeMessage: message,
        politeNonce: snapshot.politeNonce + 1,
      });
    },
    assertive(message) {
      publish({
        ...snapshot,
        assertiveMessage: message,
        assertiveNonce: snapshot.assertiveNonce + 1,
      });
    },
    getSnapshot: () => snapshot,
    getServerSnapshot: () => EMPTY_ANNOUNCEMENT,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Audio

/**
 * Wraps an Audio_Manager factory so the manager is built on first use, and a
 * fresh one is built on the next use after `dispose()`. A disposed manager
 * stays inert forever, and React StrictMode disposes on its simulated
 * unmount, so without this the remounted page would be silent. `dispose()`
 * before first use does nothing.
 */
export function createLazyAudio(
  create: () => HorrorAudioManager,
): HorrorAudioManager {
  let current: HorrorAudioManager | null = null;
  const get = () => (current ??= create());
  return {
    unlock: () => get().unlock(),
    startAmbience: () => get().startAmbience(),
    setIntensity: (level) => get().setIntensity(level),
    setPersonalityAmbient: (id) => get().setPersonalityAmbient(id),
    playStinger: (variantId) => get().playStinger(variantId),
    playTick: (kind) => get().playTick(kind),
    playFinalSwell: () => get().playFinalSwell(),
    mute: () => get().mute(),
    unmute: (phase, intensity, personality) =>
      get().unmute(phase, intensity, personality),
    stopAll: () => get().stopAll(),
    stopScareSounds: () => get().stopScareSounds(),
    suspend: () => get().suspend(),
    resume: (phase, intensity, personality) =>
      get().resume(phase, intensity, personality),
    dispose() {
      const disposing = current;
      current = null;
      disposing?.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Controller

export interface ExperienceControllerDeps {
  gameStore: GameStore;
  preferenceStore: PreferenceStore;
  audio: HorrorAudioManager;
  catalog: readonly Challenge[];
  /** Random source for scare selection; called only inside `select`. */
  rng: Rng;
  /** Ids of the Scare_Variants that may play right now. */
  getUsableVariantIds: () => readonly string[];
  focus: FocusPort;
  announce: AnnouncePort;
  /**
   * Runs a focus move after React commits. Defaults to
   * `requestAnimationFrame`; tests pass a synchronous scheduler.
   */
  scheduleFocus?: (run: () => void) => void;
}

export interface ExperienceController {
  /** Subscribes to the game store. Idempotent. */
  connect(): void;
  /** Unsubscribes and drops a pending focus move. `connect()` may follow. */
  dispose(): void;

  // Gesture handlers: call these from click and key handlers only.
  enableSound(): void;
  disableSound(): void;
  start(): void;
  /** Resolves `optionId` against Challenge `index`; an unknown option does nothing. */
  select(index: number, optionId: string): void;
  retry(): void;
  toggleMute(): void;
  exit(): void;
  returnToEntrance(): void;
  replay(): void;

  // Engine and environment hooks.
  /** The scare engine shows the retry control; focus moves to it. */
  retryShown(): void;
  /** The scare engine asks for its variant's stinger (Req 12.6). */
  requestScareCue(variantId: string): void;
  /** The Final_Reveal sequence asks for the final swell. */
  playFinalSwell(): void;
  /** The Audio_Manager could not start; announced once per page load. */
  soundUnavailable(): void;
  onVisibilityChange(hidden: boolean): void;
  setReducedMotion(reduced: boolean): void;
  isReducedMotion(): boolean;
}

/** Phases in which a Challenge is on screen and its ambient bed plays. */
function inChallenge(phase: Phase): boolean {
  return phase === "challenge" || phase === "scaring";
}

const defaultScheduleFocus = (run: () => void) => {
  requestAnimationFrame(() => run());
};

export function createExperienceController({
  gameStore,
  preferenceStore,
  audio,
  catalog,
  rng,
  getUsableVariantIds,
  focus,
  announce,
  scheduleFocus = defaultScheduleFocus,
}: ExperienceControllerDeps): ExperienceController {
  let unsubscribe: (() => void) | null = null;
  let previous: GameState = gameStore.getState();
  let focusToken = 0;
  let hidden = false;
  let reducedMotion = false;
  let unavailableReported = false;

  const soundOn = () => preferenceStore.getClientSnapshot() === "enabled";

  /** Runs an audio cue only while sound is enabled (Req 12.3). */
  function cue(run: () => void): void {
    if (soundOn()) run();
  }

  function personalityOf(state: GameState): AmbientLayerId | null {
    if (!inChallenge(state.phase)) return null;
    return catalog[state.challengeIndex]?.personality.ambientLayer ?? null;
  }

  function moveFocus(target: FocusTarget): void {
    const token = ++focusToken;
    scheduleFocus(() => {
      if (token === focusToken) focus.focusTarget(target);
    });
  }

  function onTransition(prev: GameState, next: GameState): void {
    // Ambience starts with the descent (Req 12.5).
    if (prev.phase === "entrance" && next.phase === "descent") {
      cue(() => audio.startAmbience());
    }

    // A Challenge comes on screen: its ambient layer plus the intensity tier
    // (Req 9.4). RETRY stays on the same Challenge, so nothing changes.
    const enteredChallenge =
      inChallenge(next.phase) && !inChallenge(prev.phase);
    const personality = personalityOf(next);
    if (
      personality &&
      (enteredChallenge || prev.challengeIndex !== next.challengeIndex)
    ) {
      cue(() => {
        audio.setPersonalityAmbient(personality);
        audio.setIntensity(next.intensity);
      });
    } else if (prev.intensity !== next.intensity) {
      cue(() => audio.setIntensity(next.intensity));
    }

    // A correct answer (Req 5.4, 15.6, 15.7, 10.10).
    if (next.solved > prev.solved) {
      cue(() => audio.playTick("unlock"));
      const correct = fillTemplate(copy.live.correct, {
        solved: next.solved,
        total: next.total,
      });
      if (next.phase === "complete") {
        announce.polite(`${correct} ${copy.live.complete}`);
        moveFocus({ kind: "final-heading" });
      } else {
        announce.polite(correct);
        moveFocus({ kind: "challenge-heading", index: next.challengeIndex });
      }
    }

    // A scare starts. The engine requests the stinger on its first frame.
    if (next.phase === "scaring" && prev.phase !== "scaring") {
      announce.assertive(copy.live.incorrect);
      moveFocus({ kind: "scare-overlay" });
    }

    // A scare ends: its stinger may still be ringing, so cut it now
    // (Req 6.7). The ambience keeps playing. EXIT also runs stopAll below.
    if (prev.phase === "scaring" && next.phase !== "scaring") {
      audio.stopScareSounds();
    }

    // RETRY returns to the same Challenge (Req 15.5).
    if (prev.phase === "scaring" && next.phase === "challenge") {
      moveFocus({ kind: "answer", index: next.challengeIndex, option: 0 });
    }

    // EXIT ends the horror (Req 11.4, 11.6).
    if (next.phase === "exited" && prev.phase !== "exited") {
      audio.stopAll();
      announce.assertive(copy.live.exited);
      moveFocus({ kind: "exit-return" });
    }

    if (prev.phase === "exited" && next.phase === "entrance") {
      moveFocus({ kind: "start" });
    }

    // REPLAY: the Challenge-entry rule above already reset the intensity.
    if (prev.phase === "complete" && next.phase === "challenge") {
      moveFocus({ kind: "challenge-heading", index: 0 });
    }
  }

  function handleStoreChange(): void {
    const next = gameStore.getState();
    const prev = previous;
    previous = next;
    onTransition(prev, next);
  }

  return {
    connect() {
      if (unsubscribe) return;
      previous = gameStore.getState();
      unsubscribe = gameStore.subscribe(handleStoreChange);
    },
    dispose() {
      unsubscribe?.();
      unsubscribe = null;
      focusToken++;
    },

    enableSound() {
      // The preference is set first, so an unlock that fails synchronously
      // can still downgrade it to `disabled`.
      preferenceStore.set("enabled");
      void audio.unlock();
      moveFocus({ kind: "start" });
    },
    disableSound() {
      preferenceStore.set("disabled");
      moveFocus({ kind: "start" });
    },
    start() {
      if (soundOn()) void audio.unlock();
      gameStore.dispatch({ type: "START" });
    },
    select(index, optionId) {
      const challenge = catalog[index];
      if (!challenge) return;
      const resolution = resolveAnswer(challenge, optionId);
      if (resolution === "invalid") return;
      if (resolution === "correct") {
        gameStore.dispatch({ type: "ANSWER_CORRECT", index });
        return;
      }
      const variantId = selectVariant(
        getUsableVariantIds(),
        gameStore.getState().lastVariantId,
        rng,
      );
      gameStore.dispatch({ type: "ANSWER_INCORRECT", index, variantId });
    },
    retry() {
      gameStore.dispatch({ type: "RETRY" });
    },
    toggleMute() {
      if (soundOn()) {
        audio.mute();
        return;
      }
      // unmute() sets the preference and unlocks inside this gesture.
      const state = gameStore.getState();
      audio.unmute(state.phase, state.intensity, personalityOf(state));
    },
    exit() {
      gameStore.dispatch({ type: "EXIT" });
    },
    returnToEntrance() {
      gameStore.dispatch({ type: "RETURN_TO_ENTRANCE" });
    },
    replay() {
      gameStore.dispatch({ type: "REPLAY" });
    },

    retryShown() {
      moveFocus({ kind: "retry" });
    },
    requestScareCue(variantId) {
      cue(() => audio.playStinger(variantId));
    },
    playFinalSwell() {
      cue(() => audio.playFinalSwell());
    },
    soundUnavailable() {
      if (unavailableReported) return;
      unavailableReported = true;
      announce.polite(copy.live.soundUnavailable);
    },
    onVisibilityChange(nextHidden) {
      if (nextHidden === hidden) return;
      hidden = nextHidden;
      if (hidden) {
        audio.suspend();
        return;
      }
      const state = gameStore.getState();
      audio.resume(state.phase, state.intensity, personalityOf(state));
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    isReducedMotion: () => reducedMotion,
  };
}
