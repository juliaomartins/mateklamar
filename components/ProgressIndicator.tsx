import { copy, fillTemplate } from "@/lib/content/copy";

/**
 * The Progress_Indicator (Req 5.12, 13.3, 13.9): "solved X of N" in the
 * utility face, plus a decorative row of tais-inspired lozenges.
 *
 * The text is the accessible channel; the glyph row is `aria-hidden` and
 * repeats the same count visually. Filled lozenges use `--color-ochre`
 * (3.9:1 on the scrim) and empty ones are outlined in `--color-ash-dim`
 * (5.69:1), so both clear the 3:1 non-text floor, and filled versus empty
 * differs by shape (solid versus outline), not color alone.
 *
 * Input clamping. The store keeps `0 <= solved <= total`, but this component
 * does not rely on it, so a bad prop can never draw a negative or overfull
 * row or print an impossible count:
 * - `total` is floored to an integer and becomes 0 when negative or not finite.
 * - `solved` is floored and then clamped into `0..total`; not finite becomes 0.
 * The text and the glyphs always show the same clamped pair.
 */
export interface ProgressIndicatorProps {
  solved: number;
  total: number;
}

/** Lozenge edge box and gap in SVG user units (rendered 1:1 as CSS px). */
const GLYPH = 10;
const GAP = 4;

function wholeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function ProgressIndicator({ solved, total }: ProgressIndicatorProps) {
  const n = wholeCount(total);
  const x = Math.min(wholeCount(solved), n);
  const width = Math.max(0, n * (GLYPH + GAP) - GAP);

  return (
    <div className="flex items-center gap-3 rounded-sm bg-scrim/95 px-3 py-2">
      <p className="font-utility text-caption leading-none text-ash-dim">
        {fillTemplate(copy.progress, { solved: x, total: n })}
      </p>
      <svg
        aria-hidden="true"
        focusable="false"
        width={width}
        height={GLYPH}
        viewBox={`0 0 ${width} ${GLYPH}`}
        className="shrink-0 overflow-visible"
      >
        {Array.from({ length: n }, (_, i) => {
          const filled = i < x;
          const cx = i * (GLYPH + GAP) + GLYPH / 2;
          const half = GLYPH / 2 - 1;
          return (
            <polygon
              key={i}
              data-glyph=""
              data-filled={filled ? "true" : "false"}
              points={`${cx},${GLYPH / 2 - half} ${cx + half},${GLYPH / 2} ${cx},${GLYPH / 2 + half} ${cx - half},${GLYPH / 2}`}
              className={
                filled
                  ? "fill-current stroke-current text-ochre"
                  : "fill-none stroke-current text-ash-dim"
              }
              strokeWidth={1.5}
              strokeLinejoin="miter"
            />
          );
        })}
      </svg>
    </div>
  );
}
