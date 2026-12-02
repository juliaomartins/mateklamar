import { act, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/lib/content/copy";
import {
  createPreferenceStore,
  SOUND_PREFERENCE_KEY,
  type PreferenceStorage,
  type PreferenceStore,
} from "@/lib/preference/store";
import { useSoundPreference } from "./hooks/useSoundPreference";
import { SoundPermission } from "./SoundPermission";

/** In-memory Web Storage fake, injected through the store's storage seam. */
function memoryStorage(
  initial: Record<string, string> = {},
): PreferenceStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function storeWith(stored?: string): PreferenceStore {
  const storage = memoryStorage(
    stored === undefined ? {} : { [SOUND_PREFERENCE_KEY]: stored },
  );
  return createPreferenceStore(() => storage);
}

/** Wires SoundPermission to a real preference store, as the controller will. */
function Harness({
  store,
  onEnable = () => undefined,
  onStart = () => undefined,
}: {
  store: PreferenceStore;
  onEnable?: () => void;
  onStart?: () => void;
}) {
  const preference = useSoundPreference(store);
  return (
    <SoundPermission
      preference={preference}
      onEnable={() => {
        onEnable();
        store.set("enabled");
      }}
      onDisable={() => store.set("disabled")}
      onStart={onStart}
    />
  );
}

const enableName = copy.sound.enable;
const disableName = copy.sound.disable;
const startName = copy.start;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SoundPermission", () => {
  it("shows exactly the two sound choices and no START while unset", () => {
    render(<Harness store={storeWith()} />);

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      enableName,
      disableName,
    ]);
    expect(screen.queryByRole("button", { name: startName })).toBeNull();
  });

  it("skips the choices and shows START when 'enabled' is stored", () => {
    render(<Harness store={storeWith("enabled")} />);

    expect(screen.getByRole("button", { name: startName })).toBeVisible();
    expect(screen.queryByRole("button", { name: enableName })).toBeNull();
    expect(screen.queryByRole("button", { name: disableName })).toBeNull();
  });

  it("does not move focus to START when the preference is restored", () => {
    render(<Harness store={storeWith("disabled")} />);

    expect(screen.getByRole("button", { name: startName })).not.toHaveFocus();
  });

  it("treats an unrecognized stored value as unset", () => {
    render(<Harness store={storeWith("loud")} />);

    expect(screen.getByRole("button", { name: enableName })).toBeVisible();
    expect(screen.queryByRole("button", { name: startName })).toBeNull();
  });

  it("calls onEnable synchronously inside the click dispatch", () => {
    const store = storeWith();
    const events: string[] = [];
    let dispatching = false;
    const unlock = vi.fn(() => {
      // Inside act, React defers renders and effects until act exits, so this
      // is only true when the handler itself makes the call.
      events.push(dispatching ? "during-dispatch" : "after-dispatch");
      events.push(
        screen.queryByRole("button", { name: enableName }) === null
          ? "choices-gone"
          : "choices-mounted",
      );
    });
    render(<Harness store={store} onEnable={unlock} />);
    const enable = screen.getByRole("button", { name: enableName });

    act(() => {
      dispatching = true;
      enable.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      dispatching = false;
    });

    expect(unlock).toHaveBeenCalledTimes(1);
    expect(events).toEqual(["during-dispatch", "choices-mounted"]);
    expect(store.getClientSnapshot()).toBe("enabled");
  });

  it.each([
    ["ENABLE SOUND", enableName, "enabled"],
    ["CONTINUE WITHOUT SOUND", disableName, "disabled"],
  ])(
    "after %s, removes both choices and focuses START",
    async (_label, name, expected) => {
      const store = storeWith();
      render(<Harness store={store} />);

      act(() => {
        screen.getByRole("button", { name }).click();
      });

      const start = screen.getByRole("button", { name: startName });
      await waitFor(() => expect(start).toHaveFocus(), { timeout: 600 });
      expect(screen.queryByRole("button", { name: enableName })).toBeNull();
      expect(screen.queryByRole("button", { name: disableName })).toBeNull();
      expect(store.getClientSnapshot()).toBe(expected);
    },
  );

  it("calls onStart when START is activated", () => {
    const onStart = vi.fn();
    render(<Harness store={storeWith("enabled")} onStart={onStart} />);

    act(() => {
      screen.getByRole("button", { name: startName }).click();
    });

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("exposes startRef and enableRef to the caller", () => {
    const enableRef = { current: null as HTMLButtonElement | null };
    const startRef = { current: null as HTMLButtonElement | null };
    const { rerender } = render(
      <SoundPermission
        preference="unset"
        onEnable={() => undefined}
        onDisable={() => undefined}
        onStart={() => undefined}
        enableRef={enableRef}
        startRef={startRef}
      />,
    );
    expect(enableRef.current).toBe(
      screen.getByRole("button", { name: enableName }),
    );

    rerender(
      <SoundPermission
        preference="enabled"
        onEnable={() => undefined}
        onDisable={() => undefined}
        onStart={() => undefined}
        enableRef={enableRef}
        startRef={startRef}
      />,
    );
    expect(startRef.current).toBe(
      screen.getByRole("button", { name: startName }),
    );
  });

  it("renders every control as a native <button>", () => {
    const { container, rerender } = render(
      <SoundPermission
        preference="unset"
        onEnable={() => undefined}
        onDisable={() => undefined}
        onStart={() => undefined}
      />,
    );
    const check = () => {
      for (const control of screen.getAllByRole("button")) {
        expect(control.tagName).toBe("BUTTON");
        expect(control).toHaveAttribute("type", "button");
      }
      expect(container.querySelector("a")).toBeNull();
    };
    check();
    rerender(
      <SoundPermission
        preference="disabled"
        onEnable={() => undefined}
        onDisable={() => undefined}
        onStart={() => undefined}
      />,
    );
    check();
  });
});

describe("useSoundPreference", () => {
  it("renders 'unset' on the server and restores the stored value after hydration", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const serverStore = storeWith("enabled");
    const html = renderToString(<Harness store={serverStore} />);

    // The server never reads storage: it renders the unset choices.
    expect(html).toContain(enableName);
    expect(html).not.toContain(startName);

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const clientStore = storeWith("enabled");
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <Harness store={clientStore} />);
    });

    const view = within(container);
    expect(view.getByRole("button", { name: startName })).toBeVisible();
    expect(view.queryByRole("button", { name: enableName })).toBeNull();
    // A restore is not a Visitor choice, so focus stays put.
    expect(view.getByRole("button", { name: startName })).not.toHaveFocus();
    expect(errors).not.toHaveBeenCalled();

    act(() => root?.unmount());
    container.remove();
  });
});
