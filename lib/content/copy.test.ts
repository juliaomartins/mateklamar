import { describe, expect, it } from "vitest";

import { CHALLENGES } from "@/lib/content/challenges";
import { copy, fillTemplate } from "@/lib/content/copy";

/** Standalone Tetum words. "MATEKLAMAR" does not match because of `\b`. */
const TETUM_WORD = /\b(mate|klamar)\b/i;

/** Every string value in a nested copy object, with its dotted key. */
function flattenStrings(
  value: unknown,
  prefix = "",
): Array<[key: string, text: string]> {
  if (typeof value === "string") return [[prefix, value]];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenStrings(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Brand_Copy_Module", () => {
  it("holds the exact tagline and supporting line", () => {
    expect(copy.tagline).toBe("You can scroll. But can you survive?");
    expect(copy.supporting).toBe("Some things should never be awakened.");
  });

  it("holds every key and value from the design table", () => {
    const { tetum, ...strings } = copy;
    expect(tetum).toHaveLength(1);
    expect(strings).toEqual({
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
    });
  });

  it("keeps Tetum words out of every non-Tetum copy string", () => {
    const offenders = flattenStrings({ ...copy, tetum: [] }).filter(
      ([, text]) => TETUM_WORD.test(text),
    );
    expect(offenders).toEqual([]);
  });
});

describe("fillTemplate", () => {
  it("fills the progress template", () => {
    expect(fillTemplate(copy.progress, { solved: 2, total: 5 })).toBe(
      "solved 2 of 5",
    );
  });

  it("fills the live correct template", () => {
    expect(fillTemplate(copy.live.correct, { solved: 0, total: 4 })).toBe(
      "Correct. solved 0 of 4.",
    );
  });

  it("throws on a placeholder with no value, naming it", () => {
    expect(() => fillTemplate(copy.progress, { solved: 1 })).toThrow("{total}");
  });
});

describe("Tetum entry", () => {
  const [entry] = copy.tetum;

  it("is the single name-meaning entry, flagged unverified with its note", () => {
    expect(copy.tetum).toHaveLength(1);
    expect(entry).toEqual({
      id: "name-meaning",
      words: "mate · klamar",
      meaning: '"mate" ≈ dead/death and "klamar" ≈ soul/spirit',
      verification: "unverified",
      pendingNote: "Translation pending native-speaker verification.",
    });
  });

  it("pairs each Tetum word with its English meaning in the same entry", () => {
    expect(entry.words).toMatch(/\bmate\b/);
    expect(entry.words).toMatch(/\bklamar\b/);
    expect(entry.meaning).toContain('"mate" ≈ dead/death');
    expect(entry.meaning).toContain('"klamar" ≈ soul/spirit');
  });
});

describe("Challenge text", () => {
  it('contains no standalone Tetum word "mate" or "klamar"', () => {
    const offenders = CHALLENGES.flatMap((challenge) =>
      [
        challenge.title,
        challenge.scenario,
        challenge.question,
        ...challenge.options.map((option) => option.label),
      ]
        .filter((text) => TETUM_WORD.test(text))
        .map((text) => `${challenge.id}: ${text}`),
    );
    expect(offenders).toEqual([]);
  });

  it("the scan pattern catches standalone words but not the project name", () => {
    expect(TETUM_WORD.test("The Mate waits.")).toBe(true);
    expect(TETUM_WORD.test("klamar")).toBe(true);
    expect(TETUM_WORD.test("MATEKLAMAR")).toBe(false);
    expect(TETUM_WORD.test("checkmate, inmate")).toBe(false);
  });
});
