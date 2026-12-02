import { describe, expect, it } from "vitest";

import { CHALLENGES, resolveAnswer } from "@/lib/content/challenges";
import type {
  AnswerOption,
  AnswerOptions,
  UncheckedChallenge,
} from "@/lib/content/types";
import {
  validateCatalog,
  type ValidationIssue,
  type ValidationRule,
} from "@/lib/content/validateCatalog";

/** `true` when an options list of type T is assignable to `AnswerOptions`. */
type Accepts<T> = [T] extends [AnswerOptions] ? true : false;

/** A mutable deep copy of the real catalog, used as the base for bad catalogs. */
function copyCatalog(): UncheckedChallenge[] {
  return CHALLENGES.map((challenge) => ({
    ...challenge,
    options: challenge.options.map((option) => ({ ...option })),
    personality: { ...challenge.personality },
  }));
}

/** Copy of the real catalog with one Challenge patched. */
function withPatch(
  index: number,
  patch: Partial<UncheckedChallenge>,
): UncheckedChallenge[] {
  const catalog = copyCatalog();
  catalog[index] = { ...catalog[index], ...patch };
  return catalog;
}

const option = (id: string, label: string): AnswerOption => ({ id, label });

function expectIssue(
  issues: ValidationIssue[],
  rule: ValidationRule,
  challengeId: string,
): void {
  const match = issues.find(
    (issue) =>
      issue.rule === rule &&
      issue.challengeIds.includes(challengeId) &&
      issue.message.includes(`"${challengeId}"`) &&
      issue.message.includes(rule),
  );
  expect(
    match,
    `expected an issue for rule "${rule}" naming "${challengeId}", got ${JSON.stringify(issues)}`,
  ).toBeDefined();
}

describe("Challenge_Catalog", () => {
  it("passes every validation rule with zero issues", () => {
    expect(validateCatalog(CHALLENGES)).toEqual([]);
  });

  it("defines the five Challenges in a fixed order", () => {
    expect(CHALLENGES.map((challenge) => challenge.title)).toEqual([
      "The Forbidden Door",
      "The Whispering Room",
      "The Unknown Visitor",
      "The Last Warning",
      "The Final Choice",
    ]);
  });

  it("types options as a 3- or 4-tuple so other counts fail tsc", () => {
    // Each constant's annotated type is computed by the compiler. If
    // `AnswerOptions` ever accepted 2 or 5 options, the literal on the right
    // would no longer match and `tsc --noEmit` would fail.
    type O = AnswerOption;
    const two: Accepts<readonly [O, O]> = false;
    const three: Accepts<readonly [O, O, O]> = true;
    const four: Accepts<readonly [O, O, O, O]> = true;
    const five: Accepts<readonly [O, O, O, O, O]> = false;
    expect([two, three, four, five]).toEqual([false, true, true, false]);
  });
});

describe("resolveAnswer", () => {
  const challenge = CHALLENGES[0];

  it("returns 'correct' for the correct option id", () => {
    expect(resolveAnswer(challenge, challenge.correctOptionId)).toBe("correct");
  });

  it("returns 'incorrect' for an existing wrong option id", () => {
    const wrong = challenge.options.find(
      (candidate) => candidate.id !== challenge.correctOptionId,
    );
    expect(wrong).toBeDefined();
    expect(resolveAnswer(challenge, wrong!.id)).toBe("incorrect");
  });

  it("returns 'invalid' for unknown option ids", () => {
    expect(resolveAnswer(challenge, "zz")).toBe("invalid");
    expect(resolveAnswer(challenge, "")).toBe("invalid");
  });
});

describe("validateCatalog rejects each rule violation", () => {
  const first = CHALLENGES[0];
  const second = CHALLENGES[1];

  it("challenge-count: fewer than 4 Challenges", () => {
    const catalog = copyCatalog().slice(0, 3);
    const issues = validateCatalog(catalog);
    for (const challenge of catalog) {
      expectIssue(issues, "challenge-count", challenge.id);
    }
  });

  it("challenge-count: more than 5 Challenges", () => {
    const catalog = copyCatalog();
    catalog.push({
      ...catalog[0],
      id: "sixth-room",
      personality: {
        paletteShift: "bg-final",
        typographyDistortion: "low-slow-warp",
        ambientLayer: "whisper-bed",
        transitionStyle: "slow-push-in-zoom",
      },
    });
    expectIssue(validateCatalog(catalog), "challenge-count", "sixth-room");
  });

  it("option-count: fewer than 3 options", () => {
    const catalog = withPatch(0, {
      options: [option("a", "One"), option("b", "Two")],
      correctOptionId: "a",
    });
    expectIssue(validateCatalog(catalog), "option-count", first.id);
  });

  it("option-count: more than 4 options", () => {
    const catalog = withPatch(0, {
      options: ["a", "b", "c", "d", "e"].map((id) => option(id, `Label ${id}`)),
      correctOptionId: "a",
    });
    expectIssue(validateCatalog(catalog), "option-count", first.id);
  });

  it("correct-option: correctOptionId matches no option", () => {
    const catalog = withPatch(1, { correctOptionId: "missing" });
    expectIssue(validateCatalog(catalog), "correct-option", second.id);
  });

  it("correct-option: correctOptionId matches more than one option", () => {
    const catalog = withPatch(1, {
      options: [option("a", "One"), option("a", "Two"), option("c", "Three")],
      correctOptionId: "a",
    });
    expectIssue(validateCatalog(catalog), "correct-option", second.id);
  });

  it("challenge-id: empty Challenge id", () => {
    const catalog = withPatch(2, { id: "" });
    expectIssue(validateCatalog(catalog), "challenge-id", "");
  });

  it("unique-challenge-id: duplicate Challenge ids", () => {
    const catalog = withPatch(1, { id: first.id });
    expectIssue(validateCatalog(catalog), "unique-challenge-id", first.id);
  });

  it("unique-option-id: duplicate option ids within a Challenge", () => {
    const catalog = withPatch(0, {
      options: [option("a", "One"), option("b", "Two"), option("b", "Three")],
      correctOptionId: "a",
    });
    expectIssue(validateCatalog(catalog), "unique-option-id", first.id);
  });

  it("unique-option-label: duplicate option labels within a Challenge", () => {
    const catalog = withPatch(0, {
      options: [option("a", "Same"), option("b", "Same"), option("c", "Other")],
      correctOptionId: "a",
    });
    expectIssue(validateCatalog(catalog), "unique-option-label", first.id);
  });

  it("title-length: empty and over 60 characters", () => {
    expectIssue(
      validateCatalog(withPatch(0, { title: "" })),
      "title-length",
      first.id,
    );
    expectIssue(
      validateCatalog(withPatch(0, { title: "x".repeat(61) })),
      "title-length",
      first.id,
    );
  });

  it("scenario-length: empty and over 600 characters", () => {
    expectIssue(
      validateCatalog(withPatch(0, { scenario: "   " })),
      "scenario-length",
      first.id,
    );
    expectIssue(
      validateCatalog(withPatch(0, { scenario: "x".repeat(601) })),
      "scenario-length",
      first.id,
    );
  });

  it("question-length: empty and over 200 characters", () => {
    expectIssue(
      validateCatalog(withPatch(0, { question: "" })),
      "question-length",
      first.id,
    );
    expectIssue(
      validateCatalog(withPatch(0, { question: "x".repeat(201) })),
      "question-length",
      first.id,
    );
  });

  it("option-label-length: empty and over 120 characters", () => {
    for (const label of ["", "x".repeat(121)]) {
      const catalog = withPatch(0, {
        options: [option("a", label), option("b", "Two"), option("c", "Three")],
        correctOptionId: "b",
      });
      expectIssue(validateCatalog(catalog), "option-label-length", first.id);
    }
  });

  it("accepts text exactly at every length limit", () => {
    const catalog = withPatch(0, {
      title: "x".repeat(60),
      scenario: "x".repeat(600),
      question: "x".repeat(200),
      options: [
        option("a", "x".repeat(120)),
        option("b", "Two"),
        option("c", "Three"),
      ],
      correctOptionId: "a",
    });
    expect(validateCatalog(catalog)).toEqual([]);
  });

  it("personality-distinctness: two personalities differ in only one parameter", () => {
    const catalog = withPatch(1, {
      personality: { ...first.personality, ambientLayer: "whisper-bed" },
    });
    const issues = validateCatalog(catalog);
    expectIssue(issues, "personality-distinctness", first.id);
    expectIssue(issues, "personality-distinctness", second.id);
  });

  it("no-tetum-words: a standalone Tetum word in Challenge text", () => {
    expectIssue(
      validateCatalog(withPatch(3, { scenario: "The mate waits below." })),
      "no-tetum-words",
      CHALLENGES[3].id,
    );
    expectIssue(
      validateCatalog(withPatch(3, { title: "Klamar Hall" })),
      "no-tetum-words",
      CHALLENGES[3].id,
    );
  });
});
