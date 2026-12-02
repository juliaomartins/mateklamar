import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LiveRegion } from "./LiveRegion";

function assertiveRegion(container: HTMLElement): HTMLElement {
  const region = container.querySelector<HTMLElement>(
    '[aria-live="assertive"]',
  );
  if (region === null) throw new Error("assertive region not rendered");
  return region;
}

describe("LiveRegion", () => {
  it("renders a polite status region and an assertive region, both atomic", () => {
    const { container } = render(
      <LiveRegion politeMessage="" assertiveMessage="" />,
    );

    const polite = screen.getByRole("status");
    expect(polite).toHaveAttribute("aria-live", "polite");
    expect(polite).toHaveAttribute("aria-atomic", "true");

    const assertive = assertiveRegion(container);
    expect(assertive).toHaveAttribute("aria-atomic", "true");
    // role="alert" would imply a second assertive live region on the same node.
    expect(assertive).not.toHaveAttribute("role");
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(2);
  });

  it("keeps both regions in the DOM while empty, so later messages are announced", () => {
    const { container } = render(
      <LiveRegion politeMessage="" assertiveMessage="" />,
    );

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(assertiveRegion(container)).toBeEmptyDOMElement();
  });

  it("places each message in its own region", () => {
    const { container } = render(
      <LiveRegion politeMessage="Correct." assertiveMessage="A scare." />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Correct.");
    expect(assertiveRegion(container)).toHaveTextContent("A scare.");
  });

  it("is visually hidden without being hidden from assistive technology", () => {
    const { container } = render(
      <LiveRegion politeMessage="Correct." assertiveMessage="" />,
    );

    const wrapper = container.firstElementChild;
    expect(wrapper).toHaveClass("sr-only");
    expect(container.querySelector("[aria-hidden]")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Correct.");
  });

  it("re-mounts the polite message node when the same text is posted with a new nonce", () => {
    const { rerender } = render(
      <LiveRegion
        politeMessage="Correct."
        assertiveMessage=""
        politeNonce={1}
      />,
    );
    const first = screen.getByRole("status").firstElementChild;

    rerender(
      <LiveRegion
        politeMessage="Correct."
        assertiveMessage=""
        politeNonce={2}
      />,
    );
    const second = screen.getByRole("status").firstElementChild;

    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(second).toHaveTextContent("Correct.");
  });

  it("keeps the polite message node when re-rendered with the same nonce", () => {
    const { rerender } = render(
      <LiveRegion
        politeMessage="Correct."
        assertiveMessage=""
        politeNonce={1}
      />,
    );
    const first = screen.getByRole("status").firstElementChild;

    rerender(
      <LiveRegion
        politeMessage="Correct."
        assertiveMessage=""
        politeNonce={1}
      />,
    );

    expect(screen.getByRole("status").firstElementChild).toBe(first);
  });

  it("re-mounts the assertive message node only when its own nonce changes", () => {
    const { container, rerender } = render(
      <LiveRegion
        politeMessage=""
        assertiveMessage="A scare."
        assertiveNonce={1}
      />,
    );
    const first = assertiveRegion(container).firstElementChild;

    rerender(
      <LiveRegion
        politeMessage=""
        assertiveMessage="A scare."
        assertiveNonce={1}
        politeNonce={5}
      />,
    );
    expect(assertiveRegion(container).firstElementChild).toBe(first);

    rerender(
      <LiveRegion
        politeMessage=""
        assertiveMessage="A scare."
        assertiveNonce={2}
        politeNonce={5}
      />,
    );
    const second = assertiveRegion(container).firstElementChild;
    expect(second).not.toBe(first);
    expect(second).toHaveTextContent("A scare.");
  });

  it("renders deterministically on the server", () => {
    const html = renderToString(
      <LiveRegion politeMessage="" assertiveMessage="" />,
    );

    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-live="assertive"');
  });
});
