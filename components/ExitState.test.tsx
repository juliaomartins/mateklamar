import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/content/copy";
import { ExitState } from "./ExitState";

// Read from the project root. `import.meta.url` is not a file URL under jsdom.
const SOURCE = readFileSync(
  join(process.cwd(), "components", "ExitState.tsx"),
  "utf8",
);

describe("ExitState", () => {
  it("shows the exit heading as an h2 and the fiction notice", () => {
    render(<ExitState onReturn={() => undefined} />);

    expect(
      screen.getByRole("heading", { level: 2, name: copy.exit.heading }),
    ).toBeVisible();
    expect(screen.getByText(copy.fictionNotice)).toBeVisible();
  });

  it("calls onReturn once when the return control is activated", () => {
    const onReturn = vi.fn();
    render(<ExitState onReturn={onReturn} />);

    const control = screen.getByRole("button", { name: copy.exit.return });
    expect(control.tagName).toBe("BUTTON");
    expect(control).toHaveAttribute("type", "button");
    act(() => control.click());

    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it("forwards returnRef to the return button", () => {
    const returnRef = createRef<HTMLButtonElement>();
    render(<ExitState onReturn={() => undefined} returnRef={returnRef} />);

    expect(returnRef.current).toBe(
      screen.getByRole("button", { name: copy.exit.return }),
    );
  });

  it("is a static full-viewport screen with no live region, art, or links", () => {
    const { container } = render(<ExitState onReturn={() => undefined} />);

    const section = container.firstElementChild;
    expect(section).toHaveClass("min-h-dvh", "bg-abyss");
    expect(container.querySelector("[aria-live]")).toBeNull();
    expect(container.querySelector("svg, canvas, a")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("imports no animation, audio, or scare code", () => {
    const imports = Array.from(
      SOURCE.matchAll(/from\s+["']([^"']+)["']/g),
      (match) => match[1],
    );

    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) {
      expect(specifier).not.toMatch(
        /gsap|@gsap\/react|lib\/motion|lib\/audio|lib\/scare/,
      );
    }
    expect(SOURCE).not.toMatch(/useGSAP|aria-live/);
  });
});
