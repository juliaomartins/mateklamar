---
inclusion: always
---

# Technical Architecture

The full design is the source of truth: #[[file:.kiro/specs/mateklamar-horror-experience/design.md]]

## Fixed stack

These versions are installed and must not change without a spec update.

- Next.js 16.4.6, App Router, single route `/`.
- React 19.3.0 and TypeScript 5 in `strict` mode.
- Tailwind CSS 4.3.3, loaded through the `@tailwindcss/turbopack` loader configured in `next.config.ts`.
- `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`.
- GSAP 3.15.1 (core, ScrollTrigger, ScrollToPlugin) with `@gsap/react` 2.1.2 `useGSAP`. GSAP is the only animation engine: do not add Framer Motion, Motion, react-spring, CSS animation libraries, or ScrollSmoother.
- Runtime `dependencies` are exactly `next`, `react`, `react-dom`, `gsap`, `@gsap/react`. Everything else goes in `devDependencies`. The cold-load JS budget is 250 KB gzip and GSAP already brings the page to about 215 KB, so a new runtime dependency almost certainly breaks the budget.

## Layers

Dependencies point downward only. A module never imports from a layer above it.

| Layer | Modules | May import |
| --- | --- | --- |
| Content and tokens | `lib/content/*`, `lib/design/tokens` | nothing |
| Domain core | `lib/game`, `lib/preference`, `lib/scare/select`, `lib/safety` | content and tokens |
| Effects and engines | `lib/audio`, `lib/scare` (registry, variants, watchdog), `lib/motion`, `lib/controller` | domain core, content and tokens |
| Presentation | `components/**` | effects (via props and hooks), content and tokens |
| App shell | `app/layout.tsx`, `app/page.tsx`, `app/error.tsx`, `app/global-error.tsx` | presentation |

`lib/game` imports no React, DOM, GSAP, or audio code. A test asserts this, because the reducer must stay a pure, deterministic function that property tests can drive.

## Rendering under `cacheComponents`

- `app/page.tsx` is a Server Component that renders the static entrance shell (fast LCP) and mounts one Client Component root, `HorrorLanding`.
- Never call `Math.random()`, `Date.now()`, `new Date()`, `crypto.randomUUID()`, `matchMedia`, `AudioContext`, or `sessionStorage` in a component body or in module top-level code that runs during render. Call them only in effects and event handlers. Next.js throws a prerender error otherwise, and the server and client renders would disagree.
- Importing GSAP and calling `gsap.registerPlugin(...)` at module scope is safe. A probe build confirmed it.
- Stores expose `useSyncExternalStore` with a server snapshot (initial `entrance` state, preference `unset`), so hydration always matches the server shell.

## State and side effects

- Gameplay is `transition(state, event) => state` in `lib/game`, wrapped by a small external store. Components read slices through selector hooks and re-render only when their slice changes.
- Answer correctness is resolved against the catalog, and the scare variant is chosen by an injected RNG, before dispatch. The reducer stays catalog-free and deterministic.
- `ExperienceController` observes store transitions and runs every side effect: audio cues, scare orchestration, focus moves, scrolls, and live-region messages. The reducer never calls an effect, and effects change state only by dispatching events.

## Scroll_Gate

Locked sections are never added to the DOM. `ScrollExperience` renders only the entrance, the descent, Challenges `0..solved`, and the final revelation once complete, capped by a decorative sealed passage. Do not hide locked content with CSS or `inert`; unrendered content is absent from the DOM, the accessibility tree, and the Tab order with nothing to get wrong. After each unlock, call `ScrollTrigger.refresh()` on the next frame.

The only automatic scrolls are START→descent and replay→first Challenge, using `gsap.to(window, { scrollTo, autoKill: true })`. Under reduced motion they become instant jumps.

## Audio

`HorrorAudioManager` in `lib/audio` is the single Audio_Manager. It is the only module that creates an `AudioContext`, audio nodes, or sound, and it takes an injectable `AudioContext` factory so tests use a fake. All sound is procedural Web Audio, with no audio files. The context is created or resumed only inside a user-gesture handler. Every other module requests sound through the controller.

## Scares

Scare variants self-register in `lib/scare/registry.ts`. Adding a variant means one new module plus one registration call, with no gameplay or component changes. Each variant declares a luminance track that both drives its animation and is checked by the flash-safety test, so the proof covers the real animation.
