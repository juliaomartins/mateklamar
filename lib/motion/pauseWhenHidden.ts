/**
 * Pauses ambient work that nobody can see (Req 17.6, 17.7).
 *
 * One controller owns one shared IntersectionObserver and one
 * `visibilitychange` listener. Each registered layer runs only while it has
 * intersecting pixels on screen and the tab is visible; otherwise its
 * `pause()` is called. `resume()` continues from where `pause()` stopped, so a
 * layer never jumps or restarts.
 *
 * The controller calls `pause` and `resume` only on a change of state, never
 * twice in a row, so callers can map them directly onto `timeline.pause()` /
 * `timeline.resume()` or `gsap.ticker.remove()` / `gsap.ticker.add()`.
 *
 * Create it inside an effect: it reads `document` when it is created.
 */

/** The work a layer pauses and resumes. */
export interface PauseTarget {
  pause(): void;
  resume(): void;
}

export interface PauseControllerOptions {
  /** Defaults to the global `document`. */
  document?: Document;
  /**
   * Defaults to the global `IntersectionObserver`. When it is `undefined`
   * (old browsers, some test environments), every layer counts as on screen.
   */
  IntersectionObserverCtor?: typeof IntersectionObserver;
}

export interface PauseController {
  /**
   * Starts managing `target` for `element`. The target is treated as paused
   * when registered: `resume()` is called right away if the layer should run.
   * Returns an unregister function that stops observing the element; it does
   * not call `pause()`, so the caller tears the layer down itself.
   */
  register(element: Element, target: PauseTarget): () => void;
  /** Whether the layer for `element` is currently running. */
  isRunning(element: Element): boolean;
  /** Disconnects the observer and removes the listener. Safe to call twice. */
  dispose(): void;
}

interface Entry {
  readonly target: PauseTarget;
  onScreen: boolean;
  running: boolean;
}

/** Zero intersecting pixels means off screen, even if the edges touch. */
function hasVisiblePixels(entry: IntersectionObserverEntry): boolean {
  return entry.isIntersecting && entry.intersectionRatio > 0;
}

export function createPauseController(
  options: PauseControllerOptions = {},
): PauseController {
  const doc = options.document ?? document;
  const Observer =
    "IntersectionObserverCtor" in options
      ? options.IntersectionObserverCtor
      : globalThis.IntersectionObserver;
  const entries = new Map<Element, Entry>();
  let disposed = false;

  const apply = (entry: Entry) => {
    const shouldRun = !disposed && entry.onScreen && !doc.hidden;
    if (shouldRun === entry.running) return;
    entry.running = shouldRun;
    if (shouldRun) entry.target.resume();
    else entry.target.pause();
  };

  const observer =
    typeof Observer === "function"
      ? new Observer((records) => {
          for (const record of records) {
            const entry = entries.get(record.target);
            if (entry === undefined) continue;
            entry.onScreen = hasVisiblePixels(record);
            apply(entry);
          }
        })
      : null;

  const onVisibilityChange = () => {
    for (const entry of entries.values()) apply(entry);
  };
  doc.addEventListener("visibilitychange", onVisibilityChange);

  return {
    register(element, target) {
      if (disposed) return () => {};
      const entry: Entry = { target, onScreen: true, running: false };
      entries.set(element, entry);
      observer?.observe(element);
      apply(entry);
      return () => {
        if (entries.get(element) !== entry) return;
        entries.delete(element);
        observer?.unobserve(element);
      };
    },
    isRunning(element) {
      return entries.get(element)?.running ?? false;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      doc.removeEventListener("visibilitychange", onVisibilityChange);
      entries.clear();
    },
  };
}
