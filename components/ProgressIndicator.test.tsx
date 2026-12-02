import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy, fillTemplate } from "@/lib/content/copy";
import { ProgressIndicator } from "./ProgressIndicator";

function glyphRow(container: HTMLElement): SVGSVGElement {
  const row = container.querySelector("svg");
  if (row === null) throw new Error("glyph row not rendered");
  return row;
}

function glyphs(container: HTMLElement): Element[] {
  return Array.from(glyphRow(container).querySelectorAll("[data-glyph]"));
}

function filledCount(container: HTMLElement): number {
  return glyphs(container).filter(
    (g) => g.getAttribute("data-filled") === "true",
  ).length;
}

const pairs: ReadonlyArray<readonly [number, number]> = [
  [0, 4],
  [2, 5],
  [4, 4],
  [5, 5],
];

describe("ProgressIndicator", () => {
  it.each(pairs)(
    "reads the filled progress copy for solved %i of %i",
    (solved, total) => {
      render(<ProgressIndicator solved={solved} total={total} />);

      expect(
        screen.getByText(fillTemplate(copy.progress, { solved, total })),
      ).toBeInTheDocument();
    },
  );

  it.each(pairs)(
    "draws an aria-hidden glyph row, X of N filled, for solved %i of %i",
    (solved, total) => {
      const { container } = render(
        <ProgressIndicator solved={solved} total={total} />,
      );

      const row = glyphRow(container);
      expect(row).toHaveAttribute("aria-hidden", "true");
      expect(row).toHaveAttribute("focusable", "false");
      expect(glyphs(container)).toHaveLength(total);
      expect(filledCount(container)).toBe(solved);
    },
  );

  it("renders no text besides the progress copy", () => {
    const { container } = render(<ProgressIndicator solved={1} total={5} />);

    expect(container.textContent).toBe(
      fillTemplate(copy.progress, { solved: 1, total: 5 }),
    );
  });

  it("uses the utility face at caption size", () => {
    render(<ProgressIndicator solved={1} total={4} />);

    const text = screen.getByText(
      fillTemplate(copy.progress, { solved: 1, total: 4 }),
    );
    expect(text).toHaveClass("font-utility", "text-caption");
  });

  it("clamps solved above total down to total", () => {
    const { container } = render(<ProgressIndicator solved={7} total={5} />);

    expect(container.textContent).toBe(
      fillTemplate(copy.progress, { solved: 5, total: 5 }),
    );
    expect(glyphs(container)).toHaveLength(5);
    expect(filledCount(container)).toBe(5);
  });

  it("clamps negative and non-integer input to whole counts from zero", () => {
    const { container } = render(<ProgressIndicator solved={-2} total={4.6} />);

    expect(container.textContent).toBe(
      fillTemplate(copy.progress, { solved: 0, total: 4 }),
    );
    expect(glyphs(container)).toHaveLength(4);
    expect(filledCount(container)).toBe(0);
  });

  it("treats a negative or non-finite total as zero", () => {
    const { container, rerender } = render(
      <ProgressIndicator solved={1} total={-3} />,
    );
    expect(container.textContent).toBe(
      fillTemplate(copy.progress, { solved: 0, total: 0 }),
    );
    expect(glyphs(container)).toHaveLength(0);

    rerender(<ProgressIndicator solved={Number.NaN} total={Number.NaN} />);
    expect(container.textContent).toBe(
      fillTemplate(copy.progress, { solved: 0, total: 0 }),
    );
  });
});
