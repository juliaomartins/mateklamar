import { act, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { CHALLENGES } from "@/lib/content/challenges";
import { copy } from "@/lib/content/copy";
import {
  MultipleChoice,
  type MultipleChoiceProps,
  type MultipleChoiceSelection,
} from "./MultipleChoice";

const challenge = CHALLENGES[0];
const wrongOption = challenge.options.find(
  (option) => option.id !== challenge.correctOptionId,
);
if (wrongOption === undefined) throw new Error("catalog has no wrong option");

const NO_SELECTION: MultipleChoiceSelection = { optionId: null, result: null };

function renderChoice(props: Partial<MultipleChoiceProps> = {}) {
  return render(
    <MultipleChoice
      question={challenge.question}
      questionId="q-test"
      options={challenge.options}
      selection={NO_SELECTION}
      disabled={false}
      onSelect={() => undefined}
      {...props}
    />,
  );
}

describe("MultipleChoice", () => {
  it("exposes one group whose accessible name contains the question", () => {
    renderChoice();

    const group = screen.getByRole("group");
    expect(group).toHaveAccessibleName(challenge.question);
    expect(screen.getAllByRole("group")).toHaveLength(1);
  });

  it.each(CHALLENGES.map((c) => [c.id, c] as const))(
    "%s: renders 3 or 4 native buttons, each its own Tab stop",
    (_id, current) => {
      renderChoice({ question: current.question, options: current.options });

      const buttons = within(screen.getByRole("group")).getAllByRole("button");
      expect(buttons.length).toBeGreaterThanOrEqual(3);
      expect(buttons.length).toBeLessThanOrEqual(4);
      expect(buttons).toHaveLength(current.options.length);
      for (const button of buttons) {
        expect(button.tagName).toBe("BUTTON");
        expect(button).toHaveAttribute("type", "button");
        expect(button).not.toHaveAttribute("tabindex");
        expect(button).toBeEnabled();
        act(() => button.focus());
        expect(button).toHaveFocus();
      }
    },
  );

  it("shows no marker without a selection", () => {
    renderChoice();

    expect(screen.queryByText(copy.marker.incorrect)).toBeNull();
    expect(screen.queryByText(copy.marker.correct)).toBeNull();
  });

  it("shows the wrong marker text and icon on the selected wrong option, inside its accessible name", () => {
    renderChoice({
      selection: { optionId: wrongOption.id, result: "incorrect" },
    });

    const button = screen.getByRole("button", {
      name: `${wrongOption.label} ${copy.marker.incorrect}`,
    });
    expect(within(button).getByText(copy.marker.incorrect)).toBeVisible();
    const icon = button.querySelector('[data-marker-icon="incorrect"]');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByText(copy.marker.incorrect)).toHaveLength(1);
  });

  it("shows the correct marker text and icon on the selected correct option", () => {
    const correct = challenge.options.find(
      (option) => option.id === challenge.correctOptionId,
    );
    renderChoice({
      selection: { optionId: challenge.correctOptionId, result: "correct" },
    });

    const button = screen.getByRole("button", {
      name: `${correct?.label} ${copy.marker.correct}`,
    });
    expect(
      button.querySelector('[data-marker-icon="correct"]'),
    ).toHaveAttribute("aria-hidden", "true");
  });

  it("passes the option id to onSelect", () => {
    const onSelect = vi.fn();
    renderChoice({ onSelect });

    act(() => {
      screen.getByRole("button", { name: wrongOption.label }).click();
    });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(wrongOption.id);
  });

  it("disables every button and ignores clicks while disabled", () => {
    const onSelect = vi.fn();
    renderChoice({ disabled: true, onSelect });

    const buttons = within(screen.getByRole("group")).getAllByRole("button");
    for (const button of buttons) {
      expect(button).toBeDisabled();
      act(() => button.click());
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("hands the first option to firstOptionRef", () => {
    const ref = createRef<HTMLButtonElement>();
    renderChoice({ firstOptionRef: ref });

    expect(ref.current).toHaveAccessibleName(challenge.options[0].label);
  });
});
