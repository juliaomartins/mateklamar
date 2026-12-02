---
inclusion: fileMatch
fileMatchPattern: ["**/*.test.ts", "**/*.test.tsx", "e2e/**/*.ts"]
---

# Testing Strategy

Unit tests pin down concrete examples and edge cases. Property-based tests prove rules that must hold for every input. Write both: examples catch regressions you can name, properties catch the ones you cannot.

## Tooling (installed versions)

- Vitest 5.1.2 with the jsdom 29 environment, configured in `vitest.config.mts` (`@vitejs/plugin-react`, `vite-tsconfig-paths`, `setupFiles: ['./vitest.setup.ts']`).
- React Testing Library 16 (`@testing-library/react`, `@testing-library/dom`) and `@testing-library/jest-dom` matchers, loaded in `vitest.setup.ts`.
- fast-check 4.11 for property tests.
- Playwright 1.65 (`@playwright/test`), Chromium only, for end-to-end specs in `e2e/`.
- Vitest globals are off. Import `describe`, `it`, `expect`, and `vi` from `vitest`. RTL `cleanup` runs after each test from the setup file.

Commands: `npm run test` (`vitest run`), `npm run test:e2e` (`playwright test`), `npm run check` (typecheck, lint, test).

## Where tests live

- Co-locate unit and property tests with the source as `*.test.ts` or `*.test.tsx`.
- Shared fast-check arbitraries for game states and events live in `lib/game/testing/arbitraries.ts`. Reuse them instead of writing new generators.
- E2E specs live in `e2e/`, which Vitest and ESLint exclude.

## Property tests

- Each numbered property in design.md "Correctness Properties" (Properties 1 to 18) has exactly one property test. Do not invent new properties; ask to add them to the design first.
- Run each with `fc.assert(fc.property(...), { numRuns: 100 })` at minimum.
- Tag each test with a comment `Feature: mateklamar-horror-experience, Property N: <text>` and a `**Validates: Requirements X.Y**` line.
- Write generators that produce valid inputs by construction (for example, reachable states built by applying generated events), not random data filtered after the fact.
- When a property fails, read the shrunk counterexample and decide whether the test, the code, or the spec is wrong. Never change acceptance criteria without the user.

## Unit tests

- Required: sound-permission choice, mute, unmute, no audio before a gesture, retry, replay, Scroll_Gate locking and unlocking, and exit.
- Also required: one `<h1>`, metadata limits, marker text plus icon, Escape as retry, reduced-motion change applying to the next scare, storage failure, hidden and visible audio lifecycle, single sound failure, zero GSAP or listener registrations after unmount, the runtime dependency allow-list, the import-graph check that `lib/game` pulls in no React, DOM, GSAP, or audio code, and the scan for Tetum words in Challenge text.
- Assert through the accessibility tree (`getByRole`, accessible names), the way a Visitor experiences the page.

## Fakes, not mocks of the code under test

- Inject fakes through the seams the design provides: the `AudioContext` factory, the `Rng`, storage, and `matchMedia`. This keeps audio and randomness deterministic without a real browser.
- Mock GSAP only in component tests that check which tweens are registered. Never mock the reducer, the catalog, or the flash-safety analyzer; test the real code.
- Do not use fake data to make a test pass.

## Rules for the suite

- The suite must never be empty, because `vitest run` fails with no test files and the task hook runs `npm run test`. Keep the smoke test; leave `passWithNoTests` unset.
- Zero failures and zero skipped tests. Do not commit `.skip` or `.only`.
- Async Server Components are not unit tested. The page shell is covered by e2e.

## End-to-end and manual checks

- Playwright runs against `next build` then `next start`. It covers a keyboard-only full Run, reduced motion, widths 320, 390, 768, 1024, 1440, and 1920 px with zero horizontal overflow, scroll progression through every unlocked section, zero console errors, and an axe pass.
- Perceptual checks that automation cannot judge (flash review of every scare, audio layering, Lighthouse medians, frame-timing traces) go in `docs/manual-checks.md` with date, browser, and pass or fail.
