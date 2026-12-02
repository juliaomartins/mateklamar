import { describe, expect, it } from "vitest";
import {
  challengeIndexOf,
  challengeSectionId,
  deriveSections,
  hasSealedPassage,
  type GateState,
} from "./sections";
import type { Phase } from "./types";

const gate = (phase: Phase, challengeIndex = 0, total = 5): GateState => ({
  phase,
  challengeIndex,
  total,
});

describe("deriveSections", () => {
  it.each<[string, GateState, string[], boolean]>([
    ["entrance", gate("entrance"), ["entrance"], true],
    ["descent", gate("descent"), ["entrance", "descent", "challenge-0"], true],
    [
      "challenge at index 0",
      gate("challenge", 0),
      ["entrance", "descent", "challenge-0"],
      true,
    ],
    [
      "challenge at index 2",
      gate("challenge", 2),
      ["entrance", "descent", "challenge-0", "challenge-1", "challenge-2"],
      true,
    ],
    [
      "scaring at index 1",
      gate("scaring", 1),
      ["entrance", "descent", "challenge-0", "challenge-1"],
      true,
    ],
    [
      "complete with N = 4",
      gate("complete", 4, 4),
      [
        "entrance",
        "descent",
        "challenge-0",
        "challenge-1",
        "challenge-2",
        "challenge-3",
        "final",
      ],
      false,
    ],
    ["exited", gate("exited", 3), [], false],
  ])("%s", (_label, state, sections, sealed) => {
    expect(deriveSections(state)).toEqual(sections);
    expect(hasSealedPassage(state)).toBe(sealed);
  });

  it("never lists a Challenge past the catalog", () => {
    expect(deriveSections(gate("challenge", 9, 4))).toEqual([
      "entrance",
      "descent",
      "challenge-0",
      "challenge-1",
      "challenge-2",
      "challenge-3",
    ]);
  });

  it("round-trips Challenge ids and rejects other sections", () => {
    expect(challengeIndexOf(challengeSectionId(3))).toBe(3);
    expect(challengeIndexOf("entrance")).toBeNull();
    expect(challengeIndexOf("final")).toBeNull();
  });
});
