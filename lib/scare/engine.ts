/**
 * Scare_Engine availability tracking (design.md "Jump-Scare Architecture",
 * Requirements 7.8, 7.9, 7.12, 18.6).
 *
 * Effects layer: it schedules browser idle work and timers, so `preload()`
 * must be called from an effect, never during render. Creating the engine
 * reads no browser API, so it can be built in a `useState` initializer.
 *
 * Each registered variant moves through one status for the page load:
 *
 * - `idle`: `preload()` has not reached it yet.
 * - `pending`: its `prepare()` is scheduled or running.
 * - `ready`: `prepare()` resolved within {@link PREPARE_TIMEOUT_MS}.
 * - `failed`: `prepare()` rejected, threw, or was still pending after
 *   {@link PREPARE_TIMEOUT_MS}. A late resolution does not revive it.
 *
 * On top of that, a variant that threw while playing is excluded for the rest
 * of the Run (`markThrown`); `resetRun()` clears that set when a new Run
 * starts. Asset failures are kept for the page load, because nothing reloads
 * the assets.
 *
 * `usableIds()` is what `selectVariant` receives: ready, not thrown this Run,
 * and never the fallback id. The fallback `the-dark` is excluded on purpose:
 * `selectVariant` returns it only when no other variant is usable
 * (Req 7.12), so listing it would let it win ordinary draws.
 */
import { getScareVariants } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID } from "@/lib/scare/select";
import type { ScareVariant } from "@/lib/scare/types";

/** A variant whose assets are not ready this long after preload starts has failed. */
export const PREPARE_TIMEOUT_MS = 10_000;

/** Longest a requestIdleCallback may wait on a busy page before it runs anyway. */
export const IDLE_DEADLINE_MS = 2000;

export type VariantStatus = "idle" | "pending" | "ready" | "failed";

/** Schedules `run` for idle time and returns a function that cancels it. */
export type IdleScheduler = (run: () => void) => () => void;

/**
 * `requestIdleCallback` when the browser has it, otherwise a zero-delay
 * timeout that yields to the event loop first.
 */
export const scheduleIdle: IdleScheduler = (run) => {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(() => run(), {
      timeout: IDLE_DEADLINE_MS,
    });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(run, 0);
  return () => clearTimeout(id);
};

export interface ScareEngineOptions {
  /** Variant source; defaults to the module registry. */
  variants?: () => readonly ScareVariant[];
  /** Idle scheduler; defaults to {@link scheduleIdle}. */
  scheduleIdle?: IdleScheduler;
  /** Defaults to {@link PREPARE_TIMEOUT_MS}. */
  prepareTimeoutMs?: number;
}

export interface ScareEngine {
  /**
   * Starts preparing every registered variant in idle time and arms each
   * one's 10 s deadline now, so idle delay counts against it. Idempotent
   * until `dispose()`.
   */
  preload(): void;
  /** Ids that `selectVariant` may draw from, in registration order. */
  usableIds(): string[];
  status(id: string): VariantStatus;
  /**
   * The variant to play for `id`: the registered variant with that id, or
   * the fallback when `id` is null or unknown, or null when neither exists.
   */
  resolve(id: string | null): ScareVariant | null;
  /** The variant threw while playing; exclude it for the rest of the Run. */
  markThrown(id: string): void;
  /** A new Run starts: variants that threw get another chance. */
  resetRun(): void;
  /**
   * Cancels scheduled preparation and deadlines and ignores later
   * settlements. Settled results are kept; unsettled variants return to
   * `idle`, so a following `preload()` prepares them again.
   */
  dispose(): void;
}

export function createScareEngine({
  variants = getScareVariants,
  scheduleIdle: schedule = scheduleIdle,
  prepareTimeoutMs = PREPARE_TIMEOUT_MS,
}: ScareEngineOptions = {}): ScareEngine {
  const statuses = new Map<string, VariantStatus>();
  const thrown = new Set<string>();
  const cancels: Array<() => void> = [];
  // Bumped by dispose(), so settlements from an earlier preload are ignored.
  let generation = 0;
  let started = false;

  function settle(id: string, next: "ready" | "failed", from: number): void {
    if (from !== generation || statuses.get(id) !== "pending") return;
    statuses.set(id, next);
  }

  function prepare(variant: ScareVariant, from: number): void {
    try {
      variant.prepare().then(
        () => settle(variant.id, "ready", from),
        () => settle(variant.id, "failed", from),
      );
    } catch {
      settle(variant.id, "failed", from);
    }
  }

  return {
    preload() {
      if (started) return;
      started = true;
      const from = generation;
      for (const variant of variants()) {
        // A variant settled by an earlier preload keeps its result.
        if (statuses.has(variant.id)) continue;
        statuses.set(variant.id, "pending");
        const deadline = setTimeout(
          () => settle(variant.id, "failed", from),
          prepareTimeoutMs,
        );
        cancels.push(() => clearTimeout(deadline));
        cancels.push(schedule(() => prepare(variant, from)));
      }
    },
    usableIds() {
      return variants()
        .map((variant) => variant.id)
        .filter(
          (id) =>
            id !== FALLBACK_VARIANT_ID &&
            statuses.get(id) === "ready" &&
            !thrown.has(id),
        );
    },
    status: (id) => statuses.get(id) ?? "idle",
    resolve(id) {
      const list = variants();
      return (
        list.find((variant) => variant.id === id) ??
        list.find((variant) => variant.id === FALLBACK_VARIANT_ID) ??
        null
      );
    },
    markThrown(id) {
      thrown.add(id);
    },
    resetRun() {
      thrown.clear();
    },
    dispose() {
      generation += 1;
      started = false;
      for (const cancel of cancels.splice(0)) cancel();
      // Unsettled variants go back to idle, so a later preload (React
      // StrictMode remounts the effect) prepares them again.
      for (const [id, status] of statuses) {
        if (status === "pending") statuses.delete(id);
      }
    },
  };
}
