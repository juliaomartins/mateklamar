import type { IconProps } from "./SoundOnIcon";

/**
 * Exit: an open doorway with a short arrow stepping out of it, the house's
 * own way out. An original stroke icon drawn in `currentColor`. Decorative:
 * the button carries the accessible name (Req 15.9).
 */
export function ExitIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
    >
      <path d="M13 4H5v16h8" />
      <path d="M10 12h10M16.5 8.5L20 12l-3.5 3.5" />
    </svg>
  );
}
