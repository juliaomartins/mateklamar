import { render, screen } from "@testing-library/react";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

// Smoke test: proves jsdom, React Testing Library, jest-dom matchers, and
// fast-check all load. It also keeps `vitest run` from failing on an empty
// suite before the real tests exist.
describe("test toolchain smoke test", () => {
  it("renders an element in jsdom with React Testing Library", () => {
    render(<p>MATEKLAMAR</p>);

    expect(screen.getByText("MATEKLAMAR")).toBeInTheDocument();
  });

  it("runs a fast-check property with 100 cases", () => {
    let runs = 0;

    fc.assert(
      fc.property(fc.string(), (text) => {
        runs += 1;
        return [...text].reverse().reverse().join("") === text;
      }),
      { numRuns: 100 },
    );

    expect(runs).toBe(100);
  });
});
