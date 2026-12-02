import type { IconProps } from "./SoundOnIcon";

/**
 * Sound off: the same angular speaker, its arcs replaced by a cross. An
 * original stroke icon drawn in `currentColor`. Decorative: the button
 * carries the accessible name (Req 15.9).
 */
export function SoundOffIcon({ className }: IconProps) {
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
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" />
    </svg>
  );
}
