export type SoundPreference = "enabled" | "disabled" | "unset";

export type StoredSoundPreference = Exclude<SoundPreference, "unset">;

/** The sessionStorage key that holds the Sound_Preference. */
export const SOUND_PREFERENCE_KEY = "mateklamar.sound";

/** The subset of the Web Storage API the store needs. */
export type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Returns the storage to use, or null/undefined when none exists. It may
 * throw, e.g. a SecurityError when reading `window.sessionStorage`.
 */
export type GetPreferenceStorage = () => PreferenceStorage | null | undefined;

export interface PreferenceStore {
  /** Reads sessionStorage lazily on the first call, then returns the memo. */
  getClientSnapshot(): SoundPreference;
  /** Always 'unset', so the server render never depends on storage. */
  getServerSnapshot(): "unset";
  /** Writes sessionStorage, then notifies subscribers if the value changed. */
  set(next: StoredSoundPreference): void;
  subscribe(listener: () => void): () => void;
}

function isStoredSoundPreference(
  value: unknown,
): value is StoredSoundPreference {
  return value === "enabled" || value === "disabled";
}

/**
 * Creates a Sound_Preference store for `useSyncExternalStore`. Nothing reads
 * storage until the first `getClientSnapshot()` or `set()`. If storage is
 * missing or throws, the value lives in memory for the page load and the
 * error is swallowed (Req 12.11).
 */
export function createPreferenceStore(
  getStorage: GetPreferenceStorage,
): PreferenceStore {
  const listeners = new Set<() => void>();
  // null means storage has not been read yet.
  let current: SoundPreference | null = null;

  function readStorage(): SoundPreference {
    try {
      const value = getStorage()?.getItem(SOUND_PREFERENCE_KEY);
      return isStoredSoundPreference(value) ? value : "unset";
    } catch {
      return "unset";
    }
  }

  function writeStorage(value: StoredSoundPreference): void {
    try {
      getStorage()?.setItem(SOUND_PREFERENCE_KEY, value);
    } catch {
      // Keep the in-memory value; the Visitor sees no error.
    }
  }

  function getClientSnapshot(): SoundPreference {
    if (current === null) {
      current = readStorage();
    }
    return current;
  }

  return {
    getClientSnapshot,
    getServerSnapshot: () => "unset",
    set(next) {
      // Guards callers that bypass the type checker: 'unset' and unknown
      // values are never persisted.
      if (!isStoredSoundPreference(next)) {
        return;
      }
      const previous = getClientSnapshot();
      writeStorage(next);
      current = next;
      if (previous !== next) {
        listeners.forEach((listener) => listener());
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
