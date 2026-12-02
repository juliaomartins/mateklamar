/**
 * Design_Tokens: the single source of every color, typeface, type step, spacing
 * step, radius, motion duration, motion ease, z layer, atmosphere gradient, and
 * intensity tier used by MATEKLAMAR (Req 13.1).
 *
 * Pure data. This module imports nothing (layer rule: content and tokens), so it
 * is safe in Server Components, tests, and the domain core. `app/globals.css`
 * mirrors the CSS-facing values in its `@theme` block, and a parity test checks
 * that both agree.
 */

/* -------------------------------------------------------------------------- */
/* Color                                                                      */
/* -------------------------------------------------------------------------- */

/** The 14 palette colors. Keys are camelCase; CSS names are `--color-<kebab>`. */
export const color = {
  abyss: "#06060A",
  bgDoor: "#0B0A0C",
  bgWhisper: "#080A0B",
  bgVisitor: "#0A0709",
  bgWarning: "#0C0808",
  bgFinal: "#0A0608",
  scrim: "#101014",
  bone: "#E5E3DE",
  ash: "#ABA59B",
  ashDim: "#928C82",
  blood: "#E63950",
  crimsonDeep: "#7A1620",
  ochre: "#8C6C36",
  bloodVeil: "#F2C7CC",
} as const;

export type ColorToken = keyof typeof color;

/**
 * Palette category of each color, used by the identity rules of Req 13.2:
 * backgrounds have lightness <= 12%, text colors are grays with saturation
 * <= 15%, accents are crimson/blood-red hues, and the motif is the one ochre.
 */
export const colorCategory = {
  abyss: "background",
  bgDoor: "background",
  bgWhisper: "background",
  bgVisitor: "background",
  bgWarning: "background",
  bgFinal: "background",
  scrim: "background",
  bone: "text",
  ash: "text",
  ashDim: "text",
  blood: "accent",
  crimsonDeep: "accent",
  ochre: "motif",
  bloodVeil: "accent",
} as const satisfies Record<
  ColorToken,
  "background" | "text" | "accent" | "motif"
>;

export type ColorCategory = (typeof colorCategory)[ColorToken];

/* -------------------------------------------------------------------------- */
/* Typography                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The three typefaces. `family` is the `next/font/google` family, `variable` is
 * the CSS variable `next/font` writes, and `fallback` is the stack used when the
 * web font fails to load (Req 13.10). Fallback names contain no characters that
 * need CSS quoting, so the list can be passed to `next/font` as is.
 */
export const font = {
  display: {
    family: "Imbue",
    variable: "--font-imbue",
    fallback: ["Didot", "Bodoni MT", "Georgia", "Times New Roman", "serif"],
  },
  body: {
    family: "Atkinson Hyperlegible Next",
    variable: "--font-atkinson-next",
    fallback: [
      "Atkinson Hyperlegible",
      "system-ui",
      "Segoe UI",
      "Roboto",
      "Helvetica Neue",
      "Arial",
      "sans-serif",
    ],
  },
  utility: {
    family: "Atkinson Hyperlegible Mono",
    variable: "--font-atkinson-mono",
    fallback: [
      "ui-monospace",
      "SFMono-Regular",
      "Menlo",
      "Consolas",
      "Liberation Mono",
      "monospace",
    ],
  },
} as const;

export type FontToken = keyof typeof font;

/** Type scale (1.2 minor third, body 1rem = 16px floor). */
export const typeScale = {
  caption: "0.875rem",
  body: "1rem",
  lead: "1.25rem",
  h3: "1.5rem",
  h2: "2.25rem",
  display: "clamp(3rem, 12vw, 9rem)",
} as const;

export type TypeScaleToken = keyof typeof typeScale;

/* -------------------------------------------------------------------------- */
/* Space, radius, layout                                                      */
/* -------------------------------------------------------------------------- */

/** Spacing steps on a 4px grid. `2` (8px) is the minimum gap between touch targets. */
export const space = {
  "0": "0",
  "1": "0.25rem",
  "2": "0.5rem",
  "3": "0.75rem",
  "4": "1rem",
  "6": "1.5rem",
  "8": "2rem",
  "12": "3rem",
  "16": "4rem",
  "24": "6rem",
} as const;

export type SpaceToken = keyof typeof space;

/** Corner radii. The identity is sharp-edged, so radii stay small. */
export const radius = {
  none: "0",
  sm: "2px",
  md: "4px",
  full: "9999px",
} as const;

export type RadiusToken = keyof typeof radius;

/** Layout measures from design.md "Layout" and "Typography". */
export const layout = {
  /** Body line-length cap; stays <= 75 characters per line (Req 13.7). */
  measure: "66ch",
  columnText: "min(92vw, 66ch)",
  columnHero: "min(92vw, 72rem)",
  sectionHeight: "100dvh",
  /** Minimum touch target edge, 44px (Req 16.2). */
  touchTarget: "2.75rem",
  /** Minimum gap between touch targets, 8px (Req 16.2). */
  touchGap: "0.5rem",
} as const;

/** Focus indicator: 2px solid blood ring with a 2px offset (Req 15.3). */
export const focusRing = {
  width: "2px",
  offset: "2px",
  color: "blood",
} as const satisfies { width: string; offset: string; color: ColorToken };

/* -------------------------------------------------------------------------- */
/* Motion                                                                     */
/* -------------------------------------------------------------------------- */

/** Motion durations in milliseconds. CSS names are `--motion-<name>`. */
export const motionDuration = {
  instant: 120,
  quick: 240,
  base: 600,
  cinematic: 1400,
  /**
   * One leg of the ambient fog drift loop. The loop repeats for as long as
   * the atmosphere is on screen, so it is not a one-shot and the 100–2000 ms
   * one-shot window of Req 13.6 does not apply to it.
   */
  drift: 18000,
} as const;

export type MotionDurationToken = keyof typeof motionDuration;

/**
 * Motion eases. `gsap` is the ease string passed to GSAP; `css` is the matching
 * CSS timing function (`--ease-<name>`); `bezier` is the control-point tuple.
 * `dread` has no built-in GSAP equivalent, so its `gsap` value is the name to
 * register with CustomEase from `bezier` before use.
 */
export const motionEase = {
  emerge: {
    gsap: "power3.out",
    css: "cubic-bezier(0.215, 0.61, 0.355, 1)",
    bezier: [0.215, 0.61, 0.355, 1],
  },
  sink: {
    gsap: "power2.inOut",
    css: "cubic-bezier(0.455, 0.03, 0.515, 0.955)",
    bezier: [0.455, 0.03, 0.515, 0.955],
  },
  dread: {
    gsap: "dread",
    css: "cubic-bezier(0.7, 0, 0.2, 1)",
    bezier: [0.7, 0, 0.2, 1],
  },
} as const;

export type MotionEaseToken = keyof typeof motionEase;

/** Bounds on motion outside the Scare_Overlay (Req 13.6). */
export const motionLimit = {
  zoomMin: 0.9,
  zoomMax: 1.15,
  oneShotMinMs: 100,
  oneShotMaxMs: 2000,
} as const;

/* -------------------------------------------------------------------------- */
/* Z layers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Stacking order, low to high. The four atmosphere layers sit behind content at
 * distinct values; the Control_Bar stays above the Scare_Overlay (Req 8.5, 16.4).
 * CSS names are `--z-<kebab>`.
 */
export const zLayer = {
  /** Atmosphere background tint, under every other layer. */
  backdrop: 0,
  fog: 1,
  dust: 2,
  vignette: 3,
  grain: 4,
  content: 10,
  sealedPassage: 20,
  scareOverlay: 100,
  controlBar: 110,
} as const;

export type ZLayerToken = keyof typeof zLayer;

/* -------------------------------------------------------------------------- */
/* Atmosphere                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The only gradients allowed in the Experience (Req 13.8). Color stops use
 * palette values: abyss rgb(6 6 10), bone rgb(229 227 222), blood-veil
 * rgb(242 199 204), crimson-deep rgb(122 22 32).
 * CSS names are `--gradient-<kebab>`.
 */
export const atmosphereGradient = {
  /** Radial darkness framing the viewport. */
  vignette:
    "radial-gradient(ellipse 120% 90% at 50% 45%, rgb(6 6 10 / 0) 40%, rgb(6 6 10 / 0.7) 78%, rgb(6 6 10 / 0.96) 100%)",
  /** Soft bone-grey blob used by each fog layer. */
  fogBlob:
    "radial-gradient(closest-side, rgb(229 227 222 / 0.16), rgb(229 227 222 / 0) 100%)",
  /** Faint top-down light, as if from a single high window. */
  directionalLight:
    "linear-gradient(172deg, rgb(242 199 204 / 0.07) 0%, rgb(242 199 204 / 0) 55%)",
  /** Low crimson ember glow behind the final reveal. */
  emberGlow:
    "radial-gradient(ellipse 70% 50% at 50% 100%, rgb(122 22 32 / 0.28), rgb(122 22 32 / 0) 70%)",
} as const;

export type AtmosphereGradientToken = keyof typeof atmosphereGradient;

/** Fixed opacities for atmosphere and text scrims. */
export const atmosphereOpacity = {
  /** Film grain layer opacity; must stay <= 0.15 (Req 13.5). */
  grain: 0.12,
  /** Peak alpha of one dust mote on the dust canvas. */
  mote: 0.55,
  /** Minimum alpha of the scrim behind every text block (design.md contrast notes). */
  scrim: 0.92,
} as const;

/* -------------------------------------------------------------------------- */
/* Intensity tiers                                                            */
/* -------------------------------------------------------------------------- */

/**
 * One tier per Intensity_Level 0..5. Each step up has a strictly darker
 * background, a strictly higher display-heading SVG displacement scale, and
 * strictly higher fog opacity and dust density (design.md "Intensity mapping").
 * Level 0 is the base tint (`abyss`). Tiers are swapped once per level, never
 * tweened.
 *
 * `tintDarken` is the opacity of the tier `background` laid over a Challenge
 * palette tint by the Atmosphere, so a personality tint also gets strictly
 * darker at each higher tier and text contrast never drops (Req 9.6). With no
 * personality the Atmosphere shows `background` itself, which is the abyss
 * line darkened per tier.
 *
 * CSS names are `--intensity-bg-<k>`, `--distortion-<k>`, `--fog-<k>`,
 * `--dust-<k>`, and `--tint-darken-<k>`.
 */
export const intensityTier = [
  {
    level: 0,
    background: "#06060A",
    distortionScale: 2,
    fogOpacity: 0.18,
    dustDensity: 24,
    tintDarken: 0,
  },
  {
    level: 1,
    background: "#050509",
    distortionScale: 4,
    fogOpacity: 0.24,
    dustDensity: 36,
    tintDarken: 0.25,
  },
  {
    level: 2,
    background: "#040408",
    distortionScale: 7,
    fogOpacity: 0.3,
    dustDensity: 52,
    tintDarken: 0.4,
  },
  {
    level: 3,
    background: "#030306",
    distortionScale: 11,
    fogOpacity: 0.36,
    dustDensity: 72,
    tintDarken: 0.55,
  },
  {
    level: 4,
    background: "#020205",
    distortionScale: 16,
    fogOpacity: 0.42,
    dustDensity: 96,
    tintDarken: 0.7,
  },
  {
    level: 5,
    background: "#010103",
    distortionScale: 22,
    fogOpacity: 0.48,
    dustDensity: 124,
    tintDarken: 0.85,
  },
] as const;

export type IntensityTier = (typeof intensityTier)[number];

/** Highest Intensity_Level with an authored tier. */
export const MAX_INTENSITY_LEVEL = intensityTier.length - 1;

/* -------------------------------------------------------------------------- */
/* Display-heading distortion                                                 */
/* -------------------------------------------------------------------------- */

/** One display-heading SVG displacement profile. */
export interface DistortionProfile {
  /**
   * Factor on the tier's `distortionScale`. The final `scale` is set once per
   * level and never tweened (Req 9.7). Factors are binary fractions, so every
   * tier times factor is an exact number.
   */
  readonly multiplier: number;
  /**
   * `feTurbulence` baseFrequency as "x y". A low x with a high y gives
   * horizontal bands (shear); a high x with a low y gives vertical streaks
   * (stretch).
   */
  readonly baseFrequency: string;
  readonly octaves: number;
  /**
   * Full-motion drift of `baseFrequency`: the far end of a yoyo loop, and a
   * `pace` multiplier on `motionDuration.drift`. `null` means the profile
   * stays static in every motion mode. Reduced motion never drifts (Req 9.9).
   */
  readonly drift: {
    readonly baseFrequency: string;
    readonly pace: number;
  } | null;
}

/**
 * One profile per Challenge `DistortionToken`, plus `neutral` for headings
 * outside a Challenge (the entrance wordmark, the finale). Multipliers rise
 * with Challenge order, so "max" >= "heavy" >= the rest (design.md
 * "Per-Challenge personalities"). The highest product (tier 5 x 1) is a
 * displacement of +-11px, which keeps the display face readable.
 *
 * SVG-only values: no CSS mirror is needed.
 */
export const distortionProfile = {
  neutral: {
    multiplier: 0.75,
    baseFrequency: "0.012 0.018",
    octaves: 2,
    drift: null,
  },
  "low-slow-warp": {
    multiplier: 0.5,
    baseFrequency: "0.006 0.01",
    octaves: 1,
    drift: { baseFrequency: "0.01 0.014", pace: 1.5 },
  },
  "horizontal-shear-jitter": {
    multiplier: 0.625,
    baseFrequency: "0.002 0.08",
    octaves: 2,
    drift: { baseFrequency: "0.003 0.14", pace: 0.25 },
  },
  "vertical-stretch": {
    multiplier: 0.75,
    baseFrequency: "0.06 0.002",
    octaves: 2,
    drift: { baseFrequency: "0.09 0.003", pace: 0.8 },
  },
  "heavy-displacement": {
    multiplier: 0.875,
    baseFrequency: "0.02 0.03",
    octaves: 3,
    drift: { baseFrequency: "0.03 0.045", pace: 0.6 },
  },
  "max-displacement": {
    multiplier: 1,
    baseFrequency: "0.025 0.04",
    octaves: 3,
    drift: { baseFrequency: "0.04 0.06", pace: 0.4 },
  },
} as const satisfies Record<string, DistortionProfile>;

export type DistortionProfileToken = keyof typeof distortionProfile;

/**
 * The filter region in `objectBoundingBox` units: the heading box plus a small
 * margin for the displaced edges, so the filter never paints far outside the
 * heading (frame budget, design.md "Risks").
 */
export const distortionRegion = {
  x: "-4%",
  y: "-15%",
  width: "108%",
  height: "130%",
} as const;
