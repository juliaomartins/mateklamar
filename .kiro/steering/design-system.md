---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.css", "components/**/*.tsx", "lib/design/**/*.ts"]
---

# Design System

The subject is a haunted house that "has rules." Boldness is spent in two places: the display type and the scares. Everything else (body text, controls, progress) stays quiet, bone on black.

## Tokens are the only source of values

- Every token is authored once in `lib/design/tokens.ts` as an `as const` constant and surfaced to CSS through the `@theme` block in `app/globals.css`. A test asserts the two agree.
- Never write a raw hex, font name, duration, ease, z-index, or gradient in a component. Add or reuse a token instead, so the palette and contrast tests keep covering every value on screen.
- The only gradients allowed are the named `atmosphereGradient` tokens.

## Color

| Token | Hex | Role |
| --- | --- | --- |
| `--color-abyss` | `#06060A` | base background |
| `--color-bg-door` / `-whisper` / `-visitor` / `-warning` / `-final` | `#0B0A0C` / `#080A0B` / `#0A0709` / `#0C0808` / `#0A0608` | per-Challenge tints |
| `--color-scrim` | `#101014` | scrim behind every text block |
| `--color-bone` | `#E5E3DE` | primary text |
| `--color-ash` | `#ABA59B` | secondary text |
| `--color-ash-dim` | `#928C82` | utility and mono labels |
| `--color-blood` | `#E63950` | the single blood-red highlight: markers, key icon, focus ring |
| `--color-crimson-deep` | `#7A1620` | decorative fills and control emphasis |
| `--color-ochre` | `#8C6C36` | tais-inspired motifs only |
| `--color-blood-veil` | `#F2C7CC` | optional glow or focus veil |

Rules, enforced by property tests:

- Backgrounds have HSL lightness ≤ 12%. Text colors are grays with saturation ≤ 15%. Accents are crimson hues, except the single ochre. Exactly one token (`--color-blood`) has saturation above 70%.
- Text is ≥ 4.5:1 against its background and the scrim at every intensity level. Focus and non-text graphics are ≥ 3:1.
- Every text block sits on `--color-scrim` at ≥ 92% alpha, so fog and particles never lower text contrast.
- `--color-crimson-deep` (1.8:1 on abyss) is for large shapes behind the scrim only, never for text on abyss. Bone text on a crimson-deep control fill passes at 8.34:1.
- Never convey state by color alone. Correct and incorrect markers use text plus an icon.

## Typography

All three faces load through `next/font/google` (self-hosted, `display: 'swap'`, `subsets: ['latin']`, CSS-variable mode), with fallback stacks in the tokens so a load failure stays readable.

- **Display, `Imbue`.** Wordmark and section display headings only. SVG displacement distortion is applied to this face and nothing else.
- **Body, `Atkinson Hyperlegible Next`.** Scenario text, questions, answers, and controls, at ≥ 16 px. It was chosen for legibility against a hostile dark theme.
- **Utility, `Atkinson Hyperlegible Mono`.** Progress ("solved X of N") and RULE numerals only, at ≥ 14 px. Do not use mono for general labels.

Scale: caption 0.875rem, body 1rem, lead 1.25rem, h3 1.5rem, h2 2.25rem, wordmark `clamp(3rem, 12vw, 9rem)`. Body line length is capped at 66ch.

Avoid generated-design tells: tracked-out all-caps eyebrows, middle-dot meta strings, `→` suffixes, card-grid layouts, and unmodified browser control styles.

## Layout

- One centered column: `min(92vw, 66ch)` for text sections, `min(92vw, 72rem)` for the entrance and finale. Text is left-aligned; headings may be centered in the entrance and finale only.
- Each section is a `100dvh` flex container that centers its content, so every Challenge reads as its own scene.
- The Control_Bar is fixed at the top inside `env(safe-area-inset-*)`: progress on the left, Mute and Exit on the right.
- Touch targets are ≥ 44×44 px with ≥ 8 px gaps. The root uses `overflow-x: clip`; nothing is wider than the viewport from 320 to 2560 px.
- Icons are custom inline SVG, and graphics are inline SVG or canvas. Do not use raster images.

## Motion

GSAP is the only animation engine. Motion is sparse and orchestrated: one wordmark breath on load, one descent, one entrance per unlocked section, one final reveal, and the ambient loop.

- Use `useGSAP` with a `scope` ref in every component, so unmount cleans up every tween and ScrollTrigger.
- Animate only `transform`, `opacity`, and `filter`, plus canvas and SVG drawing. Other properties cause layout work and drop frames.
- Content is visible by default in CSS. GSAP applies hidden start states (`autoAlpha: 0`) only when it runs, so if GSAP fails, content stays readable.
- Outside the scare overlay, allowed motion is fades, parallax, glitch, zoom within scale 0.9 to 1.15, reveals, and scroll-triggered environment changes. Each one-shot (except the final reveal) lasts 100 to 2000 ms.
- Scrolling stays native (no ScrollSmoother), so keyboard and assistive-tech scrolling behave normally.
- Tokens: `--motion-instant` 120ms, `--motion-quick` 240ms, `--motion-base` 600ms, `--motion-cinematic` 1400ms; `--ease-emerge` (`power3.out`), `--ease-sink` (`power2.inOut`), `--ease-dread` (custom cubic-bezier).

### Reduced motion

Build reduced-motion branches with `gsap.matchMedia()` and `(prefers-reduced-motion: reduce)`, chosen at play time so a mid-session change applies to the next animation.

- Section transitions become opacity-only fades.
- Heading distortion becomes one static displacement with no continuous animation.
- Intensity shows through luminance, palette, and static fog and particle density only.
- Each scare shows the same imagery as a static or opacity-only reveal of 300 to 1000 ms with no position, scale, or rotation change.
- The two programmatic scrolls become instant jumps.

## Atmosphere

Four fixed, `aria-hidden` layers sit behind content: vignette (named gradient), film grain (SVG `feTurbulence` texture at ≤ 15% opacity), fog (blurred blobs moved by transform only), and dust (one `<canvas>` drawn by a single `gsap.ticker` callback, not per-mote tweens). An IntersectionObserver pauses off-screen layers and `visibilitychange` pauses all of them in a hidden tab.

## Intensity and personality

Intensity level `k` (0 to N) swaps pre-built token tiers once per level, never as a continuous animation. As `k` rises, background luminance strictly drops and heading distortion, fog opacity, and dust density strictly rise. Because backgrounds only darken, text contrast never decreases.

Each Challenge personality sets a palette tint, heading distortion, ambient layer, and entrance transition. Every pair of Challenges differs in at least two of the four.

## Flash safety

Every scare must show no more than 3 flashes (opposing luminance changes ≥ 0.1) in any 1-second window, and saturated red must never cover more than 25% of the viewport, at every intensity and in both motion modes. Derive a variant's opacity and filter keyframes from its `luminanceTrack`, so the tested track is the animation that actually plays.
