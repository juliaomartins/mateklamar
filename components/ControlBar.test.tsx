import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { copy, fillTemplate } from "@/lib/content/copy";
import type { Phase } from "@/lib/game/types";
import type { SoundPreference } from "@/lib/preference/store";
import { ControlBar, type ControlBarProps } from "./ControlBar";

function renderBar(overrides: Partial<ControlBarProps> = {}) {
  const props: ControlBarProps = {
    phase: "challenge",
    preference: "enabled",
    solved: 1,
    total: 5,
    onToggleMute: vi.fn(),
    onExit: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<ControlBar {...props} />) };
}

const exitName = copy.exit.control;
const progressText = (solved: number, total: number) =>
  fillTemplate(copy.progress, { solved, total });

describe("ControlBar", () => {
  it("gives the Mute and Exit controls non-empty accessible names", () => {
    renderBar();

    const mute = screen.getByRole("button", { name: copy.mute.on });
    const exit = screen.getByRole("button", { name: exitName });
    expect(mute).toHaveAccessibleName(copy.mute.on);
    expect(exit).toHaveAccessibleName(exitName);
    expect(copy.mute.on.trim()).not.toBe("");
    expect(exitName.trim()).not.toBe("");
  });

  it("names the Mute action and sound state from the preference", () => {
    const { rerender, props } = renderBar({ preference: "enabled" });
    expect(screen.getByRole("button", { name: copy.mute.on })).toBeVisible();

    rerender(<ControlBar {...props} preference="disabled" />);
    expect(screen.getByRole("button", { name: copy.mute.off })).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.mute.on })).toBeNull();
  });

  it.each<SoundPreference>(["enabled", "disabled"])(
    "uses no aria-pressed on any control (preference %s)",
    (preference) => {
      renderBar({ preference });

      for (const control of screen.getAllByRole("button")) {
        expect(control).not.toHaveAttribute("aria-pressed");
      }
    },
  );

  it("calls onExit when Exit is activated and onToggleMute when Mute is", () => {
    const { props } = renderBar();

    act(() => screen.getByRole("button", { name: exitName }).click());
    expect(props.onExit).toHaveBeenCalledTimes(1);
    expect(props.onToggleMute).not.toHaveBeenCalled();

    act(() => screen.getByRole("button", { name: copy.mute.on }).click());
    expect(props.onToggleMute).toHaveBeenCalledTimes(1);
    expect(props.onExit).toHaveBeenCalledTimes(1);
  });

  it.each<Phase>(["descent", "challenge", "scaring", "complete"])(
    "shows Exit and progress in %s",
    (phase) => {
      renderBar({ phase, solved: 2, total: 4 });

      expect(screen.getByRole("button", { name: exitName })).toBeVisible();
      expect(screen.getByText(progressText(2, 4))).toBeVisible();
    },
  );

  it.each<Phase>(["entrance", "exited"])(
    "hides Exit and progress in %s but keeps Mute while a preference is set",
    (phase) => {
      renderBar({ phase, preference: "disabled" });

      expect(screen.queryByRole("button", { name: exitName })).toBeNull();
      expect(screen.queryByText(progressText(1, 5))).toBeNull();
      expect(screen.getByRole("button", { name: copy.mute.off })).toBeVisible();
    },
  );

  it.each<Phase>(["entrance", "exited"])(
    "renders nothing in %s while the preference is unset",
    (phase) => {
      const { container } = renderBar({ phase, preference: "unset" });

      expect(container).toBeEmptyDOMElement();
    },
  );

  it("hides Mute but keeps Exit while the preference is unset in an active phase", () => {
    renderBar({ phase: "scaring", preference: "unset" });

    expect(screen.getByRole("button", { name: exitName })).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.mute.on })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.mute.off })).toBeNull();
  });

  it.each<SoundPreference>(["enabled", "disabled"])(
    "renders native buttons with aria-hidden, unfocusable icons (preference %s)",
    (preference) => {
      const { container } = renderBar({ preference });

      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(2);
      for (const control of buttons) {
        expect(control.tagName).toBe("BUTTON");
        expect(control).toHaveAttribute("type", "button");
        const icon = control.querySelector("svg");
        expect(icon).not.toBeNull();
        expect(icon).toHaveAttribute("aria-hidden", "true");
        expect(icon).toHaveAttribute("focusable", "false");
      }
      expect(container.querySelector("a")).toBeNull();
    },
  );

  it("swaps the Mute icon with the preference", () => {
    const { rerender, props } = renderBar({ preference: "enabled" });
    const onIcon = screen
      .getByRole("button", { name: copy.mute.on })
      .querySelector("svg")?.innerHTML;

    rerender(<ControlBar {...props} preference="disabled" />);
    const offIcon = screen
      .getByRole("button", { name: copy.mute.off })
      .querySelector("svg")?.innerHTML;

    expect(onIcon).toBeTruthy();
    expect(offIcon).toBeTruthy();
    expect(offIcon).not.toBe(onIcon);
  });

  it("is fixed above the scare overlay, inside the safe-area insets, with touch-size controls", () => {
    const { container } = renderBar();

    const bar = container.firstElementChild;
    expect(bar).toHaveClass(
      "fixed",
      "top-0",
      "z-(--z-control-bar)",
      "pt-[max(var(--spacing-3),env(safe-area-inset-top))]",
      "pr-[max(var(--spacing-3),env(safe-area-inset-right))]",
      "pl-[max(var(--spacing-3),env(safe-area-inset-left))]",
      "pointer-events-none",
    );
    for (const control of screen.getAllByRole("button")) {
      expect(control).toHaveClass(
        "size-(--layout-touch-target)",
        "pointer-events-auto",
      );
      expect(control.parentElement).toHaveClass("gap-(--layout-touch-gap)");
    }
  });
});
