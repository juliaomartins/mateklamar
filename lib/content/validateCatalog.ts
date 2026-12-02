import type {
  ChallengePersonality,
  UncheckedChallenge,
} from "@/lib/content/types";

/** Every structural rule of the Challenge_Catalog (Req 4, 14.8). */
export type ValidationRule =
  | "challenge-count"
  | "option-count"
  | "correct-option"
  | "challenge-id"
  | "unique-challenge-id"
  | "unique-option-id"
  | "unique-option-label"
  | "title-length"
  | "scenario-length"
  | "question-length"
  | "option-label-length"
  | "personality-distinctness"
  | "no-tetum-words";

export interface ValidationIssue {
  rule: ValidationRule;
  /** Offending Challenge ids. More than one for pairwise and catalog-wide rules. */
  challengeIds: readonly string[];
  /** Names every offending Challenge id (quoted) and the rule. */
  message: string;
}

export const CHALLENGE_COUNT = { min: 4, max: 5 } as const;
export const OPTION_COUNT = { min: 3, max: 4 } as const;
export const TEXT_LIMITS = {
  title: 60,
  scenario: 600,
  question: 200,
  optionLabel: 120,
} as const;
/** Each pair of personalities must differ in at least this many parameters. */
export const MIN_PERSONALITY_DIFFERENCES = 2;

/** Standalone Tetum words that must not appear in Challenge text (Req 14.8). */
const TETUM_WORD = /\b(mate|klamar)\b/i;

const PERSONALITY_KEYS: readonly (keyof ChallengePersonality)[] = [
  "paletteShift",
  "typographyDistortion",
  "ambientLayer",
  "transitionStyle",
];

/** Length in Unicode code points, so one visible character counts once. */
function charCount(text: string): number {
  return Array.from(text).length;
}

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

/**
 * Pure structural validation of a Challenge_Catalog. Returns one issue per
 * violated rule per Challenge (or pair of Challenges); an empty array means the
 * catalog is valid.
 */
export function validateCatalog(
  catalog: readonly UncheckedChallenge[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const report = (
    rule: ValidationRule,
    challengeIds: readonly string[],
    detail: string,
  ): void => {
    const names = challengeIds.map((id) => `"${id}"`).join(", ");
    issues.push({
      rule,
      challengeIds,
      message: `Challenge ${names} failed rule "${rule}": ${detail}`,
    });
  };

  if (
    catalog.length < CHALLENGE_COUNT.min ||
    catalog.length > CHALLENGE_COUNT.max
  ) {
    report(
      "challenge-count",
      catalog.map((challenge) => challenge.id),
      `catalog has ${catalog.length} Challenges, expected ${CHALLENGE_COUNT.min}–${CHALLENGE_COUNT.max}`,
    );
  }

  const seenIds = new Set<string>();
  catalog.forEach((challenge, position) => {
    const { id, options } = challenge;
    const check = (failed: boolean, rule: ValidationRule, detail: string) => {
      if (failed) report(rule, [id], detail);
    };

    check(
      id.trim().length === 0,
      "challenge-id",
      `Challenge at position ${position} has an empty id`,
    );
    check(seenIds.has(id), "unique-challenge-id", "id is used more than once");
    seenIds.add(id);

    check(
      options.length < OPTION_COUNT.min || options.length > OPTION_COUNT.max,
      "option-count",
      `has ${options.length} options, expected ${OPTION_COUNT.min}–${OPTION_COUNT.max}`,
    );

    const correctMatches = options.filter(
      (option) => option.id === challenge.correctOptionId,
    ).length;
    check(
      correctMatches !== 1,
      "correct-option",
      `correctOptionId "${challenge.correctOptionId}" matches ${correctMatches} options, expected exactly 1`,
    );

    check(
      hasDuplicates(options.map((option) => option.id)),
      "unique-option-id",
      "two options share an id",
    );
    check(
      hasDuplicates(options.map((option) => option.label)),
      "unique-option-label",
      "two options share a label",
    );

    const checkLength = (
      text: string,
      max: number,
      rule: ValidationRule,
      field: string,
    ) =>
      check(
        text.trim().length === 0 || charCount(text) > max,
        rule,
        `${field} is ${charCount(text)} characters, expected 1–${max} non-blank`,
      );
    checkLength(challenge.title, TEXT_LIMITS.title, "title-length", "title");
    checkLength(
      challenge.scenario,
      TEXT_LIMITS.scenario,
      "scenario-length",
      "scenario",
    );
    checkLength(
      challenge.question,
      TEXT_LIMITS.question,
      "question-length",
      "question",
    );
    options.forEach((option) =>
      checkLength(
        option.label,
        TEXT_LIMITS.optionLabel,
        "option-label-length",
        `option "${option.id}" label`,
      ),
    );

    const texts = [
      challenge.title,
      challenge.scenario,
      challenge.question,
      ...options.map((option) => option.label),
    ];
    const tetumText = texts.find((text) => TETUM_WORD.test(text));
    check(
      tetumText !== undefined,
      "no-tetum-words",
      `contains the Tetum word "${tetumText?.match(TETUM_WORD)?.[0]}"`,
    );
  });

  for (let i = 0; i < catalog.length; i += 1) {
    for (let j = i + 1; j < catalog.length; j += 1) {
      const a = catalog[i];
      const b = catalog[j];
      const differences = PERSONALITY_KEYS.filter(
        (key) => a.personality[key] !== b.personality[key],
      ).length;
      if (differences < MIN_PERSONALITY_DIFFERENCES) {
        report(
          "personality-distinctness",
          [a.id, b.id],
          `personalities differ in ${differences} parameters, expected at least ${MIN_PERSONALITY_DIFFERENCES}`,
        );
      }
    }
  }

  return issues;
}
