"use client";

import { createContext, use } from "react";
import type {
  DomFocus,
  ExperienceController,
  LiveAnnouncer,
} from "@/lib/controller/ExperienceController";
import type { GameStore } from "@/lib/game/store";
import type { PreferenceStore } from "@/lib/preference/store";

/**
 * Everything HorrorLanding creates once per page load. Components read store
 * slices with `useGameSelector(gameStore, ...)` and
 * `useSoundPreference(preferenceStore)`, forward gestures to `controller`,
 * and register focusable elements with `focus.register(target, element)`
 * from a ref callback (return its unregister function as the ref cleanup).
 */
export interface Experience {
  readonly gameStore: GameStore;
  readonly preferenceStore: PreferenceStore;
  readonly controller: ExperienceController;
  readonly focus: DomFocus;
  readonly live: LiveAnnouncer;
}

export const ExperienceContext = createContext<Experience | null>(null);

/** Returns the Experience. Throws when called outside HorrorLanding. */
export function useExperience(): Experience {
  const experience = use(ExperienceContext);
  if (!experience) {
    throw new Error("useExperience must be used inside <HorrorLanding>.");
  }
  return experience;
}
