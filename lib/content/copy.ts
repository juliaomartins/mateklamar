/**
 * Brand_Copy_Module. Every Visitor-visible string other than Challenge content
 * (Req 14.1, 19.1). Pure data plus one string helper; imports nothing.
 *
 * Shape: the design table's dotted keys are nested objects, so `entrance.entered`
 * is read as `copy.entrance.entered` and `live.correct` as `copy.live.correct`.
 * Every leaf is a string. `copy.tetum` is the list of Tetum_Entries, the only
 * place Tetum words appear (Req 14.4, 14.9).
 *
 * Templates use `{name}` placeholders (`progress`, `live.correct`); fill them
 * with {@link fillTemplate}.
 */

/** Native-speaker verification state of a Tetum_Entry (Req 14.2). */
export type TetumVerification = "unverified" | "verified-by-native-speaker";

/** A Tetum branding entry with its English meaning beside it (Req 14.9). */
export interface TetumEntry {
  id: string;
  /** The Tetum words exactly as displayed. */
  words: string;
  /** The English meaning, shown in the same entry. */
  meaning: string;
  /** Defaults to `unverified` until a native speaker confirms it. */
  verification: TetumVerification;
  /** Shown next to the entry while `verification` is `unverified` (Req 14.3). */
  pendingNote: string;
}

const tetum: readonly TetumEntry[] = [
  {
    id: "name-meaning",
    words: "mate · klamar",
    meaning: '"mate" ≈ dead/death and "klamar" ≈ soul/spirit',
    verification: "unverified",
    pendingNote: "Translation pending native-speaker verification.",
  },
];

export const copy = {
  tagline: "You can scroll. But can you survive?",
  supporting: "Some things should never be awakened.",
  wordmark: "MATEKLAMAR",
  entrance: {
    entered: "YOU HAVE ENTERED MATEKLAMAR.",
    waiting: "Something is waiting below.",
    dare: "Do you dare to continue?",
  },
  sound: {
    enable: "ENABLE SOUND",
    disable: "CONTINUE WITHOUT SOUND",
  },
  start: "START YOUR NIGHTMARE",
  descent: {
    notAlone: "You are not alone.",
    keepScrolling: "Keep scrolling. Whatever happens, do not look away.",
  },
  scrollIndicator: "Scroll to descend",
  scare: {
    label: "Jump scare",
  },
  retry: "Try again",
  marker: {
    correct: "Correct",
    incorrect: "Wrong",
  },
  final: {
    survived: "YOU SURVIVED.",
    congrats: "Congratulations. You made it through MATEKLAMAR.",
    alone: "Thank you for visiting. But are you sure you're alone?",
  },
  replay: "Enter MATEKLAMAR again",
  exit: {
    control: "Exit the experience",
    heading: "You stepped out of the dark.",
    return: "Return to the entrance",
  },
  mute: {
    on: "Mute sound (sound is on)",
    off: "Unmute sound (sound is off)",
  },
  progress: "solved {solved} of {total}",
  contentWarning:
    "This experience contains sudden jump scares, intense but non-flashing imagery, and sound. It is designed to startle.",
  fictionNotice:
    "Every scenario in MATEKLAMAR is fiction. Nothing here depicts real Timorese folklore, spirits, or sacred practice.",
  live: {
    correct: "Correct. solved {solved} of {total}.",
    incorrect: "Wrong answer. A scare is playing; a retry control follows.",
    scare: "A scare is playing. A retry control will follow.",
    complete: "All challenges solved. The final revelation is unlocked.",
    exited: "The horror sequence has ended.",
    soundUnavailable: "Sound is unavailable.",
  },
  tetum,
} as const;

/**
 * Replaces every `{name}` placeholder in `template` with `values[name]`.
 *
 * A placeholder with no matching value throws an Error naming it, so a
 * missing value fails loudly in tests instead of reaching the Visitor as a
 * half-filled string. Values without a placeholder are ignored.
 */
export function fillTemplate(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    if (!Object.hasOwn(values, name)) {
      throw new Error(`fillTemplate: no value for placeholder {${name}}`);
    }
    return String(values[name]);
  });
}
