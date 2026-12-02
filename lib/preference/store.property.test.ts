import fc from "fast-check";

import { describe, expect, it } from "vitest";

import {
  createPreferenceStore,
  SOUND_PREFERENCE_KEY,
  type GetPreferenceStorage,
  type PreferenceStorage,
  type SoundPreference,
  type StoredSoundPreference,
} from "./store";

/** How the fake sessionStorage behaves for one generated case. */
type StorageMode =
  | "ok"
  | "getItemThrows"
  | "setItemThrows"
  | "bothThrow"
  | "missing" // getStorage() returns null
  | "getStorageThrows"; // e.g. a SecurityError reading window.sessionStorage

type Op = { kind: "set"; value: string } | { kind: "read" };

interface FakeStorage {
  getStorage: GetPreferenceStorage;
  data: Map<string, string>;
  writes: { key: string; value: string }[];
}

function isStored(value: string | null): value is StoredSoundPreference {
  return value === "enabled" || value === "disabled";
}

/**
 * An in-memory stand-in for sessionStorage. The backing map is shared by
 * every store created over it, which models a page reload in the same tab.
 */
function createFakeStorage(
  prior: string | null,
  mode: StorageMode,
): FakeStorage {
  const data = new Map<string, string>();
  if (prior !== null) {
    data.set(SOUND_PREFERENCE_KEY, prior);
  }
  const writes: { key: string; value: string }[] = [];
  const fail = () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  };
  const storage: PreferenceStorage = {
    getItem: (key) => {
      if (mode === "getItemThrows" || mode === "bothThrow") fail();
      return data.get(key) ?? null;
    },
    setItem: (key, value) => {
      if (mode === "setItemThrows" || mode === "bothThrow") fail();
      writes.push({ key, value });
      data.set(key, value);
    },
  };
  const getStorage: GetPreferenceStorage = () => {
    if (mode === "missing") return null;
    if (mode === "getStorageThrows") fail();
    return storage;
  };
  return { getStorage, data, writes };
}

const storedValueArb = fc.constantFrom<StoredSoundPreference>(
  "enabled",
  "disabled",
);

// Strings that are not a valid stored preference, including near misses.
const invalidStringArb = fc.oneof(
  fc.constantFrom("unset", "", "ENABLED", "Disabled", " enabled", '"enabled"'),
  fc.string().filter((s) => s !== "enabled" && s !== "disabled"),
);

// Prior contents of sessionStorage: missing, a valid value, or junk.
const priorArb = fc.oneof(fc.constant(null), storedValueArb, invalidStringArb);

// `set` calls: valid values, plus 'unset' and junk that callers bypassing the
// type checker might pass, which the store must ignore.
const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 3,
    arbitrary: storedValueArb.map((value) => ({ kind: "set", value }) as const),
  },
  {
    weight: 1,
    arbitrary: invalidStringArb.map(
      (value) => ({ kind: "set", value }) as const,
    ),
  },
  { weight: 1, arbitrary: fc.constant({ kind: "read" } as const) },
);

const modeArb = fc.constantFrom<StorageMode>(
  "ok",
  "getItemThrows",
  "setItemThrows",
  "bothThrow",
  "missing",
  "getStorageThrows",
);

function interpret(value: string | null): SoundPreference {
  return isStored(value) ? value : "unset";
}

describe("Sound_Preference store properties", () => {
  // Feature: mateklamar-horror-experience, Property 12: For any
  // Sound_Preference value in {enabled, disabled, unset}, writing it through
  // the preference store and then reading it back yields the same value when
  // storage is available; and when the stored value is missing or
  // unrecognized, the store reads back unset.
  // **Validates: Requirements 12.9, 12.10, 20.5**
  it("round-trips the Sound_Preference through storage", () => {
    fc.assert(
      fc.property(
        priorArb,
        modeArb,
        fc.array(opArb, { maxLength: 10 }),
        (prior, mode, ops) => {
          const fake = createFakeStorage(prior, mode);
          const readable = mode === "ok" || mode === "setItemThrows";

          // Store A: one page load. Model its in-memory value step by step.
          const storeA = createPreferenceStore(fake.getStorage);
          let lastWritten: StoredSoundPreference | null = null;
          let modelA: SoundPreference = readable ? interpret(prior) : "unset";

          expect(storeA.getServerSnapshot()).toBe("unset");
          for (const op of ops) {
            if (op.kind === "set") {
              // Cast models a caller that bypasses the type checker; the
              // store must ignore anything but 'enabled' or 'disabled'.
              storeA.set(op.value as StoredSoundPreference);
              if (isStored(op.value)) {
                lastWritten = op.value;
                modelA = op.value;
              }
            } else {
              expect(storeA.getClientSnapshot()).toBe(modelA);
            }
            expect(storeA.getServerSnapshot()).toBe("unset");
          }

          // Within one store the round trip holds in every mode, including
          // broken storage, via the in-memory fallback (Req 12.11).
          expect(storeA.getClientSnapshot()).toBe(modelA);

          // 'unset' is never written: every write is a valid value under the
          // Sound_Preference key (Req 12.9).
          for (const write of fake.writes) {
            expect(write.key).toBe(SOUND_PREFERENCE_KEY);
            expect(isStored(write.value)).toBe(true);
          }

          // Store B: a reload over the same storage.
          const storeB = createPreferenceStore(fake.getStorage);
          expect(storeB.getServerSnapshot()).toBe("unset");
          const readB = storeB.getClientSnapshot();

          if (mode === "ok") {
            // Storage available: B reads exactly what A last wrote. With no
            // valid write ('unset' round trip), nothing was written, so B
            // reads the prior value, and a missing or unrecognized prior
            // reads 'unset' (Req 12.9, 12.10, 20.5).
            const expected = lastWritten ?? interpret(prior);
            expect(fake.data.get(SOUND_PREFERENCE_KEY) ?? null).toBe(
              lastWritten ?? prior,
            );
            expect(readB).toBe(expected);
          } else {
            // Storage broken: the spec promises only the in-memory value for
            // the current page load (Req 12.11), so across stores we assert
            // only that the read succeeds with a valid Sound_Preference.
            expect(["enabled", "disabled", "unset"]).toContain(readB);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
