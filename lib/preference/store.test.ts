import { describe, expect, it, vi } from "vitest";

import {
  createPreferenceStore,
  SOUND_PREFERENCE_KEY,
  type PreferenceStorage,
} from "./store";

// A plain in-memory stand-in for sessionStorage, so the tests never touch
// jsdom's real storage and can make individual methods throw.
function createFakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  } satisfies PreferenceStorage;
  return { storage, data };
}

function securityError() {
  return new DOMException("The operation is insecure.", "SecurityError");
}

describe("createPreferenceStore", () => {
  it("uses the mateklamar.sound key", () => {
    expect(SOUND_PREFERENCE_KEY).toBe("mateklamar.sound");
  });

  it("returns 'unset' as the server snapshot without reading storage", () => {
    const getStorage = vi.fn(() => createFakeStorage().storage);
    const store = createPreferenceStore(getStorage);

    expect(store.getServerSnapshot()).toBe("unset");
    expect(getStorage).not.toHaveBeenCalled();
  });

  it("does not read storage when the store is created", () => {
    const { storage } = createFakeStorage({
      [SOUND_PREFERENCE_KEY]: "enabled",
    });
    const getStorage = vi.fn(() => storage);

    createPreferenceStore(getStorage);

    expect(getStorage).not.toHaveBeenCalled();
    expect(storage.getItem).not.toHaveBeenCalled();
  });

  it.each(["enabled", "disabled"] as const)(
    "reads a stored '%s' value on the first client snapshot",
    (value) => {
      const { storage } = createFakeStorage({ [SOUND_PREFERENCE_KEY]: value });
      const store = createPreferenceStore(() => storage);

      expect(store.getClientSnapshot()).toBe(value);
    },
  );

  it("reads 'unset' when no value is stored", () => {
    const { storage } = createFakeStorage();
    const store = createPreferenceStore(() => storage);

    expect(store.getClientSnapshot()).toBe("unset");
  });

  it.each(["unset", "", "ENABLED", "true", "on", '"enabled"'])(
    "reads 'unset' for the unrecognized stored value %j",
    (value) => {
      const { storage } = createFakeStorage({ [SOUND_PREFERENCE_KEY]: value });
      const store = createPreferenceStore(() => storage);

      expect(store.getClientSnapshot()).toBe("unset");
    },
  );

  it("memoizes the client read so storage is read once", () => {
    const { storage, data } = createFakeStorage({
      [SOUND_PREFERENCE_KEY]: "enabled",
    });
    const getStorage = vi.fn(() => storage);
    const store = createPreferenceStore(getStorage);

    const first = store.getClientSnapshot();
    data.set(SOUND_PREFERENCE_KEY, "disabled");
    const second = store.getClientSnapshot();

    expect(first).toBe("enabled");
    expect(second).toBe("enabled");
    expect(getStorage).toHaveBeenCalledTimes(1);
    expect(storage.getItem).toHaveBeenCalledTimes(1);
  });

  it.each(["enabled", "disabled"] as const)(
    "writes '%s' to storage under the key and updates the snapshot",
    (value) => {
      const { storage, data } = createFakeStorage();
      const store = createPreferenceStore(() => storage);

      store.set(value);

      expect(data.get(SOUND_PREFERENCE_KEY)).toBe(value);
      expect(store.getClientSnapshot()).toBe(value);
    },
  );

  it("never writes a value other than 'enabled' or 'disabled'", () => {
    const { storage } = createFakeStorage();
    const store = createPreferenceStore(() => storage);

    store.getClientSnapshot();
    store.set("enabled");
    store.set("disabled");
    // A caller that bypasses the type checker must not persist 'unset'.
    store.set("unset" as unknown as "enabled");
    store.set("loud" as unknown as "enabled");

    const written = storage.setItem.mock.calls.map(([, value]) => value);
    expect(written).toEqual(["enabled", "disabled"]);
    expect(store.getClientSnapshot()).toBe("disabled");
  });

  it("writes to storage before notifying subscribers", () => {
    const { storage, data } = createFakeStorage();
    const store = createPreferenceStore(() => storage);
    const seenInStorage: (string | undefined)[] = [];
    store.subscribe(() => seenInStorage.push(data.get(SOUND_PREFERENCE_KEY)));

    store.set("enabled");

    expect(seenInStorage).toEqual(["enabled"]);
  });

  it("notifies subscribers only when the value changes", () => {
    const { storage } = createFakeStorage();
    const store = createPreferenceStore(() => storage);
    const listener = vi.fn();
    store.subscribe(listener);

    store.set("enabled");
    store.set("enabled");
    store.set("disabled");

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("returns an unsubscribe function that stops notifications", () => {
    const { storage } = createFakeStorage();
    const store = createPreferenceStore(() => storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    unsubscribe();
    store.set("enabled");

    expect(typeof unsubscribe).toBe("function");
    expect(listener).not.toHaveBeenCalled();
  });

  it("returns the same primitive from repeated client snapshots", () => {
    const { storage } = createFakeStorage({
      [SOUND_PREFERENCE_KEY]: "disabled",
    });
    const store = createPreferenceStore(() => storage);

    expect(
      Object.is(store.getClientSnapshot(), store.getClientSnapshot()),
    ).toBe(true);
  });

  describe("when sessionStorage is unavailable", () => {
    it("falls back to memory when getStorage throws", () => {
      const store = createPreferenceStore(() => {
        throw securityError();
      });

      expect(() => store.getClientSnapshot()).not.toThrow();
      expect(store.getClientSnapshot()).toBe("unset");
      expect(() => store.set("enabled")).not.toThrow();
      expect(store.getClientSnapshot()).toBe("enabled");
    });

    it("falls back to memory when getStorage returns null", () => {
      const store = createPreferenceStore(() => null);

      expect(store.getClientSnapshot()).toBe("unset");
      store.set("disabled");
      expect(store.getClientSnapshot()).toBe("disabled");
    });

    it("falls back to memory when getItem throws", () => {
      const { storage } = createFakeStorage();
      storage.getItem.mockImplementation(() => {
        throw securityError();
      });
      const store = createPreferenceStore(() => storage);

      expect(() => store.getClientSnapshot()).not.toThrow();
      expect(store.getClientSnapshot()).toBe("unset");
      store.set("enabled");
      expect(store.getClientSnapshot()).toBe("enabled");
    });

    it("keeps the value in memory and notifies when setItem throws", () => {
      const { storage } = createFakeStorage();
      storage.setItem.mockImplementation(() => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      });
      const store = createPreferenceStore(() => storage);
      const listener = vi.fn();
      store.subscribe(listener);

      expect(() => store.set("enabled")).not.toThrow();
      expect(store.getClientSnapshot()).toBe("enabled");
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });
});
