/**
 * Scare watchdog (Requirement 18.7).
 *
 * Effects layer: a single timer. If the retry control has not appeared
 * within 5000 ms of a scare starting, the JumpScareEngine host stops the
 * scare and shows retry, so a variant that never ends cannot trap the
 * Visitor.
 */

/** How long a scare may run before the watchdog forces the retry control. */
export const SCARE_WATCHDOG_MS = 5000;

export interface Watchdog {
  /** Disarms the watchdog. Idempotent; a fired watchdog stays fired. */
  cancel(): void;
  /** True once `onTimeout` has run. */
  readonly fired: boolean;
}

/**
 * Arms a one-shot timer that calls `onTimeout` after `timeoutMs` unless
 * `cancel()` runs first. Call it from an effect or handler only.
 */
export function startWatchdog(
  onTimeout: () => void,
  timeoutMs: number = SCARE_WATCHDOG_MS,
): Watchdog {
  let fired = false;
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    timer = null;
    fired = true;
    onTimeout();
  }, timeoutMs);

  return {
    cancel() {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
    },
    get fired() {
      return fired;
    },
  };
}
