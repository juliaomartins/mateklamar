/**
 * Pure scare selection (Requirements 7.2, 7.7, 7.9, 7.12).
 *
 * Domain core: no React, DOM, GSAP, or audio code, and only type imports.
 * Randomness is injected, so a given rng sequence always yields the same
 * sequence of variants.
 */
import type { Rng } from "@/lib/scare/types";

/** The asset-free fallback scare, played when no variant is usable. */
export const FALLBACK_VARIANT_ID = "the-dark";

/**
 * Picks the next Scare_Variant id.
 *
 * - `usable` is deduped first (first occurrence keeps its position), so a
 *   repeated id cannot weight the draw.
 * - Empty `usable`: returns {@link FALLBACK_VARIANT_ID} without calling `rng`.
 * - Otherwise `lastId` is excluded whenever at least 2 distinct ids are
 *   usable; it is returned only when it is the sole usable id. A `lastId`
 *   that is not in `usable` excludes nothing.
 * - Exactly one `rng()` value is drawn and mapped to the candidate at
 *   `Math.floor(value * candidates.length)`, which is uniform for values
 *   in [0, 1).
 * - Values outside [0, 1) are clamped to the nearest candidate: anything
 *   below 0 (including -Infinity) picks the first, anything at or above 1
 *   (including Infinity) picks the last. NaN is treated as 0.
 *
 * The fallback is never returned while `usable` is non-empty unless the
 * caller lists the fallback id as usable itself.
 */
export function selectVariant(
  usable: readonly string[],
  lastId: string | null,
  rng: Rng,
): string {
  const unique = [...new Set(usable)];
  if (unique.length === 0) return FALLBACK_VARIANT_ID;

  const candidates =
    unique.length > 1 ? unique.filter((id) => id !== lastId) : unique;

  const value = rng();
  const raw = Math.floor(value * candidates.length);
  const index = Number.isNaN(raw)
    ? 0
    : Math.min(candidates.length - 1, Math.max(0, raw));

  return candidates[index];
}
