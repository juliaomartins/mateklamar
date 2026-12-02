import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createScareEngine,
  IDLE_DEADLINE_MS,
  PREPARE_TIMEOUT_MS,
  scheduleIdle,
} from "@/lib/scare/engine";
import { createScareRegistry } from "@/lib/scare/registry";
import { FALLBACK_VARIANT_ID, selectVariant } from "@/lib/scare/select";
import type { ScareVariant } from "@/lib/scare/types";
import { SCARE_WATCHDOG_MS, startWatchdog } from "@/lib/scare/watchdog";

/** A stub variant whose `prepare()` the test settles by hand. */
function stubVariant(id: string) {
  let resolve: () => void = () => {};
  let reject: (error: Error) => void = () => {};
  const prepare = vi.fn(
    () =>
      new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  const variant: ScareVariant = {
    id,
    prepare,
    assetsReady: false,
    play: () => ({ stop: () => {} }),
    luminanceTrack: () => [],
  };
  return {
    variant,
    prepare,
    resolve: () => resolve(),
    reject: () => reject(new Error(`${id} failed to load`)),
  };
}

function setup(ids: readonly string[]) {
  const registry = createScareRegistry();
  const stubs = ids.map(stubVariant);
  stubs.forEach((stub) => registry.register(stub.variant));
  const engine = createScareEngine({ variants: registry.list });
  const byId = (id: string) => {
    const stub = stubs.find((s) => s.variant.id === id);
    if (!stub) throw new Error(`no stub ${id}`);
    return stub;
  };
  return { engine, stubs, byId, registry };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createScareEngine preload", () => {
  it("prepares nothing until idle time, then prepares every variant once", async () => {
    const { engine, stubs } = setup(["a", "b", "c"]);

    engine.preload();
    engine.preload();
    stubs.forEach((stub) => expect(stub.prepare).not.toHaveBeenCalled());
    expect(engine.status("a")).toBe("pending");

    await vi.advanceTimersByTimeAsync(0);
    stubs.forEach((stub) => expect(stub.prepare).toHaveBeenCalledTimes(1));
  });

  it("uses requestIdleCallback with a deadline when the browser has it", () => {
    const requestIdleCallback = vi.fn((run: IdleRequestCallback) => {
      run({ didTimeout: false, timeRemaining: () => 50 });
      return 7;
    });
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);
    const run = vi.fn();

    const cancel = scheduleIdle(run);
    cancel();

    expect(run).toHaveBeenCalledTimes(1);
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), {
      timeout: IDLE_DEADLINE_MS,
    });
    expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  });

  it("makes a variant usable once prepare() resolves", async () => {
    const { engine, byId } = setup(["a", "b"]);
    engine.preload();
    await vi.advanceTimersByTimeAsync(0);

    // Still loading at scare time: ineligible (Req 7.8).
    expect(engine.usableIds()).toEqual([]);

    byId("b").resolve();
    byId("a").resolve();
    await vi.advanceTimersByTimeAsync(0);

    // Registration order, not settlement order.
    expect(engine.usableIds()).toEqual(["a", "b"]);
    expect(engine.status("a")).toBe("ready");
  });

  it("excludes a variant whose prepare() is still pending after 10 s, even if it resolves later", async () => {
    const { engine, byId } = setup(["slow", "fast"]);
    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    byId("fast").resolve();

    await vi.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS - 1);
    expect(engine.status("slow")).toBe("pending");

    await vi.advanceTimersByTimeAsync(1);
    expect(engine.status("slow")).toBe("failed");
    expect(engine.usableIds()).toEqual(["fast"]);

    byId("slow").resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.usableIds()).toEqual(["fast"]);
  });

  it("excludes a variant whose prepare() rejects or throws", async () => {
    const registry = createScareRegistry();
    const rejecting = stubVariant("rejecting");
    const ok = stubVariant("ok");
    const throwing: ScareVariant = {
      ...stubVariant("throwing").variant,
      prepare: () => {
        throw new Error("sync failure");
      },
    };
    [rejecting.variant, throwing, ok.variant].forEach((v) =>
      registry.register(v),
    );
    const engine = createScareEngine({ variants: registry.list });

    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    rejecting.reject();
    ok.resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(engine.status("rejecting")).toBe("failed");
    expect(engine.status("throwing")).toBe("failed");
    expect(engine.usableIds()).toEqual(["ok"]);
  });

  it("never lists the fallback, so selectVariant plays it only when nothing else is usable", async () => {
    const { engine, byId } = setup([FALLBACK_VARIANT_ID, "a"]);
    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    byId(FALLBACK_VARIANT_ID).resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(engine.usableIds()).toEqual([]);
    expect(selectVariant(engine.usableIds(), null, () => 0)).toBe(
      FALLBACK_VARIANT_ID,
    );

    byId("a").resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.usableIds()).toEqual(["a"]);
  });

  it("ignores settlements after dispose and prepares unsettled variants again on the next preload", async () => {
    const { engine, byId } = setup(["settled", "unsettled"]);
    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    byId("settled").resolve();
    await vi.advanceTimersByTimeAsync(0);

    engine.dispose();
    byId("unsettled").resolve();
    await vi.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS);
    expect(engine.status("settled")).toBe("ready");
    expect(engine.status("unsettled")).toBe("idle");

    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    expect(byId("settled").prepare).toHaveBeenCalledTimes(1);
    expect(byId("unsettled").prepare).toHaveBeenCalledTimes(2);
    byId("unsettled").resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.usableIds()).toEqual(["settled", "unsettled"]);
  });
});

describe("createScareEngine Run tracking", () => {
  it("excludes a variant that threw for the rest of the Run", async () => {
    const { engine, stubs } = setup(["a", "b"]);
    engine.preload();
    await vi.advanceTimersByTimeAsync(0);
    stubs.forEach((stub) => stub.resolve());
    await vi.advanceTimersByTimeAsync(0);

    engine.markThrown("a");
    expect(engine.usableIds()).toEqual(["b"]);
    expect(selectVariant(engine.usableIds(), "b", () => 0)).toBe("b");

    engine.resetRun();
    expect(engine.usableIds()).toEqual(["a", "b"]);
  });

  it("resolves an id to its variant, an unknown id to the fallback, or null", () => {
    const { engine, byId } = setup(["a", FALLBACK_VARIANT_ID]);
    expect(engine.resolve("a")).toBe(byId("a").variant);
    expect(engine.resolve("missing")).toBe(byId(FALLBACK_VARIANT_ID).variant);
    expect(engine.resolve(null)).toBe(byId(FALLBACK_VARIANT_ID).variant);

    expect(setup(["a"]).engine.resolve("missing")).toBeNull();
  });
});

describe("startWatchdog", () => {
  it("fires once at 5000 ms", () => {
    const onTimeout = vi.fn();
    const watchdog = startWatchdog(onTimeout);

    vi.advanceTimersByTime(SCARE_WATCHDOG_MS - 1);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(watchdog.fired).toBe(false);

    vi.advanceTimersByTime(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(watchdog.fired).toBe(true);

    watchdog.cancel();
    vi.advanceTimersByTime(SCARE_WATCHDOG_MS);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("does nothing once cancelled", () => {
    const onTimeout = vi.fn();
    startWatchdog(onTimeout).cancel();

    vi.advanceTimersByTime(SCARE_WATCHDOG_MS * 2);
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
