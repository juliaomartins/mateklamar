/**
 * Loads every Scare_Variant module so each one self-registers with the
 * scare registry (design.md "Registry and selection", Requirement 19.6).
 *
 * Import this module once, for its side effect, before the scare engine
 * reads the registry. Adding a variant is one new module plus one line here.
 * The order below is the registration order `usableIds()` reports.
 *
 * Every module only builds art and timelines inside `prepare()` and
 * `play()`, so importing them reads no clock, random source, or browser API
 * and is safe under `cacheComponents` prerendering.
 */
import "@/lib/scare/variants/revenant-face";
import "@/lib/scare/variants/glitch-silhouette";
import "@/lib/scare/variants/rush-zoom";
import "@/lib/scare/variants/blackout-reveal";
import "@/lib/scare/variants/entity-whisper";
import "@/lib/scare/variants/the-dark";
