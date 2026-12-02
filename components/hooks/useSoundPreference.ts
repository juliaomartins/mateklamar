import { useSyncExternalStore } from "react";
import type { PreferenceStore, SoundPreference } from "@/lib/preference/store";

/**
 * Subscribes a component to the Sound_Preference (Req 12.9, 12.10).
 *
 * The server snapshot is always `'unset'`, so the prerendered entrance shows
 * the two sound choices. During hydration React renders with that same
 * snapshot, then re-renders with the client snapshot, which reads
 * sessionStorage. A stored `enabled` or `disabled` therefore appears right
 * after hydration with no mismatch, and storage is never read during the
 * server render.
 *
 * The store is passed as an argument. Task 7.1's `ExperienceContext` can wrap
 * this hook to read the store from context.
 */
export function useSoundPreference(store: PreferenceStore): SoundPreference {
  return useSyncExternalStore(
    store.subscribe,
    store.getClientSnapshot,
    store.getServerSnapshot,
  );
}
