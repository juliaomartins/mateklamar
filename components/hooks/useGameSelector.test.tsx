import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  selectPhase,
  selectProgress,
  selectSolved,
} from "@/lib/game/selectors";
import { createGameStore, type GameStore } from "@/lib/game/store";
import type { GameState } from "@/lib/game/types";
import { useGameSelector } from "./useGameSelector";

function Probe<T>({
  store,
  select,
  label,
  onRender,
}: {
  store: GameStore;
  select: (state: GameState) => T;
  label: string;
  onRender: () => void;
}) {
  const value = useGameSelector(store, select);
  onRender();
  return <output aria-label={label}>{JSON.stringify(value)}</output>;
}

describe("useGameSelector", () => {
  it("re-renders when the selected slice changes", () => {
    const store = createGameStore(4);
    const renders = { count: 0 };
    render(
      <Probe
        store={store}
        select={selectPhase}
        label="phase"
        onRender={() => (renders.count += 1)}
      />,
    );
    expect(screen.getByRole("status", { name: "phase" })).toHaveTextContent(
      '"entrance"',
    );
    const afterMount = renders.count;

    act(() => store.dispatch({ type: "START" }));

    expect(screen.getByRole("status", { name: "phase" })).toHaveTextContent(
      '"descent"',
    );
    expect(renders.count).toBe(afterMount + 1);
  });

  it("does not re-render on a no-op dispatch", () => {
    const store = createGameStore(4);
    const renders = { count: 0 };
    render(
      <Probe
        store={store}
        select={selectPhase}
        label="phase"
        onRender={() => (renders.count += 1)}
      />,
    );
    const afterMount = renders.count;

    act(() => {
      store.dispatch({ type: "RETRY" });
      store.dispatch({ type: "REPLAY" });
    });

    expect(renders.count).toBe(afterMount);
  });

  it("does not re-render when the state changes outside the selected slice", () => {
    const store = createGameStore(4);
    const renders = { count: 0 };
    render(
      <Probe
        store={store}
        select={selectSolved}
        label="solved"
        onRender={() => (renders.count += 1)}
      />,
    );
    const afterMount = renders.count;

    act(() => store.dispatch({ type: "START" }));

    expect(renders.count).toBe(afterMount);
  });

  it("re-renders with a memoized object slice without looping", () => {
    const store = createGameStore(4);
    const renders = { count: 0 };
    render(
      <Probe
        store={store}
        select={selectProgress}
        label="progress"
        onRender={() => (renders.count += 1)}
      />,
    );
    act(() => {
      store.dispatch({ type: "START" });
      store.dispatch({ type: "REACH_FIRST_CHALLENGE" });
      store.dispatch({ type: "ANSWER_CORRECT", index: 0 });
    });

    expect(screen.getByRole("status", { name: "progress" })).toHaveTextContent(
      '{"solved":1,"total":4}',
    );
    expect(renders.count).toBeLessThan(10);
  });

  it("renders the initial entrance state on the server", () => {
    const store = createGameStore(4);
    store.dispatch({ type: "START" });

    const html = renderToString(
      <Probe
        store={store}
        select={selectPhase}
        label="phase"
        onRender={() => undefined}
      />,
    );

    expect(html).toContain("&quot;entrance&quot;");
  });
});
