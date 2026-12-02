import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/content/copy";
import type { SoundPreference } from "@/lib/preference/store";
import { HauntedEntrance } from "./HauntedEntrance";

function renderEntrance(
  preference: SoundPreference = "unset",
  handlers: Partial<{
    onEnable: () => void;
    onDisable: () => void;
    onStart: () => void;
  }> = {},
) {
  return render(
    <HauntedEntrance
      preference={preference}
      onEnable={handlers.onEnable ?? (() => undefined)}
      onDisable={handlers.onDisable ?? (() => undefined)}
      onStart={handlers.onStart ?? (() => undefined)}
    />,
  );
}

describe("HauntedEntrance", () => {
  it("renders the wordmark as the only <h1>", () => {
    const { container } = renderEntrance();

    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      copy.wordmark,
    );
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("labels the entrance region with the wordmark", () => {
    renderEntrance();

    expect(
      screen.getByRole("region", { name: copy.wordmark }),
    ).toBeInTheDocument();
  });

  it("shows every entrance line verbatim from the Brand_Copy_Module", () => {
    renderEntrance();

    for (const line of [
      copy.tagline,
      copy.supporting,
      copy.entrance.entered,
      copy.entrance.waiting,
      copy.entrance.dare,
      copy.contentWarning,
      copy.fictionNotice,
    ]) {
      expect(screen.getByText(line)).toBeVisible();
    }
  });

  it("shows each Tetum entry with its meaning and, while unverified, the pending note", () => {
    renderEntrance();

    for (const entry of copy.tetum) {
      const words = screen.getByText(entry.words);
      expect(words).toHaveAttribute("lang", "tet");
      expect(screen.getByText(entry.meaning)).toBeVisible();
      if (entry.verification === "unverified") {
        expect(screen.getByText(entry.pendingNote)).toBeVisible();
      }
    }
  });

  it("shows the fiction notice and content warning alongside the sound choices", () => {
    renderEntrance("unset");

    expect(screen.getByText(copy.fictionNotice)).toBeVisible();
    expect(screen.getByText(copy.contentWarning)).toBeVisible();
    expect(
      screen.getByRole("button", { name: copy.sound.enable }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: copy.sound.disable }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.start })).toBeNull();
  });

  it("shows START instead of the choices once a preference is set", () => {
    renderEntrance("enabled");

    expect(screen.getByRole("button", { name: copy.start })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: copy.sound.enable }),
    ).toBeNull();
  });

  it("forwards ENABLE SOUND to onEnable inside the click dispatch", () => {
    let dispatching = false;
    let calledDuringDispatch = false;
    const onEnable = vi.fn(() => {
      calledDuringDispatch = dispatching;
    });
    renderEntrance("unset", { onEnable });
    const enable = screen.getByRole("button", { name: copy.sound.enable });

    act(() => {
      dispatching = true;
      enable.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      dispatching = false;
    });

    expect(onEnable).toHaveBeenCalledTimes(1);
    expect(calledDuringDispatch).toBe(true);
  });

  it("forwards CONTINUE WITHOUT SOUND and START to their handlers", () => {
    const onDisable = vi.fn();
    const onStart = vi.fn();
    const { rerender } = renderEntrance("unset", { onDisable, onStart });

    act(() => {
      screen.getByRole("button", { name: copy.sound.disable }).click();
    });
    rerender(
      <HauntedEntrance
        preference="disabled"
        onEnable={() => undefined}
        onDisable={onDisable}
        onStart={onStart}
      />,
    );
    act(() => {
      screen.getByRole("button", { name: copy.start }).click();
    });

    expect(onDisable).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("uses only native <button> controls and no links", () => {
    const { container } = renderEntrance();

    expect(container.querySelector("a")).toBeNull();
    const focusable = container.querySelectorAll(
      "a, button, input, select, textarea, [tabindex], [role='button']",
    );
    expect(focusable.length).toBeGreaterThan(0);
    for (const element of focusable) {
      expect(element.tagName).toBe("BUTTON");
    }
  });

  it("hides the decorative motif from assistive tech", () => {
    const { container } = renderEntrance();

    for (const svg of container.querySelectorAll("svg")) {
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("focusable", "false");
    }
  });
});
