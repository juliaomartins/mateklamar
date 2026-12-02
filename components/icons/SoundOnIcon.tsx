/**
 * Sound on: an angular speaker with two sound arcs. An original stroke icon
 * drawn in `currentColor`, so the button sets its color (bone, blood on
 * hover). Decorative: the button carries the accessible name (Req 15.9).
 */
export interface IconProps {
  className?: string;
}

export function SoundOnIcon({ className }: IconProps) {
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
      <path d="M15 9.5c.9.7 1.4 1.6 1.4 2.5s-.5 1.8-1.4 2.5" />
      <path d="M17.5 6.5c1.7 1.4 2.6 3.4 2.6 5.5s-.9 4.1-2.6 5.5" />
    </svg>
  );
}
