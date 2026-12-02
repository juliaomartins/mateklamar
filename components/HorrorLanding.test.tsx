import { act, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExperience } from "@/components/ExperienceContext";
import { HorrorLanding } from "@/components/HorrorLanding";
import { useSoundPreference } from "@/components/hooks/useSoundPreference";
import { SOUND_PREFERENCE_KEY } from "@/lib/preference/store";

/** Renders the Sound_Preference through the context, like a section would. */
function PreferenceProbe() {
  const { preferenceStore } = useExperience();
  return <p data-testid="preference">{useSoundPreference(preferenceStore)}</p>;
}

/**
 * Records the browser-API call counts at layout-effect time. Every layout
 * effect runs after render and commit but before any passive effect, so the
 * counts here are exactly the calls made while rendering and hydrating.
 */
function RenderPhaseProbe({ onCommit }: { onCommit: () => void }) {
  useLayoutEffect(onCommit, [onCommit]);
  return null;
}

// jsdom has no matchMedia, and ScrollTrigger calls it while registering at
// import time, so the stub must exist before the imports run. GSAP uses the
// legacy `addListener`; HorrorLanding uses `addEventListener`, so the
// `listeners` set below holds HorrorLanding's listener only.
const media = vi.hoisted(() => {
  const legacyQuery = {
    matches: false,
    addListener: () => {},
    removeListener: () => {},
  };
  const state: { impl: (query: string) => unknown } = {
    impl: () => legacyQuery,
  };
  window.matchMedia = ((query: string) =>
    state.impl(query)) as typeof window.matchMedia;
  return { state, legacyQuery };
});

function stubMatchMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    ...media.legacyQuery,
    matches,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: (_type: string, listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.delete(listener);
    },
  };
  const matchMedia = vi.fn<(media: string) => typeof query>(() => query);
  media.state.impl = matchMedia;
  return { matchMedia, query, listeners };
}

describe("HorrorLanding", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    media.state.impl = () => media.legacyQuery;
    document.body.innerHTML = "";
  });

  it("hydrates the server HTML with no warning and reads no browser API during render", async () => {
    window.sessionStorage.setItem(SOUND_PREFERENCE_KEY, "enabled");
    const { matchMedia } = stubMatchMedia(false);
    const storageGet = vi.spyOn(Storage.prototype, "getItem");
    const random = vi.spyOn(Math, "random");
    const now = vi.spyOn(Date, "now");
    const counts = () => ({
      matchMedia: matchMedia.mock.calls.length,
      sessionStorage: storageGet.mock.calls.length,
      random: random.mock.calls.length,
      now: now.mock.calls.length,
    });
    const none = { matchMedia: 0, sessionStorage: 0, random: 0, now: 0 };

    const ui = (onCommit: () => void) => (
      <HorrorLanding>
        <PreferenceProbe />
        <RenderPhaseProbe onCommit={onCommit} />
      </HorrorLanding>
    );

    const html = renderToString(ui(() => {}));
    expect(counts()).toEqual(none);
    expect(html).toContain("<main>");
    expect(html).toContain(">unset<");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const consoleError = vi.spyOn(console, "error");
    let atCommit: ReturnType<typeof counts> | null = null;
    const onCommit = () => {
      atCommit ??= counts();
    };

    await act(async () => {
      hydrateRoot(container, ui(onCommit));
    });

    expect(consoleError).not.toHaveBeenCalled();
    expect(atCommit).toEqual(none);
    // Effects ran afterwards: the listener was attached and the stored
    // preference was restored without a mismatch.
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(screen.getByTestId("preference")).toHaveTextContent("enabled");
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("feeds reduced motion and page visibility to the controller and removes the listeners on unmount", () => {
    const { query, listeners } = stubMatchMedia(true);
    const addDocListener = vi.spyOn(document, "addEventListener");
    const removeDocListener = vi.spyOn(document, "removeEventListener");
    let reduced: () => boolean = () => false;
    function ControllerProbe() {
      const { controller } = useExperience();
      useLayoutEffect(() => {
        reduced = controller.isReducedMotion;
      }, [controller]);
      return null;
    }

    const { unmount } = render(
      <HorrorLanding>
        <ControllerProbe />
      </HorrorLanding>,
    );

    expect(reduced()).toBe(true);
    query.matches = false;
    act(() => {
      for (const listener of listeners) listener();
    });
    expect(reduced()).toBe(false);
    expect(addDocListener).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );

    unmount();

    expect(listeners.size).toBe(0);
    expect(removeDocListener).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
  });

  it("useExperience throws outside HorrorLanding", () => {
    function Orphan() {
      useExperience();
      return null;
    }
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<Orphan />)).toThrow(/inside <HorrorLanding>/);
  });
});
