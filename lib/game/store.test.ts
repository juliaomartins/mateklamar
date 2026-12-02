import { describe, expect, it, vi } from "vitest";
import {
  selectIntensity,
  selectPendingVariantId,
  selectPhase,
  selectProgress,
  selectSolved,
  selectTotal,
} from "./selectors";
import { createGameStore } from "./store";
import { createInitialState } from "./transition";

describe("createGameStore", () => {
  it("starts in the entrance state for the given total", () => {
    const store = createGameStore(5);

    expect(store.getState()).toEqual(createInitialState(5));
  });

  it("rejects an invalid total", () => {
    expect(() => createGameStore(0)).toThrow(RangeError);
  });

  it("applies the reducer and notifies each subscriber once on a change", () => {
    const store = createGameStore(4);
    const a = vi.fn();
    const b = vi.fn();
    store.subscribe(a);
    store.subscribe(b);

    store.dispatch({ type: "START" });

    expect(store.getState().phase).toBe("descent");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("notifies zero subscribers and keeps state identity on a no-op event", () => {
    const store = createGameStore(4);
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.getState();

    // Each of these is a no-op cell of the transition table in `entrance`.
    store.dispatch({ type: "RETRY" });
    store.dispatch({ type: "EXIT" });
    store.dispatch({ type: "REPLAY" });
    store.dispatch({ type: "ANSWER_CORRECT", index: 0 });

    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe, and unsubscribe is idempotent", () => {
    const store = createGameStore(4);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    unsubscribe();
    unsubscribe();
    store.dispatch({ type: "START" });

    expect(listener).not.toHaveBeenCalled();
  });

  it("still notifies later subscribers when one unsubscribes mid-notification", () => {
    const store = createGameStore(4);
    const late = vi.fn();
    const unsubscribeEarly = store.subscribe(() => unsubscribeEarly());
    store.subscribe(late);

    store.dispatch({ type: "START" });

    expect(late).toHaveBeenCalledTimes(1);
  });

  it("keeps one cached initial state that dispatch never replaces", () => {
    const store = createGameStore(4);
    const initial = store.getInitialState();

    store.dispatch({ type: "START" });

    expect(store.getInitialState()).toBe(initial);
    expect(initial.phase).toBe("entrance");
  });

  it("exposes methods that work when detached from the store object", () => {
    const { dispatch, getState, subscribe } = createGameStore(4);
    const listener = vi.fn();
    subscribe(listener);

    dispatch({ type: "START" });

    expect(getState().phase).toBe("descent");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("game selectors", () => {
  it("read phase, progress, intensity, and pending variant", () => {
    const store = createGameStore(4);
    store.dispatch({ type: "START" });
    store.dispatch({ type: "REACH_FIRST_CHALLENGE" });
    store.dispatch({ type: "ANSWER_CORRECT", index: 0 });
    store.dispatch({
      type: "ANSWER_INCORRECT",
      index: 1,
      variantId: "rush-zoom",
    });
    const state = store.getState();

    expect(selectPhase(state)).toBe("scaring");
    expect(selectSolved(state)).toBe(1);
    expect(selectTotal(state)).toBe(4);
    expect(selectProgress(state)).toEqual({ solved: 1, total: 4 });
    expect(selectIntensity(state)).toBe(1);
    expect(selectPendingVariantId(state)).toBe("rush-zoom");
  });

  it("return the same progress object for the same state identity", () => {
    const state = createInitialState(4);

    expect(selectProgress(state)).toBe(selectProgress(state));
  });
});
