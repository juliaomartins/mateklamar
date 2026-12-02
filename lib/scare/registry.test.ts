import { describe, expect, it } from "vitest";
import {
  createScareRegistry,
  getScareVariants,
  registerScareVariant,
} from "@/lib/scare/registry";
import type { ScareHandle, ScareVariant } from "@/lib/scare/types";

/** A minimal real variant: it does nothing but satisfies the contract. */
function stubVariant(id: string): ScareVariant {
  const handle: ScareHandle = { stop: () => undefined };
  return {
    id,
    assetsReady: true,
    prepare: () => Promise.resolve(),
    play: () => handle,
    luminanceTrack: () => [{ t: 0, luminance: 0, redFraction: 0 }],
  };
}

describe("createScareRegistry", () => {
  it("starts empty", () => {
    expect(createScareRegistry().list()).toEqual([]);
  });

  it("lists variants in registration order", () => {
    const registry = createScareRegistry();
    const a = stubVariant("a");
    const b = stubVariant("b");
    registry.register(a);
    registry.register(b);
    expect(registry.list()).toEqual([a, b]);
  });

  it("replaces a variant registered again under the same id, in place", () => {
    const registry = createScareRegistry();
    const first = stubVariant("a");
    const b = stubVariant("b");
    const second = stubVariant("a");
    registry.register(first);
    registry.register(b);
    registry.register(second);

    const listed = registry.list();
    expect(listed).toHaveLength(2);
    expect(listed[0]).toBe(second);
    expect(listed[1]).toBe(b);
  });

  it("returns a snapshot that callers cannot use to mutate the registry", () => {
    const registry = createScareRegistry();
    registry.register(stubVariant("a"));
    const snapshot = registry.list() as ScareVariant[];
    expect(() => snapshot.push(stubVariant("b"))).toThrow();
    expect(registry.list()).toHaveLength(1);
  });

  it("keeps separate registries independent", () => {
    const one = createScareRegistry();
    const two = createScareRegistry();
    one.register(stubVariant("a"));
    expect(two.list()).toEqual([]);
  });
});

describe("default registry", () => {
  // Vitest isolates module state per test file, so registering into the
  // default instance here cannot leak into other suites.
  it("starts empty, then exposes variants added by registerScareVariant", () => {
    expect(getScareVariants()).toEqual([]);

    const probe = stubVariant("probe");
    registerScareVariant(probe);

    expect(getScareVariants()).toEqual([probe]);
  });
});
