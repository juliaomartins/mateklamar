import { fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/content/copy";
import {
  JumpScareOverlay,
  type JumpScareOverlayProps,
} from "./JumpScareOverlay";
import { LiveRegion } from "./LiveRegion";

/**
 * A page shaped like HorrorLanding: the ControlBar region in a `<header>`,
 * and `<main>` holding the sections, the overlay host, and the LiveRegion.
 * A pre-inerted node checks that close restores, rather than clears, `inert`.
 */
function Page({ overlay }: { overlay: ReactNode }) {
  return (
    <>
      <header data-control-bar-region="">
        <button type="button">{copy.exit.control}</button>
      </header>
      <main>
        <section data-testid="sections">
          <button type="button">An answer</button>
        </section>
        <div data-testid="already-inert" inert />
        {overlay}
        <LiveRegion politeMessage="" assertiveMessage="" />
      </main>
      <footer data-testid="footer" />
    </>
  );
}

function renderOverlay(props: Partial<JumpScareOverlayProps> = {}) {
  const onRetry = vi.fn();
  const all: JumpScareOverlayProps = {
    open: true,
    retryVisible: false,
    onRetry,
    ...props,
  };
  const view = render(<Page overlay={<JumpScareOverlay {...all} />} />);
  const rerender = (next: Partial<JumpScareOverlayProps>) =>
    view.rerender(<Page overlay={<JumpScareOverlay {...all} {...next} />} />);
  return { ...view, onRetry, rerender };
}

const retryButton = () => screen.getByRole("button", { name: copy.retry });

describe("JumpScareOverlay", () => {
  it("is a named modal dialog whose art is hidden from assistive technology", () => {
    const { container } = renderOverlay({
      children: <svg data-testid="art" />,
    });

    const dialog = screen.getByRole("dialog", { name: copy.scare.label });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(copy.scare.label.trim()).not.toBe("");

    const art = container.querySelector("[data-scare-art]");
    expect(art).toHaveAttribute("aria-hidden", "true");
    expect(art).toContainElement(screen.getByTestId("art"));
    expect(dialog).toContainElement(art as HTMLElement);
  });

  it("covers the whole viewport above the page and below the ControlBar", () => {
    renderOverlay();

    expect(screen.getByRole("dialog")).toHaveClass(
      "fixed",
      "inset-0",
      "z-(--z-scare-overlay)",
      "bg-abyss",
    );
  });

  it("renders nothing while closed, including on the server", () => {
    renderOverlay({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();

    const html = renderToString(
      <JumpScareOverlay open={false} retryVisible={false} onRetry={() => {}} />,
    );
    expect(html).toBe("");
  });

  it("makes everything outside the overlay, the ControlBar, and the LiveRegion inert, and restores it on close", () => {
    const { container, rerender } = renderOverlay();
    const header = container.querySelector("header");
    const main = container.querySelector("main");
    const liveRegion = container.querySelector("[data-live-region]");

    expect(screen.getByTestId("sections")).toHaveAttribute("inert");
    expect(screen.getByTestId("footer")).toHaveAttribute("inert");
    // The overlay and the regions that must stay operable or audible.
    expect(screen.getByRole("dialog")).not.toHaveAttribute("inert");
    expect(header).not.toHaveAttribute("inert");
    expect(liveRegion).not.toBeNull();
    expect(liveRegion).not.toHaveAttribute("inert");
    // An ancestor of a kept region is never inert, or it would hide them.
    expect(main).not.toHaveAttribute("inert");
    expect(container.closest("[inert]")).toBeNull();

    rerender({ open: false });

    expect(screen.getByTestId("sections")).not.toHaveAttribute("inert");
    expect(screen.getByTestId("footer")).not.toHaveAttribute("inert");
    expect(screen.getByTestId("already-inert")).toHaveAttribute("inert");
  });

  it("restores inert when the overlay unmounts while open", () => {
    const { unmount } = renderOverlay();
    expect(screen.getByTestId("sections")).toHaveAttribute("inert");

    unmount();

    expect(document.querySelector("[inert]")).toBeNull();
  });

  it("focuses the container on open, then the retry control when it appears", () => {
    const containerRef = createRef<HTMLDivElement>();
    const retryRef = createRef<HTMLButtonElement>();
    const { rerender } = renderOverlay({ containerRef, retryRef });

    const dialog = screen.getByRole("dialog");
    expect(containerRef.current).toBe(dialog);
    expect(dialog).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(dialog);
    expect(screen.queryByRole("button", { name: copy.retry })).toBeNull();

    rerender({ containerRef, retryRef, retryVisible: true });

    expect(retryRef.current).toBe(retryButton());
    expect(document.activeElement).toBe(retryButton());
    expect(retryButton()).toHaveAttribute("type", "button");
  });

  it("passes the art container to artRef so variants can draw into it", () => {
    const artRef = createRef<HTMLDivElement>();
    const { container } = renderOverlay({ artRef });

    expect(artRef.current).toBe(container.querySelector("[data-scare-art]"));
  });

  it("ignores Escape until the retry control is visible", () => {
    const { onRetry, rerender } = renderOverlay();

    const early = fireEvent.keyDown(document, { key: "Escape" });
    expect(onRetry).not.toHaveBeenCalled();
    expect(early).toBe(true);

    rerender({ retryVisible: true });
    const late = fireEvent.keyDown(document, { key: "Escape" });

    expect(onRetry).toHaveBeenCalledTimes(1);
    // The handled Escape is consumed.
    expect(late).toBe(false);
  });

  it("retries on click and processes only the first activation", () => {
    const { onRetry } = renderOverlay({ retryVisible: true });

    fireEvent.click(retryButton());
    fireEvent.click(retryButton());
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys and accepts a new retry after it reopens", () => {
    const { onRetry, rerender } = renderOverlay({ retryVisible: true });

    fireEvent.keyDown(document, { key: "Enter" });
    expect(onRetry).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender({ open: false, retryVisible: false });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender({ open: true, retryVisible: true });
    fireEvent.click(retryButton());
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
