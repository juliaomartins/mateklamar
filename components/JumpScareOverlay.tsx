"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react";
import { copy } from "@/lib/content/copy";

/**
 * The Scare_Overlay: the modal, full-viewport layer a jump scare plays in
 * (Req 6, 7.10, 15.4, 15.12, 16.8). It owns semantics, focus, `inert`, and
 * the retry control. It draws no art and runs no animation: the variant
 * renders into `children` or draws into `artRef`, and the JumpScareEngine
 * host decides when `retryVisible` turns true.
 *
 * Props contract:
 * - `open`: the overlay renders only while true. Closed, it renders nothing,
 *   so the server shell (always `entrance`) never contains it.
 * - `retryVisible`: true once the main sequence ends (or the watchdog or the
 *   error boundary fires). The retry button mounts in that commit and takes
 *   focus in a layout effect, well inside 100 ms (Req 6.1).
 * - `onRetry`: called once per opening, on click, tap, Enter, Space (native
 *   button activation), or Escape (Req 6.2, 6.6). Later activations before
 *   the overlay closes are ignored (Req 6.8); the guard resets when `open`
 *   goes false.
 * - `children` / `artRef`: the variant's art, inside an `aria-hidden`
 *   container with no focusable content (Req 15.10).
 * - `containerRef` / `retryRef`: the dialog and the retry button, so the host
 *   can register them with the controller's DomFocus registry as
 *   `scare-overlay` and `retry`.
 *
 * Focus decision: the overlay focuses its container on open and the retry
 * button when it appears, so it is correct on its own (Req 15.4). The
 * controller also schedules the same two moves on the next frame
 * (`scare-overlay` on entering `scaring`, `retry` from `retryShown()`). Both
 * target the same elements with `preventScroll`, so the repeat is a no-op.
 * Returning focus to the first Answer_Option after retry belongs to the
 * controller (Req 15.5).
 *
 * Inert strategy (Req 15.12): on open, every element outside three kept
 * regions is made `inert`. The kept regions are the overlay itself, the
 * ControlBar region (`[data-control-bar-region]`, so Exit and Mute stay
 * reachable, Req 8.5, 11.2), and the LiveRegion (`[data-live-region]`, since
 * a live region inside an inert subtree is not announced). The walk starts at
 * `document.body`: a child that contains a kept region is descended into, a
 * kept region is skipped, and anything else gets `inert`. This works wherever
 * the host mounts the overlay, because inert targets come from the page
 * structure, not the overlay's DOM parent. Only nodes this overlay changed
 * are restored on close, so an `inert` set by someone else survives. Nodes
 * added while the overlay is open are not inerted; in `scaring` the
 * Scroll_Gate adds none.
 *
 * Mounting: the overlay renders in place (no portal), so it reads no browser
 * API during render. The host must not mount it under an ancestor with a
 * `transform`, `filter`, or `contain` style, which would turn `fixed` into
 * "relative to that ancestor" and break full coverage (Req 16.8).
 * HorrorLanding's `<main>` has none.
 *
 * Layout: `fixed inset-0` covers the full visible viewport, safe areas
 * included (the viewport is `viewport-fit=cover`). It stacks at
 * `--z-scare-overlay`, below `--z-control-bar`. The retry button sits at the
 * bottom center inside the bottom safe-area inset, away from the top
 * Control_Bar (Req 16.9).
 */
export interface JumpScareOverlayProps {
  open: boolean;
  retryVisible: boolean;
  onRetry: () => void;
  children?: ReactNode;
  artRef?: Ref<HTMLDivElement>;
  containerRef?: Ref<HTMLDivElement>;
  retryRef?: Ref<HTMLButtonElement>;
}

/** Regions that stay operable and audible while the overlay is open. */
const KEPT_REGIONS = "[data-control-bar-region], [data-live-region]";

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
}

/**
 * Sets `inert` on every element outside `overlay` and the kept regions.
 * Returns a function that removes `inert` from exactly the nodes it set.
 */
function inertOutside(overlay: HTMLElement): () => void {
  const doc = overlay.ownerDocument;
  const kept = new Set<Element>([
    overlay,
    ...Array.from(doc.querySelectorAll(KEPT_REGIONS)),
  ]);
  // Every ancestor of a kept region must stay un-inert.
  const ancestors = new Set<Element>();
  for (const element of kept) {
    for (
      let node = element.parentElement;
      node !== null && node !== doc.body;
      node = node.parentElement
    ) {
      ancestors.add(node);
    }
  }

  const changed: Element[] = [];
  const visit = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (kept.has(child)) continue;
      if (ancestors.has(child)) {
        visit(child);
      } else if (!child.hasAttribute("inert")) {
        child.setAttribute("inert", "");
        changed.push(child);
      }
    }
  };
  visit(doc.body);

  return () => {
    for (const element of changed) element.removeAttribute("inert");
  };
}

const retryButtonClass =
  "inline-flex min-h-(--layout-touch-target) min-w-(--layout-touch-target) cursor-pointer items-center justify-center rounded-sm border border-crimson-deep bg-crimson-deep px-6 py-3 text-center font-body text-body leading-tight font-bold text-bone hover:border-blood";

export function JumpScareOverlay({
  open,
  retryVisible,
  onRetry,
  children,
  artRef,
  containerRef,
  retryRef,
}: JumpScareOverlayProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const retryButton = useRef<HTMLButtonElement | null>(null);
  // True once this opening has retried; reset when the overlay closes.
  const retried = useRef(false);

  const setContainer = useCallback(
    (node: HTMLDivElement | null) => {
      container.current = node;
      assignRef(containerRef, node);
    },
    [containerRef],
  );
  const setRetryButton = useCallback(
    (node: HTMLButtonElement | null) => {
      retryButton.current = node;
      assignRef(retryRef, node);
    },
    [retryRef],
  );

  const retry = useCallback(() => {
    if (retried.current) return;
    retried.current = true;
    onRetry();
  }, [onRetry]);

  // Layout effects, so the page is inert and focus is inside the dialog
  // before the first frame of the scare paints. Focus moves first, so it is
  // never left on an element that is about to become inert (Req 15.13).
  useLayoutEffect(() => {
    const dialog = container.current;
    if (!open || dialog === null) return;
    dialog.focus({ preventScroll: true });
    const restore = inertOutside(dialog);
    return () => {
      restore();
      retried.current = false;
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && retryVisible) {
      retryButton.current?.focus({ preventScroll: true });
    }
  }, [open, retryVisible]);

  // Escape is retry once the control shows (Req 6.6) and is ignored before
  // that (Req 6.9). It listens on the document, so Escape also works while
  // focus is on the ControlBar.
  useEffect(() => {
    if (!open || !retryVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      retry();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, retryVisible, retry]);

  if (!open) return null;

  return (
    <div
      ref={setContainer}
      role="dialog"
      aria-modal="true"
      aria-label={copy.scare.label}
      tabIndex={-1}
      data-scare-overlay=""
      className="fixed inset-0 z-(--z-scare-overlay) overflow-hidden bg-abyss focus-visible:outline-none"
    >
      <div
        ref={artRef}
        aria-hidden="true"
        data-scare-art=""
        className="absolute inset-0"
      >
        {children}
      </div>
      {retryVisible ? (
        <div className="absolute inset-x-0 bottom-0 flex justify-center px-4 pb-[max(var(--spacing-12),env(safe-area-inset-bottom))]">
          <button
            ref={setRetryButton}
            type="button"
            className={retryButtonClass}
            onClick={retry}
          >
            {copy.retry}
          </button>
        </div>
      ) : null}
    </div>
  );
}
