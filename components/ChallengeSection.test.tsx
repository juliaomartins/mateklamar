import { act, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import type { Challenge } from "@/lib/content/types";
import {
  ChallengeSection,
  type ChallengeSectionProps,
  type ChallengeViewState,
} from "./ChallengeSection";

const UNSOLVED: ChallengeViewState = {
  status: "unsolved",
  selectedOptionId: null,
  result: null,
};

function wrongOptionOf(challenge: Challenge) {
  const option = challenge.options.find(
    (candidate) => candidate.id !== challenge.correctOptionId,
  );
  if (option === undefined) throw new Error(`${challenge.id}: no wrong option`);
  return option;
}

function correctOptionOf(challenge: Challenge) {
  const option = challenge.options.find(
    (candidate) => candidate.id === challenge.correctOptionId,
  );
  if (option === undefined) throw new Error(`${challenge.id}: no correct id`);
  return option;
}

function renderSection(
  challenge: Challenge,
  props: Partial<ChallengeSectionProps> = {},
) {
  const index = CHALLENGES.findIndex(({ id }) => id === challenge.id);
  return render(
    <ChallengeSection
      challenge={challenge}
      index={index}
      total={CHALLENGES.length}
      state={UNSOLVED}
      onSelect={() => undefined}
      reducedMotion={false}
      {...props}
    />,
  );
}

const cases = CHALLENGES.map((challenge) => [challenge.id, challenge] as const);
const [first] = CHALLENGES;

describe("ChallengeSection", () => {
  it.each(cases)(
    "%s: renders title, scenario, and a group named by the question",
    (_id, challenge) => {
      renderSection(challenge);

      expect(
        screen.getByRole("region", { name: challenge.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(challenge.scenario)).toBeVisible();
      expect(screen.getByRole("group")).toHaveAccessibleName(
        challenge.question,
      );
      const buttons = within(screen.getByRole("group")).getAllByRole("button");
      expect(buttons).toHaveLength(challenge.options.length);
      expect(buttons.length === 3 || buttons.length === 4).toBe(true);
    },
  );

  it.each(cases)(
    "%s: puts distortion and personality hooks on the heading and section only",
    (_id, challenge) => {
      const { container } = renderSection(challenge);
      const { personality } = challenge;

      const heading = screen.getByRole("heading", { level: 2 });
      expect(heading).toHaveAttribute("tabindex", "-1");
      expect(heading).toHaveClass("distort-heading", "font-display", "text-h2");
      expect(heading).toHaveAttribute(
        "data-distortion",
        personality.typographyDistortion,
      );

      const distorted = container.querySelectorAll(
        "[data-distortion], .distort-heading",
      );
      expect(distorted).toHaveLength(1);
      expect(distorted[0]).toBe(heading);

      const section = container.querySelector("section");
      expect(section).toHaveAttribute(
        "data-transition",
        personality.transitionStyle,
      );
      expect(section).toHaveClass(`bg-${personality.paletteShift}`);

      const bodyText = [
        screen.getByText(challenge.scenario),
        screen.getByText(challenge.question),
        ...within(screen.getByRole("group")).getAllByRole("button"),
      ];
      for (const element of bodyText) {
        expect(element.className).not.toMatch(/distort|font-display/);
        expect(element).toHaveClass("font-body");
        expect(element.closest("[data-distortion]")).toBeNull();
      }
    },
  );

  it("forwards headingRef and firstOptionRef", () => {
    const headingRef = createRef<HTMLHeadingElement>();
    const firstOptionRef = createRef<HTMLButtonElement>();
    renderSection(first, { headingRef, firstOptionRef });

    expect(headingRef.current).toBe(screen.getByRole("heading", { level: 2 }));
    expect(firstOptionRef.current).toHaveAccessibleName(first.options[0].label);
  });

  it("passes the selected option id to onSelect", () => {
    const onSelect = vi.fn();
    renderSection(first, { onSelect });
    const wrong = wrongOptionOf(first);

    act(() => {
      screen.getByRole("button", { name: wrong.label }).click();
    });

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(wrong.id);
  });

  it("shows the wrong marker on the selected wrong option", () => {
    const wrong = wrongOptionOf(first);
    renderSection(first, {
      state: {
        status: "unsolved",
        selectedOptionId: wrong.id,
        result: "incorrect",
      },
    });

    expect(
      screen.getByRole("button", {
        name: `${wrong.label} ${copy.marker.incorrect}`,
      }),
    ).toBeVisible();
  });

  it("disables every option while scaring, keeping the wrong marker", () => {
    const onSelect = vi.fn();
    const wrong = wrongOptionOf(first);
    renderSection(first, {
      onSelect,
      state: {
        status: "scaring",
        selectedOptionId: wrong.id,
        result: "incorrect",
      },
    });

    for (const button of within(screen.getByRole("group")).getAllByRole(
      "button",
    )) {
      expect(button).toBeDisabled();
      act(() => button.click());
    }
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText(copy.marker.incorrect)).toBeVisible();
  });

  it("clears the marker when a retry passes selectedOptionId null", () => {
    const wrong = wrongOptionOf(first);
    const { rerender } = renderSection(first, {
      state: {
        status: "scaring",
        selectedOptionId: wrong.id,
        result: "incorrect",
      },
    });

    rerender(
      <ChallengeSection
        challenge={first}
        index={0}
        total={CHALLENGES.length}
        state={UNSOLVED}
        onSelect={() => undefined}
        reducedMotion={false}
      />,
    );

    expect(screen.queryByText(copy.marker.incorrect)).toBeNull();
    for (const button of within(screen.getByRole("group")).getAllByRole(
      "button",
    )) {
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute("data-marker", "none");
    }
  });

  it("keeps the correct marker and disables the options once solved", () => {
    const onSelect = vi.fn();
    const correct = correctOptionOf(first);
    renderSection(first, {
      onSelect,
      state: { status: "solved", selectedOptionId: null, result: null },
    });

    expect(
      screen.getByRole("button", {
        name: `${correct.label} ${copy.marker.correct}`,
      }),
    ).toBeVisible();
    expect(screen.getAllByText(copy.marker.correct)).toHaveLength(1);
    for (const button of within(screen.getByRole("group")).getAllByRole(
      "button",
    )) {
      expect(button).toBeDisabled();
      act(() => button.click());
    }
    expect(onSelect).not.toHaveBeenCalled();
  });
});
