---
inclusion: always
---

# Coding Standards

These rules keep the quality gates green and the architecture in `tech.md` intact.

## TypeScript

- `strict` is on. Do not write `any`, `@ts-ignore`, `@ts-expect-error`, or `@ts-nocheck` in app source. Model the type, or narrow with a type guard. The type checker is a quality gate, and a suppression hides the bug it would have found.
- Prefer discriminated unions for states and events (`Phase`, `GameEvent`) and `as const` objects for fixed data (tokens, catalog, copy), so a missing case is a compile error.
- Import with the `@/` alias (`@/lib/game`), not long relative paths.
- Export plain functions and small interfaces. Inject dependencies (`Rng`, the `AudioContext` factory, storage) as parameters so code is testable without a browser.

## Module boundaries

- Follow the layer table in `tech.md`. A module never imports from a layer above it.
- `lib/game` stays pure: no React, DOM, GSAP, audio, catalog, `Math.random`, or `Date.now`. `transition` returns a new state and never mutates its input.
- Only `lib/audio` references `AudioContext` or creates audio nodes.
- Each presentational responsibility has exactly one component in `components/`.
- Components never inline Visitor-visible strings, Challenge content, phase rules, or sound synthesis. Strings come from `lib/content/copy` and `lib/content/challenges`, rules from `lib/game`, sound from the Audio_Manager through the controller.

## React and Next.js

- `app/layout.tsx` and `app/page.tsx` stay Server Components. Add `'use client'` only where a component needs state, effects, or handlers, and keep the client root to `HorrorLanding`.
- Read browser-only APIs (`sessionStorage`, `matchMedia`, `AudioContext`, `document`, `window`, `Math.random`, `Date.now`, `new Date`, `crypto.randomUUID`) only in effects and event handlers. Rendering must be deterministic for `cacheComponents` prerendering and hydration.
- Subscribe to stores through `useSyncExternalStore` selectors that return stable primitives or memoized slices, so a component re-renders only when its slice changes.
- Call the audio unlock synchronously inside the click handler. Browsers allow an `AudioContext` to start only within a user gesture.
- Use native `<button>` for every control. Do not use `<a>`, `next/link`, or route navigation; the URL stays `/`.
- Wrap each section in an error boundary so a render error replaces only that section.

## GSAP

- Animate in components with `useGSAP(() => { ... }, { scope: ref })`. Wrap handler-created tweens in `contextSafe`. This reverts every tween, timeline, and ScrollTrigger on unmount.
- Register plugins once, in `HorrorLanding`.
- Animate only `transform`, `opacity`, and `filter` (plus canvas and SVG drawing). Use motion tokens, never literal durations or eases.
- Build reduced-motion variants with `gsap.matchMedia()`.
- Catch animation setup failures inside the animation code. A GSAP error must leave content visible, not reach a section error boundary.

## Styling

- Use Tailwind 4 utilities backed by the `@theme` tokens in `app/globals.css`. Do not write raw hex values, font names, or z-index numbers in components.
- Keep content visible in CSS by default. Only GSAP applies hidden start states.

## Dependencies

Runtime `dependencies` stay exactly `next`, `react`, `react-dom`, `gsap`, `@gsap/react`. Ask before adding any package. Tooling goes in `devDependencies`. The JS budget leaves about 35 KB gzip for all hand-written client code.

## Quality gates

- `npm run check` runs `tsc --noEmit`, `eslint .`, and `vitest run`. `npm run build` must also pass.
- Fix gate failures in source. Do not add `eslint-disable` comments, type suppressions, `.skip`, or `.only`.
- Prettier formats the code (`npm run format`). `.kiro`, `.claude`, and `.agents` are excluded from TypeScript, ESLint, Prettier, Vitest, and Tailwind scanning; keep them excluded.
- Report only gate results from commands actually run.
