import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gsapMock = vi.hoisted(() => {
  let active = false;
  const tween = { isActive: () => active };
  return {
    tween,
    setActive(next: boolean) {
      active = next;
    },
    to: vi.fn(() => tween),
    registerPlugin: vi.fn(),
  };
});

vi.mock("gsap", () => ({
  default: { to: gsapMock.to, registerPlugin: gsapMock.registerPlugin },
}));
vi.mock("gsap/ScrollToPlugin", () => ({
  ScrollToPlugin: { name: "scrollTo" },
}));

import { motionDuration, motionEase } from "@/lib/design/tokens";
import { scrollToSection } from "./scroll";

describe("scrollToSection", () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    gsapMock.to.mockClear();
    gsapMock.registerPlugin.mockClear();
    gsapMock.setActive(false);
    scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("tweens the window with scrollTo and autoKill in full motion, within 2000 ms", () => {
    const tween = scrollToSection(640, false);

    expect(tween).toBe(gsapMock.tween);
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
    expect(gsapMock.to).toHaveBeenCalledWith(window, {
      scrollTo: { y: 640, offsetY: 0, autoKill: true },
      duration: motionDuration.cinematic / 1000,
      ease: motionEase.sink.gsap,
      overwrite: "auto",
    });
    expect(motionDuration.cinematic).toBeLessThanOrEqual(2000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("passes an element target through and offsets by its scroll-margin-top", () => {
    const section = document.createElement("section");
    section.style.scrollMarginTop = "48px";
    document.body.append(section);

    scrollToSection(section, false, { offsetY: 8 });

    expect(gsapMock.to).toHaveBeenCalledWith(
      window,
      expect.objectContaining({
        scrollTo: { y: section, offsetY: 56, autoKill: true },
      }),
    );
  });

  it("jumps instantly with window.scrollTo and no tween in reduced motion", () => {
    const tween = scrollToSection(640, true);

    expect(tween).toBeNull();
    expect(gsapMock.to).not.toHaveBeenCalled();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: 640, behavior: "instant" });
  });

  it("jumps to an element's document top minus its scroll margin in reduced motion", () => {
    const section = document.createElement("section");
    section.style.scrollMarginTop = "20px";
    document.body.append(section);
    vi.spyOn(section, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 900, width: 100, height: 100 }),
    );

    scrollToSection(section, true);

    expect(scrollTo).toHaveBeenCalledWith({ top: 880, behavior: "instant" });
  });

  it("starts no second scroll while the first tween is still running", () => {
    scrollToSection(640, false);
    gsapMock.setActive(true);

    const second = scrollToSection(1280, false);

    expect(second).toBe(gsapMock.tween);
    expect(gsapMock.to).toHaveBeenCalledTimes(1);
  });
});
