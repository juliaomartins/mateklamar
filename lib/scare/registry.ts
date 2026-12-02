/**
 * Scare variant registry (Requirement 19.6).
 *
 * Each variant module calls `registerScareVariant(variant)` at its top level,
 * so adding a scare is one new module plus one registration call, with no
 * gameplay, catalog, or component changes.
 *
 * Design choices:
 * - **Factory plus default instance.** `createScareRegistry()` builds an
 *   isolated registry, and the module-level default backs the exported
 *   `registerScareVariant` / `getScareVariants`. Tests build their own
 *   registry instead of relying on a test-only reset hook in production code.
 * - **Duplicate ids replace in place.** Registering an id that already exists
 *   swaps in the new variant at the original position. Dev hot reload
 *   re-evaluates a variant module and registers it again; rejecting would
 *   throw on every edit, and appending would leave a stale copy that biases
 *   selection. Task 8.10's check that the registry holds exactly the six
 *   design.md ids catches two different variants sharing an id by mistake.
 */
import type { ScareVariant } from "@/lib/scare/types";

export interface ScareRegistry {
  /** Adds a variant, or replaces the one already registered under its id. */
  register(variant: ScareVariant): void;
  /** A frozen snapshot of the variants in registration order. */
  list(): readonly ScareVariant[];
}

export function createScareRegistry(): ScareRegistry {
  const variants: ScareVariant[] = [];

  return {
    register(variant) {
      const existing = variants.findIndex((v) => v.id === variant.id);
      if (existing === -1) variants.push(variant);
      else variants[existing] = variant;
    },
    list() {
      return Object.freeze([...variants]);
    },
  };
}

const defaultRegistry = createScareRegistry();

export function registerScareVariant(variant: ScareVariant): void {
  defaultRegistry.register(variant);
}

export function getScareVariants(): readonly ScareVariant[] {
  return defaultRegistry.list();
}
