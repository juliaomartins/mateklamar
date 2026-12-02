# Design Document

## Overview

MATEKLAMAR is a single-route (`/`) cinematic horror experience. A Visitor enters a haunted landing, chooses whether to enable procedurally synthesized sound, starts the nightmare, descends, and solves a fixed sequence of original fictional multiple-choice Challenges. A correct answer unlocks the next section; a wrong answer triggers one of several cinematic jump scares and then returns the Visitor to the same Challenge. Solving every Challenge unlocks a final revelation and an optional replay. An Exit control ends the horror from any active phase.

This design turns the 21 requirements into a concrete architecture for Next.js 16.4.6 (App Router, `cacheComponents` + `partialPrefetching` on), React 19.3, TypeScript 5 strict, Tailwind CSS 4.3.3 through the `@tailwindcss/turbopack` loader, and GSAP 3.15.1 (core, ScrollTrigger, ScrollToPlugin) with `@gsap/react` `useGSAP` as the only animation engine.

### Design goals, in priority order

1. **Distinctive, premium horror identity** that reads as a psychological-horror film, not a quiz template (Req 1, 13).
2. **Memorable, reliable interaction**: deterministic gameplay, scares that never misfire, and graceful recovery (Req 5, 7, 18).
3. **Technically varied scares** built only from original inline SVG and canvas art, flash-safe at every intensity (Req 7, 8).
4. **Smooth scrolling and cinematic transitions** that stay at 60 fps and respect reduced motion (Req 3, 9, 17).
5. **Accessibility and responsiveness** to AA, keyboard-only and screen-reader complete, 320–2560 px (Req 15, 16).
6. **Proven correctness**: pure gameplay core, property-based tests, and verified quality gates (Req 19, 20).

### Key architectural decisions

- **One server shell, one client root.** `app/page.tsx` stays a Server Component that renders the static entrance shell for a fast LCP and mounts a single Client Component, `HorrorLanding`. Every browser-only API (`sessionStorage`, `matchMedia`, `AudioContext`, `Math.random`, `Date.now`) runs exclusively in effects and event handlers, never during render. This keeps hydration deterministic and satisfies the `cacheComponents` prerender rules (see "Verified platform facts").
- **Pure gameplay core.** A `transition(state, event)` reducer in `lib/game` imports no React, DOM, GSAP, or audio code (Req 19.4). A tiny external store wraps it; components subscribe through `useSyncExternalStore` selectors. All randomness (scare selection) happens outside the reducer and is injected, so the reducer is a deterministic pure function (Req 5.10, 7.7, 19.5).
- **Side effects live in one controller.** An `ExperienceController` observes store transitions and runs audio cues, scare orchestration, focus moves, scroll animations, and live-region announcements. Gesture-bound audio unlocks are invoked synchronously inside click handlers (Req 2.6, 12.2).
- **The Scroll_Gate does not render locked sections at all.** Content beyond the current unsolved Challenge is never added to the DOM; a decorative "sealed passage" caps the page. `ScrollTrigger.refresh()` runs after every unlock (Req 1.2, 5.8, 15.11).

### Verified platform facts (established during design)

- **GSAP under `cacheComponents` is safe.** A throwaway probe app with `cacheComponents: true` and a client component that imports `gsap`, `ScrollTrigger`, and `ScrollToPlugin` at module top and calls `gsap.registerPlugin(...)` at module scope built cleanly (static prerender, exit 0). Next.js only throws the client sync-IO prerender error (`createSyncIOClientError`) when `Math.random()`, `Date.now()`, `new Date()`, or `crypto.randomUUID()` are evaluated **while React renders a client component for the static shell**. GSAP's internal `Date.now()` runs inside its ticker/`matchMedia` callbacks (driven by `requestAnimationFrame`), which do not execute during prerender, so import and plugin registration are fine. Rule for implementation: never call those four APIs, `matchMedia`, `AudioContext`, or read `sessionStorage` in a module top-level that React evaluates during render or in a component body — only in effects and handlers.
- **JS budget is tight but feasible.** The same probe measured the cold-load page JS at **215 KB gzip** with GSAP (core + ScrollTrigger + ScrollToPlugin) versus **171 KB gzip** without. GSAP adds ~44 KB gzip. Against the 250 KB budget (Req 17.10) that leaves ~35 KB gzip for all hand-written client code — generous for plain TypeScript but a real constraint, tracked in Risks.
- **Fonts exist in the bundled `next/font` data.** `Imbue`, `Atkinson Hyperlegible Next`, and `Atkinson Hyperlegible Mono` are all present in `@next/font` `font-data.json` as variable fonts with `latin` subsets (see Design System → Typography).

## Architecture

### Layer model

The Experience is organized into five layers. Dependencies point downward only; nothing below imports from a layer above it.

| Layer | Modules | Responsibility | May import |
| --- | --- | --- | --- |
| **Content & tokens** | `lib/content/challenges`, `lib/content/copy`, `lib/design/tokens` | Pure data: Challenge_Catalog, Brand_Copy_Module, Design_Tokens. No logic. | nothing (TS + JSON only) |
| **Domain core** | `lib/game` (reducer, store), `lib/preference` (Sound_Preference store), `lib/scare/select`, `lib/safety/luminance` | Pure gameplay, preference persistence, scare selection, flash-safety math. | content & tokens |
| **Effects & engines** | `lib/audio` (HorrorAudioManager), `lib/scare` (registry, variants, watchdog), `lib/motion` (GSAP helpers), `ExperienceController` | Browser side effects behind narrow interfaces; injectable factories for testing. | domain core, content & tokens |
| **Presentation** | `components/**` (all React components) | Render DOM, read store via selectors, run `useGSAP` animations, forward gestures. | effects & engines (via props/hooks), content & tokens |
| **App shell** | `app/layout.tsx`, `app/page.tsx`, `app/error.tsx`, `app/global-error.tsx` | Server shell, metadata/viewport, fonts, route-level error boundaries. | presentation |

### Data-flow

```mermaid
flowchart TD
  subgraph server["Server (prerender)"]
    PAGE["app/page.tsx (Server Component)\nstatic entrance shell + metadata"]
  end
  subgraph client["Client root: HorrorLanding"]
    GESTURE["Event handlers\n(click / key / scroll / visibility)"]
    GSTORE["gameStore\n(wraps pure transition reducer)"]
    PSTORE["preferenceStore\n(Sound_Preference)"]
    CTRL["ExperienceController\n(observes transitions)"]
    SELECT["scare/select (injected RNG)"]
    VIEW["Components\n(useSyncExternalStore selectors)"]
  end
  subgraph effects["Effect engines"]
    AUDIO["HorrorAudioManager\n(Web Audio graph)"]
    SCARE["Scare_Engine\n(registry + overlay)"]
    MOTION["GSAP\n(useGSAP, ScrollTrigger, ScrollToPlugin)"]
    DOM["DOM focus / inert / scroll"]
  end

  PAGE --> VIEW
  GESTURE -->|classify answer via catalog| SELECT
  SELECT -->|variantId| GSTORE
  GESTURE -->|dispatch event| GSTORE
  GESTURE -->|set preference| PSTORE
  GESTURE -->|gesture-bound unlock| AUDIO
  GSTORE -->|notify| CTRL
  PSTORE -->|notify| CTRL
  GSTORE -->|snapshot| VIEW
  PSTORE -->|snapshot| VIEW
  CTRL --> AUDIO
  CTRL --> SCARE
  CTRL --> MOTION
  CTRL --> DOM
  SCARE --> MOTION
  SCARE -->|request cue| AUDIO
  VIEW -->|scope refs| MOTION
```

Reads flow through `useSyncExternalStore` selectors so a component re-renders only when its slice changes. Writes flow one way: a gesture resolves the answer against the catalog, optionally asks `scare/select` for a variant, dispatches a plain event to the store, and the controller turns the resulting transition into side effects. The reducer never calls an effect engine, and no effect engine mutates the store except by dispatching events.

### Rendering and hydration strategy

- `app/layout.tsx` (Server Component) owns `metadata`, `viewport`, the three `next/font` declarations, and `<html>`/`<body>`. `app/page.tsx` (Server Component) renders a static, readable entrance shell (wordmark, tagline, supporting line, content warning, fiction notice) and mounts `HorrorLanding` (Client Component) which hydrates and takes over interactivity. The server-rendered shell gives a fast LCP (Req 17.1) and guarantees the tagline and supporting line are in the initial HTML within the first viewport (Req 1.3, 1.4).
- **Preference restore without hydration mismatch.** `preferenceStore` exposes a `useSyncExternalStore` with a **server snapshot of `unset`** and a client snapshot that reads `sessionStorage` only after mount. The server always renders the `unset` entrance (two sound choices, no start control); after hydration the client reconciles to the stored preference and reveals "START YOUR NIGHTMARE" if a valid value was stored (Req 12.10). This avoids reading storage during render.
- No route navigation ever occurs; the URL stays `/` for the whole Run (Req 1.6). There are no `<a>` links and no `next/link`.

## Components and Interfaces

All components are Client Components under `components/` except the server shell files. Each presentational responsibility in Req 19.2 maps to exactly one component. Components receive data and callbacks by props and read store slices through hooks; none defines Challenge content, copy strings, phase-transition rules, or sound synthesis inline (Req 19.1).

### Component hierarchy

```mermaid
flowchart TD
  L["HorrorLanding (client root)"]
  L --> ATM["Atmosphere"]
  L --> CB["ControlBar"]
  L --> LR["LiveRegion"]
  L --> SE["ScrollExperience"]
  L --> JSE["JumpScareEngine (host)"]
  L --> EX["ExitState"]
  SE --> HE["HauntedEntrance"]
  HE --> SP["SoundPermission"]
  SE --> SI["ScrollIndicator"]
  SE --> CS["ChallengeSection (one per unlocked Challenge)"]
  CS --> MC["MultipleChoice"]
  SE --> FR["FinalReveal"]
  FR --> RE["ReplayExperience"]
  CB --> PI["ProgressIndicator"]
  JSE --> JSO["JumpScareOverlay"]
```

### Responsibilities and interfaces

- **`HorrorLanding`** — the single client root. Creates the controller and stores (via context), registers GSAP plugins once, mounts global layers, and renders the scroll experience, scare host, control bar, live region, and exit state. Owns the `prefers-reduced-motion` and `visibilitychange` listeners and feeds them to the controller.
  `function HorrorLanding(): JSX.Element`
- **`Atmosphere`** — fixed, `aria-hidden` decorative layers behind content (vignette, grain, fog, dust canvas). Props: `{ intensity: number; reducedMotion: boolean; personality: ChallengePersonality | null }`. Pauses via IntersectionObserver and page visibility (Req 17.6, 17.7).
- **`ScrollExperience`** — renders the vertically ordered sections the Scroll_Gate currently permits and nothing below them. Props: `{ unlockedCount: number; phase: Phase }`. Hosts the per-unlock `ScrollTrigger.refresh()` and the descent/replay programmatic scrolls.
- **`HauntedEntrance`** — Section 01. Renders wordmark (the only `<h1>`), entrance copy, Content_Warning, Fiction_Notice, and `SoundPermission`. Props: `{ preference: SoundPreference; onStart: () => void; }`.
- **`SoundPermission`** — the two sound choices while `unset`, then the start control. Props: `{ preference: SoundPreference; onEnable: () => void; onDisable: () => void; onStart: () => void; }`. Calls the gesture-bound audio unlock synchronously (Req 2.6).
- **`ScrollIndicator`** — the "keep scrolling" cue in the descent and between unlocked sections. Props: `{ visible: boolean; reducedMotion: boolean }` (Req 3.3).
- **`ChallengeSection`** — presents one Challenge: title (display face, personality distortion), scenario, question, and `MultipleChoice`. Props: `{ challenge: Challenge; index: number; state: ChallengeViewState; onSelect: (optionId: string) => void; headingRef: Ref<HTMLHeadingElement> }`. Applies personality to palette/heading/entrance only (Req 4.7, 9.5, 9.7).
- **`MultipleChoice`** — the 3–4 Answer_Options as one labelled group of native buttons (one Tab stop each), with correct/incorrect markers shown as text + icon, not color alone (Req 5.1, 15.2). Props: `{ question: string; options: AnswerOption[]; selection: SelectionState; disabled: boolean; onSelect: (id: string) => void }`.
- **`JumpScareEngine`** (host) — subscribes to `phase === 'scaring'`, asks the Scare_Engine to play the pending variant, mounts `JumpScareOverlay`, and owns the 5000 ms watchdog and the per-variant error boundary. Props: `{ active: boolean; variantId: string | null; intensity: number; reducedMotion: boolean; soundEnabled: boolean; onRetry: () => void }`.
- **`JumpScareOverlay`** — the modal full-viewport layer (role `dialog`, `aria-modal`) that renders the variant's SVG/canvas art and the retry control, and traps focus with the Control_Bar (Req 7.10, 15.4, 15.12, 16.8).
- **`ProgressIndicator`** — "solved X of N" plus a tais-inspired glyph row, in the utility face. Props: `{ solved: number; total: number }` (Req 5.12).
- **`ControlBar`** — persistent fixed bar holding `ProgressIndicator`, Mute_Control, and Exit_Control; stays above the overlay and inside safe-area insets (Req 11.1, 16.4). Props: `{ phase: Phase; preference: SoundPreference; onToggleMute: () => void; onExit: () => void }`.
- **`FinalReveal`** — Section 06: survival copy, Fiction_Notice, final reveal sequence, and `ReplayExperience`. Props: `{ onReveal: () => void; reducedMotion: boolean; soundEnabled: boolean }` (Req 10).
- **`ReplayExperience`** — the replay control with an accessible name indicating a new Run. Props: `{ onReplay: () => void }` (Req 10.5, 10.6).
- **`ExitState`** — the calm, silent, flash-free exit screen with the return control, rendered on `/` when `phase === 'exited'` (Req 11.5). Props: `{ onReturn: () => void }`.
- **`LiveRegion`** — a single visually hidden `aria-live="assertive"` (for scares/exit) plus `aria-live="polite"` (for answers/progress) region driven by the controller. Props: `{ politeMessage: string; assertiveMessage: string }` (Req 15.7, 15.8).
- **`HorrorAudioManager`** — not a component; the singleton audio engine, described in Audio Architecture. Referenced here because `JumpScareEngine`, `SoundPermission`, and `ControlBar` call it through the controller only (Req 12.1).

## Data Models

### Gameplay state model

The Game_State_Machine is a pure reducer plus an external store. The reducer is `transition(state, event) => state` and never mutates its input (Req 19.5). `total` (N, the Challenge count) is baked into the initial state from the catalog length at construction, so the reducer stays a function of `(state, event)` alone and imports no catalog code (Req 19.4, 19.7).

```ts
type Phase = 'entrance' | 'descent' | 'challenge' | 'scaring' | 'complete' | 'exited';

interface GameState {
  phase: Phase;
  total: number;            // N, from Challenge_Catalog length; never changes
  challengeIndex: number;   // 0..N, the current Challenge
  solved: number;           // invariant: solved === challengeIndex after every transition
  intensity: number;        // 0..N, invariant: intensity === solved during a Run
  attempts: number[];       // length N; retries per Challenge
  lastVariantId: string | null;     // last Scare_Variant played this Run (for no-repeat)
  pendingVariantId: string | null;  // variant to render while phase === 'scaring'
}
```

`challengeIndex`, `solved`, and `intensity` are always equal during a Run; they are stored separately so the property tests in Req 20.1 actually verify the reducer maintains the equality rather than it being true by construction.

Events are plain data. Correctness and option existence are resolved by the UI against the catalog **before** dispatch, and the scare variant is chosen by the injected RNG **before** dispatch, so the reducer is deterministic and catalog-free (Req 5.10, 7.7):

```ts
type GameEvent =
  | { type: 'START' }                                   // entrance -> descent
  | { type: 'REACH_FIRST_CHALLENGE' }                   // descent -> challenge(0)
  | { type: 'ANSWER_CORRECT'; index: number }           // challenge -> challenge/complete
  | { type: 'ANSWER_INCORRECT'; index: number; variantId: string } // challenge -> scaring
  | { type: 'RETRY' }                                   // scaring -> challenge(same index)
  | { type: 'EXIT' }                                    // descent|challenge|scaring|complete -> exited
  | { type: 'RETURN_TO_ENTRANCE' }                      // exited -> entrance
  | { type: 'REPLAY' };                                 // complete -> challenge(0)
```

**Boundary responsibilities (how Req 5.11 is fully covered).** The reducer validates *phase* and *index*: any `ANSWER_*` whose `index !== state.challengeIndex`, or any event invalid for the current phase, returns the input state unchanged. *Option existence* is validated one step earlier by the pure `resolveAnswer(challenge, optionId): 'correct' | 'incorrect' | 'invalid'` selector in the catalog module; the controller dispatches `ANSWER_CORRECT`/`ANSWER_INCORRECT` only for `'correct'`/`'incorrect'`, so a nonexistent option produces no event and therefore no state change — the observable behavior Req 5.11 requires. This split is deliberate: it keeps the reducer catalog-free (Req 19.4) while still guaranteeing the full rule, and each half is unit/property tested.

### Transition table

Every cell not listed returns the input state unchanged (Req 5.11, 6.8, 7.5). "Reset fields" means `challengeIndex=0, solved=0, intensity=0, attempts=[0…], lastVariantId=null, pendingVariantId=null`.

| From phase | Event | Guard | To phase | State changes |
| --- | --- | --- | --- | --- |
| entrance | START | — | descent | none |
| descent | REACH_FIRST_CHALLENGE | — | challenge | `challengeIndex=0, solved=0, intensity=0` |
| descent | ANSWER_CORRECT / ANSWER_INCORRECT | `index===0` | (see challenge rows) | first apply REACH_FIRST_CHALLENGE, then the answer (Req 5.14) |
| challenge | ANSWER_CORRECT | `index===challengeIndex`, not last | challenge | `solved+1, challengeIndex+1, intensity+1` |
| challenge | ANSWER_CORRECT | `index===challengeIndex`, is last (`solved+1===total`) | complete | `solved=total, challengeIndex=total, intensity=total` |
| challenge | ANSWER_INCORRECT | `index===challengeIndex` | scaring | `pendingVariantId=variantId, lastVariantId=variantId` |
| scaring | RETRY | — | challenge | `attempts[challengeIndex]+1, pendingVariantId=null` (index, solved, intensity unchanged) |
| descent / challenge / scaring / complete | EXIT | — | exited | `pendingVariantId=null` (progress preserved) |
| exited | RETURN_TO_ENTRANCE | — | entrance | reset fields; Sound_Preference preserved (separate store) |
| complete | REPLAY | — | challenge | reset fields (index 0) |

Notes: a second `ANSWER_INCORRECT` while `scaring` fails the phase guard, so no second scare starts (Req 7.5). A duplicate `RETRY`/`EXIT` after the first leaves phase no longer `scaring`, so later ones are no-ops (Req 6.8). `REPLAY` from any non-`complete` phase and `RETURN_TO_ENTRANCE` from any non-`exited` phase are unchanged (Req 20.4). Intensity is never decremented by any event except the resets, so it is non-decreasing within a Run (Req 9.2).

### Gameplay state diagram

```mermaid
stateDiagram-v2
  [*] --> entrance
  entrance --> descent: START
  descent --> challenge: REACH_FIRST_CHALLENGE
  challenge --> challenge: ANSWER_CORRECT (not last)
  challenge --> scaring: ANSWER_INCORRECT
  scaring --> challenge: RETRY
  challenge --> complete: ANSWER_CORRECT (last)
  complete --> challenge: REPLAY
  descent --> exited: EXIT
  challenge --> exited: EXIT
  scaring --> exited: EXIT
  complete --> exited: EXIT
  exited --> entrance: RETURN_TO_ENTRANCE
```

### Store and selectors

```ts
interface GameStore {
  getState(): GameState;
  dispatch(event: GameEvent): void;        // applies transition, notifies on change only
  subscribe(listener: () => void): () => void;
}
function createGameStore(total: number): GameStore;        // lib/game
function useGameSelector<T>(select: (s: GameState) => T): T; // useSyncExternalStore wrapper
```

`dispatch` compares the next state by shallow identity and notifies subscribers only when it differs, so no-op events cause zero re-renders (supports Req 17.4). The server snapshot returned by `useGameSelector` is the initial `entrance` state, matching the server shell.

### Sound_Preference model

Sound_Preference lives in its own store, separate from game state (Req 6.4, 10.7, 11.8 keep it across resets).

```ts
type SoundPreference = 'enabled' | 'disabled' | 'unset';

interface PreferenceStore {
  getClientSnapshot(): SoundPreference;    // reads sessionStorage lazily, memoized
  getServerSnapshot(): 'unset';            // always 'unset' on the server
  set(next: Exclude<SoundPreference, 'unset'>): void; // writes sessionStorage, then notifies
  subscribe(listener: () => void): () => void;
}
```

Persistence is a round-trip: `set('enabled')` writes `"enabled"` to `sessionStorage['mateklamar.sound']` before the next visible state change (Req 12.9); reload reads it back (Req 12.10). A missing, `unset`, or unrecognized value is treated as no stored preference. If `sessionStorage` throws or is unavailable, the store holds the value in a module-level variable for the page load and swallows the error (Req 12.11). The persisted value is only ever `enabled` or `disabled`; `unset` is never written.

### Challenge and personality types

```ts
interface AnswerOption { id: string; label: string; }       // id & label unique within Challenge
interface Challenge {
  id: string;                 // unique across catalog, non-empty
  title: string;              // 1..60 chars
  scenario: string;          // 1..600 chars
  question: string;          // 1..200 chars
  options: AnswerOption[];    // 3..4
  correctOptionId: string;    // exactly one, must match an option id
  personality: ChallengePersonality;
}
interface ChallengePersonality {
  paletteShift: PaletteShiftToken;   // per-Challenge background tint + accent emphasis
  typographyDistortion: DistortionToken; // display-heading SVG displacement profile
  ambientLayer: AmbientLayerId;      // which Audio_Manager ambient bed
  transitionStyle: TransitionToken;  // entrance transition for the section
}
```

The catalog is validated by a pure `validateCatalog(catalog): ValidationIssue[]` run inside a unit test (Req 4.8, 19.9). It checks: 4–5 Challenges; 3–4 options each; exactly one `correctOptionId` resolving to an existing option; unique Challenge ids; unique option ids and labels within a Challenge; all length limits; and personality distinctness — each pair of Challenges must differ in at least two of the four personality parameters (Req 4.5). On failure the test message names the offending Challenge id and the failed rule.

### Scare registry and selection types

```ts
interface ScareContext {
  root: HTMLElement;         // overlay container, already focus-trapped
  intensity: number;         // 0..N
  reducedMotion: boolean;
  soundEnabled: boolean;
  requestCue(variantId: string): void;    // asks HorrorAudioManager for the stinger
  onMainSequenceEnd(): void; // engine shows retry control
}
interface ScareVariant {
  id: string;
  prepare(): Promise<void>;          // idle-time asset build; resolve on ready, reject on failure
  readonly assetsReady: boolean;
  play(ctx: ScareContext): ScareHandle;   // starts main sequence; returns teardown
  luminanceTrack(intensity: number, reducedMotion: boolean): LuminanceKeyframe[]; // flash proof
}
interface ScareHandle { stop(): void; }   // releases timers, timelines, audio nodes
type Rng = () => number;                    // injected; default Math.random in effects only
function selectVariant(usable: string[], lastId: string | null, rng: Rng): string; // lib/scare/select
```

`selectVariant` is pure and injectable (Req 7.7): it draws uniformly from `usable` excluding `lastId` unless `lastId` is the only usable variant, and returns the fallback id when `usable` is empty. It lives in the domain core so it is unit/property tested without a browser.

### Design token types

Design_Tokens are authored once in `lib/design/tokens.ts` as typed constants and surfaced to CSS through a generated `@theme` block in `app/globals.css`. A unit test asserts the TS values and the CSS custom-property values agree (Req 13.1). Token groups: `color`, `font`, `typeScale`, `space`, `radius`, `motionDuration`, `motionEase`, `zLayer`, and named `atmosphereGradient` tokens (the only gradients allowed, Req 13.8). Concrete values are in Design System.

## Scroll_Gate rendering rule

The Scroll_Gate is a rendering rule, not an overlay: **locked sections are never added to the DOM.** `ScrollExperience` computes `renderedSections` from phase and `solved`:

- `entrance`: render only `HauntedEntrance`. A decorative, inert "sealed passage" element caps the page so there is nothing below to scroll, tab, or read (Req 2.11).
- `descent`: render `HauntedEntrance` + `DescentSection` + the **first** `ChallengeSection`, then the sealed passage. Nothing after the first Challenge exists (Req 3.7).
- `challenge` / `scaring`: render the entrance, descent, and `ChallengeSection` `0..solved` inclusive (the solved ones plus the current unsolved one), then the sealed passage. The section after the current Challenge does not exist yet (Req 5.8).
- `complete`: additionally render `FinalReveal` (Req 10.1); the sealed passage is removed.
- `exited`: render only `ExitState` (all other sections unmounted, their GSAP/ScrollTrigger/audio registrations reverted on unmount, Req 11.4, 17.8).

Because locked content is unrendered, it is absent from the DOM, the accessibility tree, and the Tab order with no `inert` needed (Req 15.11, 5.8). When a correct answer increases `solved`, `ScrollExperience` renders the newly unlocked section and the controller calls `ScrollTrigger.refresh()` on the next frame so trigger positions account for the new height (Req 5.4). The newly unlocked section's heading is `tabindex="-1"` and receives script focus without scrolling (Req 15.6). The gate reaching "render next section" within 300 ms is trivially met because it is a synchronous React state update driven by the same event (Req 5.4, 10.1).

Two programmatic scrolls are the only automatic scroll movements (Req 3.5): start→descent and replay→first Challenge. Both use `gsap.to(window, { scrollTo: … , autoKill: true })` and become instant `scrollTo` jumps under reduced motion (Req 3.8, 10.8). `autoKill` lets a Visitor's own scroll cancel the tween, preventing a fight for the scroll position.

## Jump-Scare Architecture

### Overview

The Scare_Engine is a registry of variants plus an orchestrator. All scare art is **original inline SVG or canvas drawing authored in code** — there are no downloaded images or sounds (Req 7 intro, 13.4 art exemption, 17.9). The engine selects a variant, mounts the overlay, plays a GSAP timeline, requests a procedural audio stinger, enforces flash safety and a watchdog, and ends with the retry control.

### Registry and selection

Variants self-register with `registerScareVariant(variant)` into a module-level array in `lib/scare/registry.ts`. Adding a variant is one new module plus one registration call, with zero changes to gameplay, catalog, or components (Req 19.6). The engine computes `usableIds` = variants whose `prepare()` resolved and that have not thrown this Run (Req 7.9, 18.6), then calls the pure `selectVariant(usableIds, state.lastVariantId, rng)` (Req 7.2). The chosen `variantId` is placed on the `ANSWER_INCORRECT` event so the reducer records it; the overlay reads `pendingVariantId`.

### Lifecycle timeline

1. **Preload (after load, idle).** On mount the engine schedules every variant's `prepare()` in `requestIdleCallback` (falling back to a timeout). A variant not ready within 10 s is marked failed and excluded; preloading never blocks gameplay or scare onset (Req 7.8).
2. **Trigger.** Incorrect selection → `ANSWER_INCORRECT` → `phase === 'scaring'`. `JumpScareEngine` mounts `JumpScareOverlay`, moves focus into it, sets the whole page outside the overlay + Control_Bar to `inert` (Req 15.4, 15.12), and begins rendering within 150 ms (Req 7.3; measured under 4× CPU throttle, Req 17.12).
3. **Main sequence.** The variant's `play(ctx)` starts a GSAP timeline. Audio stinger is requested on the timeline's first tick so sound starts within 50 ms of the first frame (Req 12.6). Duration is 1200–3000 ms in full motion (Req 7.4); the reduced-motion reveal is 300–1000 ms (Req 8.3).
4. **Retry.** At sequence end (or watchdog/error), `onMainSequenceEnd()` shows the retry control within 100 ms and moves focus to it (Req 6.1). Activating retry (click/tap/Enter/Space/Escape) dispatches `RETRY`; the overlay closes within 500 ms, all scare audio stops within 500 ms, and focus returns to the first Answer_Option within 100 ms of removal (Req 6.2, 6.7, 15.5).
5. **Teardown.** `ScareHandle.stop()` kills timers, the timeline, and audio nodes within 100 ms (Req 7.11). The error boundary and watchdog also call it.

### Selection and safety invariants

- **No immediate repeat** unless the previous variant is the only usable one (Req 7.2).
- **Visuals independent of sound**: when sound is off/muted, visuals play with identical timing and zero audio requests (Req 7.13).
- **Only wrong answers scare**: load, scroll, correct answers, mute, and exit never trigger a scare (Req 7.6).
- **In-page only**: no `window.alert/confirm/prompt`; the overlay is a `dialog` inside the page (Req 7.10).

### The five variants plus fallback

Each uses only transform/opacity/filter and canvas/SVG drawing (Req 17.5), declares a `luminanceTrack`, and scales one parameter with intensity (Req 9.10). Art colors obey the palette (Req 13.4).

1. **`revenant-face` — full-screen supernatural face.** A layered inline SVG face (bone and ash strokes on abyss) assembles from fragments that drift inward and resolve, with a slow `scale` 0.92→1.08 and a crimson-lit `filter` vignette. Eyes open as two mask reveals. Intensity scales main-sequence duration and the eye-glow gain.
2. **`glitch-silhouette` — glitch revealing a creature silhouette.** A canvas renders horizontal slice offsets and channel-split (RGB-shift drawn as three offset silhouettes) that converge into a single crouched silhouette. Displacement amplitude is bounded; intensity scales distortion amount.
3. **`rush-zoom` — rapid camera-like zoom.** A silhouette rushes from far to near via `scale` within the allowed 0.9–1.15 envelope for ambient motion but, inside the overlay, a larger scale is permitted; motion is transform-only and eased to avoid a strobe. Intensity scales the final gain of the stinger and the zoom distance.
4. **`blackout-reveal` — blackout then disturbing reveal.** The overlay goes to near-black, holds, then cross-fades (opacity only) to a close, static disturbing face/hands composition. This is the reduced-motion-friendly archetype (its reveal is already opacity-only). Intensity scales hold duration.
5. **`entity-whisper` — entity appearance with a short horror sound.** A gaunt standing entity fades up from fog with a tightly synced whisper/stinger; subtle `y` float (transform) only. Intensity scales the whisper layering and duration.
6. **Fallback `the-dark` — asset-free.** Pure CSS/transform: the overlay fills abyss, a single bone-colored sigil draws via SVG `stroke-dashoffset`, a low scrape plays if sound is on, then the retry control. It depends on no preloaded asset, lasts a full main-sequence length for the current mode, and ends with retry, so the machine always returns `scaring → challenge` (Req 7.12).

### Reduced-motion behavior

Under reduced motion, every variant swaps its zoom/shake/glitch/rapid-movement for a static or opacity-only reveal of the *same imagery*, 300–1000 ms, with zero change to position/scale/rotation during the reveal (Req 8.3). This is implemented with `gsap.matchMedia()`: each variant registers a `(prefers-reduced-motion: reduce)` branch that builds the opacity-only timeline. A `prefers-reduced-motion` change mid-session applies to the next scare because the branch is chosen at `play()` time (Req 8.9).

### Flash-safety model

Flash safety is proven, not hoped. Each variant exposes `luminanceTrack(intensity, reducedMotion)`: a list of `{ t: ms, luminance: 0..1, redFraction: 0..1 }` keyframes describing the overlay's area-weighted relative luminance and the fraction of viewport covered by saturated red over time. A pure analyzer in `lib/safety/luminance.ts` computes, for any track:

- the maximum number of **Flashes** (opposing luminance changes ≥ 0.1, per WCAG 2.2) in any sliding 1-second window, and
- the maximum simultaneous saturated-red area fraction.

A unit/property test runs every variant's track at every intensity `0..N` in both motion modes and asserts ≤ 3 flashes per second (Req 7.14, 8.1) and red area ≤ 25% (Req 8.2). Because the same track drives the actual animation (variants derive their opacity/filter keyframes from the track), the proof binds the implementation. The engine additionally clamps: no two opposing luminance keyframes closer than 334 ms (≥3/s ceiling) and no saturated-red fill exceeding 25% area.

### Failure handling

- **Watchdog**: a 5000 ms timer from scare start; if the retry control has not appeared, the engine stops the scare and its sound and shows retry (Req 18.7).
- **Error boundary**: `JumpScareEngine` wraps the variant in a `catchError` boundary; a thrown render error stops and releases the variant, marks it unusable for the Run, and shows retry within 1000 ms (Req 18.6).
- **No usable variant**: fallback `the-dark` plays (Req 7.12).
- **Exit during scare**: `EXIT` stops the variant and removes the overlay within 200 ms (Req 8.7, 11.4).

## Audio Architecture

### Overview

`HorrorAudioManager` is the single module that creates audio contexts, nodes, or sound (Req 12.1). It is a singleton constructed with an injectable `AudioContext` factory so tests can supply a fake (Req 20 audio fakes). All sound is **procedural Web Audio** — no downloaded assets (Constraint 4, Req 12.4).

### Node graph

```mermaid
flowchart LR
  subgraph sources["Procedural sources (per layer)"]
    DR["drone oscillators"]
    WN["filtered-noise wind"]
    WH["formant whispers"]
    SU["suspense layers x intensity"]
    ST["scare stingers"]
    UI["interaction ticks / unlock tone"]
    FN["final swell"]
  end
  DR --> MIX["layer gains"]
  WN --> MIX
  WH --> MIX
  SU --> MIX
  ST --> MIX
  UI --> MIX
  FN --> MIX
  MIX --> MASTER["master gain"]
  MASTER --> COMP["compressor / limiter"]
  COMP --> REVERB["convolver (generated impulse)"]
  REVERB --> DEST["destination"]
  MASTER --> DRYSUM["dry path"]
  DRYSUM --> DEST
```

Each category has its own gain node feeding a master gain → `DynamicsCompressorNode` acting as a limiter → a `ConvolverNode` whose impulse response is generated in code (exponentially decaying filtered noise) for a cathedral-like tail, mixed with a dry path. The limiter guarantees no clipping as layers stack with intensity.

### Layers (categories, Req 12.4)

Ambience (drone bed), wind (filtered noise), distant whispers (formant-filtered noise bursts), suspense layers (one added or raised per Intensity_Level, Req 9.4), scare effects (one stinger per variant), interaction feedback (selection ticks, unlock tone), and the final cinematic swell. Each Challenge personality selects one ambient layer id.

### API

```ts
interface HorrorAudioManager {
  unlock(): Promise<void>;              // create/resume context; call only in a User_Gesture
  startAmbience(): void;                 // Req 12.5 (<=500ms after START)
  setIntensity(level: number): void;     // add/raise a suspense layer (Req 9.4)
  setPersonalityAmbient(id: AmbientLayerId): void;
  playStinger(variantId: string): void;  // Req 12.6 (<=50ms)
  playTick(kind: 'select' | 'unlock'): void;
  playFinalSwell(): void;
  mute(): void;                          // ramp to silence <=100ms, set preference disabled (Req 12.7)
  unmute(phase: Phase, intensity: number, personality: AmbientLayerId | null): void; // Req 12.8
  stopAll(): void;                       // Req 7.11 / 11.4
  stopScareSounds(): void;               // cut stingers when a scare ends, ambience untouched (Req 6.7, 7.11)
  suspend(): void; resume(/*same args as unmute*/): void; // visibility (Req 12.14, 12.16)
  dispose(): void;
}
```

### Gesture and lifecycle rules

- The context is created or resumed only inside user-gesture handlers: ENABLE SOUND, START with a restored `enabled` preference, and unmute (Req 2.6, 12.2). No context or sound before the first gesture (Req 12.2).
- While preference is `disabled` or `unset`, zero sound plays (Req 12.3, 12.12).
- Mute is a fast gain ramp to zero within 100 ms and sets preference `disabled` (Req 12.7); unmute restarts only the looping layers appropriate to the current phase and intensity and never replays one-shots (Req 12.8, 12.16).
- While `document.hidden`, output is suspended within 100 ms; on return to visible, looping layers resume within 500 ms and one-shots triggered while hidden are not replayed (Req 12.14, 12.16).

### Failure handling

If the context cannot be created or fails to reach `running` after a gesture, the manager sets preference `disabled`, the controller makes a single Live_Region announcement that sound is unavailable, no visual error shows, and all visuals (including scares) continue with unchanged timing (Req 2.13, 12.12, 18.4). An individual sound that fails to start is skipped while others keep playing, with no announcement and no preference change (Req 12.17). Every failure path is caught and reported at most once.

## Design System

### Design plan (reviewed against the frontend-design skill)

Subject: a haunted house that "has rules." The hero is the wordmark MATEKLAMAR rendered in an extremely high-contrast condensed display face, breathing in fog, over near-total darkness — the most characteristic thing in this world, not a stat block or a card grid. Boldness is spent in one place: the display type and the scares. Everything else (body, controls, progress) stays quiet, bone-on-black, disciplined. I checked the plan against the skill's list of generated-design tells and avoided them: not a cream/serif/terracotta page; the single accent is a restrained blood-red used sparingly, not an acid-green on near-black novelty; no hairline-rule broadsheet; no SaaS card kit; no tracked-out all-caps eyebrows, no middle-dot meta strings, no `→` suffixes, no mono for every label. The one numbered/sequential device (RULE I–V, progress glyphs) is justified because the content genuinely is an ordered descent. The tais-inspired ochre geometry is the one culturally grounded motif and is the only ornamental color.

### Color tokens with contrast calculations

All values verified with the WCAG 2.2 relative-luminance formula during design. Backgrounds all have HSL lightness ≤ 7% (rule: ≤ 12%, Req 13.2). Text colors are grays with saturation ≤ 15%. Every accent is a crimson/blood-red hue (340–360°) except the one ochre (hue 38°, sat 44%, light 38%). `--blood` is the only color with saturation above 70%.

| Token | Hex | HSL | Role |
| --- | --- | --- | --- |
| `--color-abyss` | `#06060A` | 240°, 25%, 3% | base background |
| `--color-bg-door` | `#0B0A0C` | 270°, 9%, 4% | Challenge 1 tint |
| `--color-bg-whisper` | `#080A0B` | 200°, 16%, 4% | Challenge 2 tint |
| `--color-bg-visitor` | `#0A0709` | 320°, 18%, 3% | Challenge 3 tint |
| `--color-bg-warning` | `#0C0808` | 0°, 20%, 4% | Challenge 4 tint |
| `--color-bg-final` | `#0A0608` | 330°, 25%, 3% | Challenge 5 / finale tint |
| `--color-scrim` | `#101014` | 240°, 11%, 7% | content scrim behind text |
| `--color-bone` | `#E5E3DE` | 43°, 12%, 88% | primary text |
| `--color-ash` | `#ABA59B` | 38°, 9%, 64% | secondary text |
| `--color-ash-dim` | `#928C82` | 38°, 7%, 54% | utility/mono labels |
| `--color-blood` | `#E63950` | 352°, 78%, 56% | the single blood-red highlight; functional red (markers, key icon, focus) |
| `--color-crimson-deep` | `#7A1620` | 354°, 69%, 28% | decorative crimson fills / control emphasis |
| `--color-ochre` | `#8C6C36` | 38°, 44%, 38% | tais-inspired motifs only |
| `--color-blood-veil` | `#F2C7CC` | 353°, 62%, 86% | optional glow/focus veil |

Contrast ratios (foreground on background), worst case across all six backgrounds plus the scrim:

| Pair | Ratio | Needs | Result |
| --- | --- | --- | --- |
| bone on abyss | 15.77:1 | 4.5 (text) | pass |
| bone on scrim | 14.80:1 | 4.5 | pass |
| ash on abyss | 8.27:1 | 4.5 | pass |
| ash-dim on scrim | 5.69:1 | 4.5 | pass |
| blood on scrim | 4.58:1 | 4.5 (text) / 3 (icon) | pass |
| blood on abyss | 4.88:1 | 4.5 / 3 | pass |
| ochre on scrim | 3.90:1 | 3 (non-text motif) | pass |
| bone on crimson-deep | 8.34:1 | 4.5 | pass (crimson-deep valid as a control fill) |
| blood-veil on abyss | 13.31:1 | 3 (focus) | pass |

Because progressive darkening only lowers background luminance, every text/background contrast is **non-decreasing** as intensity rises, so the ≥4.5:1 guarantee holds at every Intensity_Level (Req 9.6). Fog and particles never sit directly behind text: each text block renders on `--color-scrim` at ≥ 92% alpha, and the scrim row above shows all text pairs still pass, so contrast holds even with atmosphere behind the block (Req 9.6, 13.9). `--color-blood` is used as the focus ring (2 px solid + 2 px offset), giving ≥ 4.58:1 against adjacent colors in every personality (Req 15.3). Decorative `--color-crimson-deep` (1.8:1) is used only for large shapes behind the scrim where no contrast is required.

### Typography

Three typefaces, all confirmed present in the bundled `next/font/google` data, all loaded with `next/font` self-hosting (`display: 'swap'`, `subsets: ['latin']`, CSS-variable mode) so there are no external requests and layout shift is bounded (Req 13.3, 13.10, 17.9):

- **Display — `Imbue` (variable, opsz 10–100, wght 100–900).** A tall, extremely high-contrast, condensed display face used only for the wordmark and section display headings. It carries the whole personality of the page and is the one place boldness is spent; it is nothing like the default families and reads as a horror-poster title. The SVG displacement distortion (Challenge typography distortion and intensity) is applied only to this face (Req 9.7, 13.5).
- **Body — `Atkinson Hyperlegible Next` (variable wght 200–800).** Chosen deliberately for its accessibility story: letterforms designed for maximum character distinction and legibility, which is the right counterweight to a hostile, dark theme and keeps scenario text comfortable at length. Used for scenario text, questions, Answer_Options, and controls at ≥ 16 px (Req 4.7, 13.3, 16.5).
- **Utility — `Atkinson Hyperlegible Mono` (variable wght 200–800).** The single additional face, for small labels such as the Progress_Indicator ("solved X of N") and RULE numerals, at ≥ 14 px. A mono here is an intentional, sparing choice for the "house rules" numerals, not a default applied everywhere (the skill's warning), and it is the only place mono appears.

Each font declares `fallback` stacks in the tokens so a load failure degrades to a readable system face while preserving the line-length limit (Req 13.10). Type scale (1.2 "minor third" base, body 1rem = 16px floor): captions 0.875rem, body 1rem, lead 1.25rem, h3 1.5rem, h2 2.25rem, display clamps `clamp(3rem, 12vw, 9rem)` for the wordmark. Body line length is capped at 66ch (`max-width: 66ch`) which stays ≤ 75 characters at every width (Req 13.7).

### Layout

A single centered column, content left-aligned within it (headings may be centered in the entrance and finale only). The column is `min(92vw, 66ch)` for text sections and `min(92vw, 72rem)` for the entrance/finale hero. Sections are full-dynamic-viewport-height (`100dvh`) flex containers that vertically center their content, so each Challenge reads as its own "scene." The Control_Bar is `position: fixed` at the top, inside `env(safe-area-inset-*)`, spanning the viewport width, with the Mute and Exit controls right-aligned and the Progress_Indicator left-aligned (Req 16.4, 16.9). Touch targets are ≥ 44×44 px with ≥ 8 px gaps (Req 16.2). No element uses unmodified browser/component default control styles (Req 13.8).

### Motion language

GSAP only. Motion is sparse and orchestrated: one page-load breath on the wordmark, one descent sequence, one entrance per unlocked section, one final reveal, plus the continuous ambient atmosphere loop. Every component animation uses `useGSAP` with a `scope` ref so cleanup is automatic on unmount (Req 17.8); reduced-motion branches use `gsap.matchMedia()`. Scrolling stays native (no ScrollSmoother) so keyboard, focus, and assistive-tech scrolling behave normally. Scroll-linked environment changes use `ScrollTrigger`; the two allowed programmatic scrolls use `ScrollToPlugin` with `autoKill: true`. CSS keeps all content visible by default — GSAP applies hidden start states (`autoAlpha: 0`) only once it runs, so if GSAP fails to initialize the content is still fully readable at full opacity with no transform offset (Req 18.5). Allowed motion outside the overlay: fades, parallax, glitch, zoom (scale 0.9–1.15), reveals, and scroll-triggered environment changes; each one-shot (except the final reveal) lasts 100–2000 ms (Req 13.6). Only `transform`, `opacity`, and `filter` animate, plus canvas/SVG drawing (Req 17.5).

Motion tokens: durations `--motion-instant 120ms`, `--motion-quick 240ms`, `--motion-base 600ms`, `--motion-cinematic 1400ms`; eases `--ease-emerge` (`power3.out`), `--ease-sink` (`power2.inOut`), `--ease-dread` (custom `cubic-bezier` for slow dread). No motion literals appear outside the tokens (Req 13.4).

### Atmosphere layers

Four fixed layers sit behind content at distinct z-tokens, all `aria-hidden` with no focusable children (Req 15.10):

1. **Vignette** — a radial darkness token (named atmosphere gradient) framing the viewport.
2. **Film grain** — an SVG `feTurbulence` noise baked to a data-URI texture, tiled, at ≤ 15% opacity (Req 13.5).
3. **Fog** — two or three large, soft blurred blobs animated by `transform` (x/y drift, slow scale) only.
4. **Dust particles** — a single `<canvas>` driven by one `gsap.ticker` callback, drawing small drifting motes.

Pausing: an IntersectionObserver pauses any layer with zero pixels in the viewport, and `visibilitychange` pauses all of them while hidden, so no animation-frame callbacks or GSAP timelines run off-screen or in a hidden tab (Req 17.6, 17.7). The dust canvas uses one ticker, not per-mote tweens, for performance (Req 17.14).

### Per-Challenge personalities

Each Challenge sets a distinct mood; every pair differs in at least two of {palette shift, typography distortion, ambient layer, transition style} (Req 4.5):

| Challenge | Palette tint | Heading distortion | Ambient layer | Entrance transition |
| --- | --- | --- | --- | --- |
| I The Forbidden Door | `bg-door` (violet-black) | low, slow warp | `drone-low` | doors-part wipe (opacity+scale) |
| II The Whispering Room | `bg-whisper` (cold cyan-black) | horizontal shear jitter | `whisper-bed` | lateral parallax drift |
| III The Unknown Visitor | `bg-visitor` (magenta-black) | vertical stretch | `heartbeat-pulse` | slow push-in zoom (≤1.15) |
| IV The Last Warning | `bg-warning` (red-black) | heavy displacement | `alarm-drone` | hard cut + grain surge |
| V The Final Choice | `bg-final` (rose-black) | max displacement | `choir-void` | iris reveal (opacity) |

Under reduced motion each personality's transition becomes an opacity-only fade and the distortion renders as a single static displacement (no continuous animation) (Req 8.4, 9.9).

### Intensity mapping

Intensity_Level `k` (0..N) drives pre-built token tiers, set once per level (not animated continuously), so a change is a token swap applied within 2000 ms (Req 9.3):

| Aspect | Level 0 | increases each level toward N |
| --- | --- | --- |
| Background luminance | base tint | strictly lower (darker) |
| Display-heading distortion | minimal SVG displacement scale | strictly higher scale (set once/level, Req 9.7) |
| Fog opacity token | `--fog-0` | strictly higher opacity |
| Particle density token | `--dust-0` | strictly higher count |
| Suspense audio | none | add or raise one layer (Req 9.4) |

All tiers are authored constants in the tokens so each named value is unique (Req 13.1). The SVG displacement `scale` is set per level rather than animated so there is no continuous distortion of headings (Req 9.7) and no runaway motion. Under reduced motion, intensity is expressed through luminance/palette and static fog/particle density only (Req 9.9). Each jump scare receives the current intensity and scales exactly one of duration/distortion/gain, non-decreasing and strictly greater at N−1 than at 0, within the flash/area limits (Req 9.10).

## Challenge Catalog and Brand Copy

### Challenge_Catalog (complete original text)

Every Challenge embeds its own rule (RULE I–V) so the correct answer is deducible from the text and the scare feels earned, not random. All text is original fiction; it names no real person, no Timorese folklore figure, and no sacred practice, and contains zero Tetum words (Req 4.6, 14.8). Each has exactly one defensible answer. Lengths are within the limits of Req 4.9.

**Challenge I — "The Forbidden Door"** (personality: door)
Scenario: "A door stands at the end of the corridor, and a brass plate is screwed above the handle. RULE I, it reads: *If you count seven candles in this hall, keep walking. If you count eight, walk backward until seven remain.* You turn. Candles line the wall behind you, and you count them twice to be sure. Eight. Seven of the flames lean and gutter in the draft. The eighth stands perfectly still, as if the air refuses to touch it."
Question: "The plate gave you a rule, and you have counted eight candles. What do you do?"
Options:
- A. "Open the door and keep walking forward." (incorrect — forward is only permitted at seven)
- B. "Walk backward down the hall until only seven flames remain." (**correct** — the rule for eight)
- C. "Pinch out the eighth, unflickering flame yourself." (incorrect — the rule never tells you to touch them)
- D. "Wait for the eighth flame to flicker like the others." (incorrect — waiting is not the rule, and it will not move)

**Challenge II — "The Whispering Room"** (personality: whisper)
Scenario: "The small room is papered floor to ceiling with the same printed line. RULE II: *This room always demands a reply, and the reply must be a question. Answer with a statement, or fail to answer within one breath, and it stops whispering and begins to listen.* The paper settles. Against your ear, close enough to feel, a voice breathes a single question: 'Did you hear that?'"
Question: "The room is waiting for your reply, and you have one breath. What do you say?"
Options:
- A. "'No. That was nothing at all.'" (incorrect — a statement wakes it)
- B. "'What is it you think I should have heard?'" (**correct** — a question, within a breath)
- C. "Say nothing and hold your breath." (incorrect — failing to answer wakes it)
- D. "'Yes. I heard you perfectly.'" (incorrect — a statement wakes it)

**Challenge III — "The Unknown Visitor"** (personality: visitor)
Scenario: "Someone is on the other side of the front door. Carved into the frame is RULE III: *A friend always answers your knock with one more knock than you gave. Anything else standing here is not a friend. Open the door only for a friend.* You rap the wood three times and hold still. After a pause, the answer comes back through the door, slow and deliberate: knock — knock — knock. Three. Then nothing."
Question: "You knocked three times and three knocks answered. Do you open the door?"
Options:
- A. "Open it — three knocks means a friend has come." (incorrect — a friend would return four)
- B. "Leave the door shut; three in return is not a friend." (**correct** — friend returns your count plus one)
- C. "Knock a fourth time yourself to finish the friendly count." (incorrect — the rule counts the answer, not your help)
- D. "Open it only if a fifth knock follows." (incorrect — nothing in the rule rewards a fifth knock)

**Challenge IV — "The Last Warning"** (personality: warning)
Scenario: "Two tall mirrors face you across a narrow hall, and a placard hangs between them. RULE IV: *One mirror reflects this hall truly and copies your every movement. The other lies and reflects everything reversed, and it moves on its own. In the lying mirror, the unlocked door appears on your left.* You stand dead still. The left mirror holds its reflection motionless with you. In the right mirror, your reflection slowly turns its head while you do not."
Question: "You must reach the unlocked door. Which way do you go?"
Options:
- A. "Left — follow the door the moving mirror shows." (incorrect — the moving mirror is the liar, reversed)
- B. "Right — reverse the liar, since it moves on its own." (**correct** — the self-moving mirror lies, so left becomes right)
- C. "Stand still until both mirrors finally agree." (incorrect — the liar never stops moving)
- D. "Shatter the moving mirror and climb through." (incorrect — the rule never tells you to break it)

**Challenge V — "The Final Choice"** (personality: final)
Scenario: "Three doors end the house. A sign is nailed to each, and burned beneath them all is RULE V: *At most one of these three signs tells the truth.* DOOR ONE: 'The way out is behind this door.' DOOR TWO: 'The way out is not behind this door.' DOOR THREE: 'The way out is not behind Door One.' The corridor behind you is already gone."
Question: "At most one sign is true. Behind which door is the way out?"
Options:
- A. "Door One." (incorrect — then Signs One and Two are both true)
- B. "Door Two." (**correct** — only Sign Three is true, satisfying 'at most one')
- C. "Door Three." (incorrect — then Signs Two and Three are both true)

Deduction for V (documented so implementers can verify the single answer): if the exit is behind Door One, Sign One and Sign Two are both true (two truths — forbidden). If behind Door Three, Sign Two and Sign Three are both true (forbidden). If behind Door Two, Sign One is false, Sign Two is false, Sign Three is true — exactly one truth. Door Two is the unique solution.

### Brand_Copy_Module contents

All Visitor-visible strings other than Challenge content live here; zero copy is inlined in components (Req 14.1, 19.1). Structure: `{ id, text }` entries, plus `tetum: TetumEntry[]` where `TetumEntry = { id, words, meaning, verification: 'unverified' | 'verified-by-native-speaker', pendingNote }` defaulting to `unverified` (Req 14.2).

| Key | Value |
| --- | --- |
| `tagline` | "You can scroll. But can you survive?" |
| `supporting` | "Some things should never be awakened." |
| `wordmark` | "MATEKLAMAR" |
| `entrance.entered` | "YOU HAVE ENTERED MATEKLAMAR." |
| `entrance.waiting` | "Something is waiting below." |
| `entrance.dare` | "Do you dare to continue?" |
| `sound.enable` | "ENABLE SOUND" |
| `sound.disable` | "CONTINUE WITHOUT SOUND" |
| `start` | "START YOUR NIGHTMARE" |
| `descent.notAlone` | "You are not alone." |
| `descent.keepScrolling` | "Keep scrolling. Whatever happens, do not look away." |
| `scrollIndicator` | "Scroll to descend" |
| `scare.label` | "Jump scare" (Scare_Overlay dialog name; names no imagery) |
| `retry` | "Try again" |
| `marker.correct` | "Correct" |
| `marker.incorrect` | "Wrong" |
| `final.survived` | "YOU SURVIVED." |
| `final.congrats` | "Congratulations. You made it through MATEKLAMAR." |
| `final.alone` | "Thank you for visiting. But are you sure you're alone?" |
| `replay` | "Enter MATEKLAMAR again" |
| `exit.control` | "Exit the experience" |
| `exit.heading` | "You stepped out of the dark." |
| `exit.return` | "Return to the entrance" |
| `mute.on` | "Mute sound (sound is on)" |
| `mute.off` | "Unmute sound (sound is off)" |
| `progress` | "solved {solved} of {total}" |
| `contentWarning` | "This experience contains sudden jump scares, intense but non-flashing imagery, and sound. It is designed to startle." |
| `fictionNotice` | "Every scenario in MATEKLAMAR is fiction. Nothing here depicts real Timorese folklore, spirits, or sacred practice." |
| `live.correct` | "Correct. solved {solved} of {total}." |
| `live.incorrect` | "Wrong answer. A scare is playing; a retry control follows." |
| `live.scare` | "A scare is playing. A retry control will follow." |
| `live.complete` | "All challenges solved. The final revelation is unlocked." |
| `live.exited` | "The horror sequence has ended." |
| `live.soundUnavailable` | "Sound is unavailable." |

Tetum entry (the only Tetum content, a branding element, Req 14.4, 14.9):

```ts
tetum: [{
  id: 'name-meaning',
  words: 'mate · klamar',
  meaning: '"mate" ≈ dead/death and "klamar" ≈ soul/spirit',
  verification: 'unverified',
  pendingNote: 'Translation pending native-speaker verification.',
}]
```

While `verification === 'unverified'`, the Experience renders `pendingNote` next to the entry (Req 14.3). The project name "MATEKLAMAR" is a proper noun and is not itself a Tetum_Entry (Req 14 glossary). The name meaning appears only in branding (entrance/finale), never in Challenge content (Req 14.5).

## Accessibility

The Experience is completable with keyboard only and with a screen reader, start to finish (Req 15.1). All interactive controls are native `<button>` elements, reachable with Tab/Shift+Tab and activated with Enter/Space (Req 15.1, 2.5). The Answer_Options form one group whose accessible name includes the question, built from native buttons, each a Tab stop (Req 15.2). Every icon-only control (Mute, Exit) has a non-empty accessible name describing its action; the Mute_Control's name also states the current sound state and does not additionally use a pressed state (Req 15.9, 12.15).

### Focus map per phase

The controller moves focus deterministically on every phase change so focus never falls to `document.body` (Req 15.13):

| Transition / moment | Focus target |
| --- | --- |
| Load (`entrance`, `unset`) | first sound choice ("ENABLE SOUND") after the shell is interactive |
| Sound chosen | "START YOUR NIGHTMARE" control, within 600 ms (Req 2.8) |
| `descent` begins | stays on START (now scrolling); Scroll_Indicator is decorative |
| Challenge unlocked (correct answer) | the newly unlocked section heading (`tabindex="-1"`, not in Tab order), no scroll (Req 15.6) |
| Scare_Overlay opens | the overlay container (role `dialog`), focus trapped to overlay + Control_Bar (Req 15.4, 15.12) |
| Retry control appears | the retry control (Req 6.1, 15.4) |
| Retry activated | first Answer_Option of the same Challenge, within 100 ms (Req 15.5) |
| `complete` | handled as "Challenge unlocked": the Final_Reveal heading |
| `exited` | the exit state's return control (Req 11.6, 15.5) |
| Return to entrance | the START control (preference preserved) |
| Replay | the first Challenge section heading (Req 10.8) |

A focused element that is about to be removed or made `inert` triggers the controller to move focus to the new phase's target before the removal commits (Req 15.13).

### Live-region messages

A single `LiveRegion` component hosts a `polite` region (answers, progress) and an `assertive` region (scare onset, exit). Messages come from the Brand_Copy_Module: `live.correct` (with "solved X of N", Req 15.7), `live.incorrect`/`live.scare` announced exactly once per scare with no imagery description (Req 15.8), `live.complete` on completion (Req 10.10), `live.exited` on exit (Req 11.6), and `live.soundUnavailable` once on audio failure (Req 2.13, 12.12). Every gameplay outcome is also conveyed visually (marker text + icon, progress text, exit screen), so sound is never required to understand state (Req 12.13).

### Inert and accessibility-tree strategy

- Locked sections are **unrendered**, so they are absent from the DOM, the accessibility tree, and the Tab order — no `inert` is needed for the gate (Req 15.11, 5.8).
- While the Scare_Overlay is open, everything outside the overlay and the Control_Bar is set `inert`, which both removes it from the Tab order and hides it from the accessibility tree; the overlay is a modal `dialog` with a non-empty accessible name (Req 15.12).
- Decorative atmosphere layers and all Scare_Asset art are `aria-hidden` with no focusable children (Req 15.10).

## Responsive and Performance Strategy

### Responsive layout

A single fluid column with `dvh`-based section heights and `clamp()` type adapts from 320 to 2560 px with zero horizontal scroll (`overflow-x: clip` on the root plus no fixed-width content wider than the viewport) (Req 16.1, 1.1). Verified widths: 320, 390, 768, 1024, 1440, 1920 px, plus landscape heights 360–1600 px (Req 16.5, 16.6). Touch targets ≥ 44×44 px with ≥ 8 px gaps; every interaction works with tap and single-finger vertical scroll — no hover, right-click, or multi-finger gesture (Req 16.2, 16.3). The fixed Control_Bar stays inside safe-area insets and never overlaps the retry control, entrance content at the initial scroll position, or any control centered in the viewport (Req 16.4, 16.9). On resize/orientation change the Experience preserves all game state, sound, and relative scroll position, makes no phase change except descent→challenge, and re-lays out within 500 ms (Req 16.7); `ScrollTrigger.refresh()` runs debounced on resize.

### Performance budgets and how each is measured

| Budget | Target | Measurement |
| --- | --- | --- |
| LCP | ≤ 2.5 s (Req 17.1) | median of 3 Lighthouse mobile runs vs `next start` |
| CLS | ≤ 0.1 (Req 17.2) | median of 3 Lighthouse mobile runs |
| Lighthouse perf / a11y | ≥ 85 / ≥ 95 (Req 17.3) | median of 3 Lighthouse mobile runs |
| Cold-load JS (gzip) | ≤ 250 KB (Req 17.10) | sum of compressed transfer sizes of all JS requests to network-idle vs `next start`; a script `scripts/measure-js.mjs` reproduces the probe method (215 KB measured baseline with GSAP, ~35 KB headroom) |
| Input→paint | ≤ 200 ms over 10 selections (Req 17.4) | Chromium, 4× CPU throttle, production build |
| Scare onset | ≤ 150 ms (Req 7.3, 17.12) | Chromium 4× CPU throttle |
| Audio onset | ≤ 50 ms (Req 12.6, 17.13) | same conditions |
| Frame budget | ≤ 5% of frames > 33.4 ms over 10 s scroll (Req 17.14) | desktop Chromium performance trace, no throttle |

Techniques that make the budgets reachable: server-rendered static shell for LCP; animating only `transform`/`opacity`/`filter` to keep work off the main thread and avoid layout (Req 17.5); fixed, GPU-friendly atmosphere layers with `will-change: transform` only on animating layers (per gsap-performance guidance); one `gsap.ticker` canvas rather than many tweens; pausing off-screen and hidden-tab animations (Req 17.6, 17.7); and `useGSAP` scope cleanup so no timeline, ScrollTrigger, listener, or rAF survives unmount (Req 17.8). The dependency surface stays within Req 17.11: runtime `dependencies` are only `next`, `react`, `react-dom`, `gsap`, `@gsap/react` (Lucide is permitted but we use custom inline SVG icons instead, so it is not added); all tooling is in `devDependencies`. Raster images are not used; all graphics are inline SVG or canvas (Req 17.9). Reserved space (aspect-ratios, fixed section heights, `next/font` fallback metrics) keeps CLS low.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Each property below is universally quantified and implemented by a single property-based test (fast-check, ≥ 100 runs) tagged `Feature: mateklamar-horror-experience, Property N: <text>`. The prework consolidated overlapping criteria so each property carries unique validation value.

### Property 1: Reducer soundness over arbitrary event streams

*For any* sequence of 0 to 200 generated Game_Events applied from the initial `entrance` state, after every event the resulting state satisfies: `solved === challengeIndex`, `0 <= challengeIndex <= total`, `intensity === solved`, `attempts` has length `total` with every entry `>= 0`, and `phase` is one of the six defined Phases; and every event that is invalid for the current phase (including an answer while `scaring`/`entrance`/`complete`/`exited`, an answer whose index differs from `challengeIndex`, a replay outside `complete`, or a return outside `exited`) leaves the state deep-equal to the input.

**Validates: Requirements 5.9, 5.11, 7.5, 11.7, 19.5, 20.1**

### Property 2: Transition purity and immutability

*For any* reachable state and any Game_Event, calling `transition(state, event)` twice returns deep-equal results, and the input `state` object (including its `attempts` array) is not mutated by the call.

**Validates: Requirements 5.10, 19.5**

### Property 3: Answer and retry progression

*For any* generated sequence of correct answers, incorrect answers, and retries applied from the first `challenge`, every correct answer increases `challengeIndex` and `solved` by exactly 1 and `intensity` by exactly 1 (moving to `complete` exactly when `solved` reaches `total`); every incorrect answer moves `phase` to `scaring` while leaving `challengeIndex`, `solved`, and `intensity` unchanged; and the retry after a scare returns `phase` to `challenge` at the same `challengeIndex`, increments only the current Challenge's attempt count by exactly 1, and leaves `solved` and `intensity` unchanged.

**Validates: Requirements 5.2, 5.3, 5.5, 5.13, 6.2, 6.4, 6.5, 6.8, 9.1, 20.2**

### Property 4: Intensity is monotonic within a Run

*For any* generated event sequence with no `REPLAY`, `RETURN_TO_ENTRANCE`, or recovery reset, the `intensity` value is non-decreasing across the whole sequence, and it never exceeds `total`.

**Validates: Requirements 9.1, 9.2**

### Property 5: Reset transitions reach a clean initial Run

*For any* reachable `complete` state, a `REPLAY` event yields `phase === 'challenge'`, `challengeIndex === 0`, `solved === 0`, all `attempts === 0`, `lastVariantId === null`, `pendingVariantId === null`, and `intensity === 0`, with the Sound_Preference (held in the separate store) unchanged; and *for any* reachable state in a phase other than `complete`, a `REPLAY` event returns the state unchanged.

**Validates: Requirements 9.8, 10.6, 11.8, 18.2, 20.4**

### Property 6: Scare selection excludes the previous variant and falls back safely

*For any* generated random-number stream and any set of Usable_Scare_Variants, `selectVariant` returns a variant from the usable set that differs from the immediately previous variant whenever at least 2 usable variants exist; returns the previous variant only when it is the sole usable variant; returns the fallback id when the usable set is empty; and always returns the same variant for the same `(usable, previous, rngValue)` input.

**Validates: Requirements 7.2, 7.7, 7.9, 7.12, 20.3**

### Property 7: Every scare is flash-safe at every intensity and mode

*For any* registered Scare_Variant (including the fallback), any Intensity_Level from 0 to N, and either motion mode, the variant's luminance track produces at most 3 Flashes (opposing relative-luminance changes of ≥ 0.1) in any 1-second window, and the maximum simultaneous saturated-red area is at most 25% of the viewport; and *for any* variant in reduced-motion mode, the reveal lasts between 300 ms and 1000 ms with zero change to position, scale, or rotation.

**Validates: Requirements 7.14, 8.1, 8.2, 8.3, 10.3**

### Property 8: A jump scare arises only from an incorrect answer

*For any* generated event sequence, `phase` becomes `scaring` only immediately after an `ANSWER_INCORRECT` event that is valid for the current state, and never after `START`, `REACH_FIRST_CHALLENGE`, `ANSWER_CORRECT`, `RETRY`, `EXIT`, `RETURN_TO_ENTRANCE`, or `REPLAY`.

**Validates: Requirements 7.6, 5.5**

### Property 9: Scare intensity scaling is monotonic and strictly grows

*For any* Scare_Variant, the parameter it scales with Intensity_Level (duration, distortion, or gain) is non-decreasing as the level rises from 0 to N, is strictly greater at level N−1 than at level 0, and at every level stays within the duration bounds of the current motion mode and the flash/area limits of Property 7.

**Validates: Requirements 7.4, 9.10**

### Property 10: Scroll_Gate derivation is ordered, unique, catalog-driven, and locks the rest

*For any* catalog of size m (4 or 5) and any reachable state, `deriveSections(state)` lists, in order, the entrance, then (from `descent` onward) the descent, then exactly the Challenge sections with index `0..solved` in catalog order, then the final-reveal section only in `complete`; every section id appears at most once; no section with index greater than `solved` is present; and the derived total N, the Progress_Indicator total, the gate length, and the completion threshold all equal m.

**Validates: Requirements 1.2, 2.11, 3.7, 4.11, 5.8, 15.11, 19.7**

### Property 11: Challenge_Catalog validation catches every structural violation

*For any* catalog that violates exactly one structural rule (Challenge count outside 4–5, option count outside 3–4, zero or multiple correct options, duplicate Challenge id, duplicate option id or label within a Challenge, any text-length limit exceeded, or two Challenge_Personalities differing in fewer than two parameters), `validateCatalog` returns at least one issue that names the offending Challenge id and the failed rule; and for the real Challenge_Catalog it returns no issues.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.8, 4.9, 4.10, 19.9**

### Property 12: Sound_Preference persistence round-trips

*For any* Sound_Preference value in {`enabled`, `disabled`, `unset`}, writing it through the preference store and then reading it back yields the same value when storage is available; and when the stored value is missing or unrecognized, the store reads back `unset`.

**Validates: Requirements 12.9, 12.10, 20.5**

### Property 13: Audio stays silent until enabled after a gesture

*For any* generated sequence of store events and lifecycle calls that contains no sound-enabling User_Gesture, the injected `AudioContext` factory is called zero times and zero sounds play; and once a gesture sets the preference to `enabled`, the factory is called exactly once for the Run (subsequent gestures reuse the context).

**Validates: Requirements 12.2, 12.3, 2.12**

### Property 14: Suspense audio grows with intensity

*For any* two adjacent Intensity_Levels k and k+1 (0 ≤ k < N) while the Sound_Preference is `enabled`, `suspensePlan(k+1)` either contains a suspense-layer id absent from `suspensePlan(k)` or assigns some shared layer a strictly higher gain than at level k.

**Validates: Requirements 9.4**

### Property 15: Palette tokens obey the identity constraints

*For any* color token in the Design_Tokens, its HSL satisfies its category rule — every background has lightness ≤ 12%; every accent is a crimson/blood-red hue (340–360° or 0–10°) except the single ochre (hue 30–45°, saturation ≤ 45%, lightness ≤ 40%); every text color is a gray with saturation ≤ 15% — and across the whole palette exactly one token has saturation above 70%.

**Validates: Requirements 13.2**

### Property 16: Text contrast holds at every intensity level

*For any* Intensity_Level from 0 to N, the body, question, Answer_Option, Progress_Indicator, and control text tokens each have a contrast ratio of at least 4.5:1 against that level's background token (and against the content scrim), and the focus-indicator and non-text motif tokens have a ratio of at least 3:1.

**Validates: Requirements 9.6, 13.9, 15.3**

### Property 17: Design tokens agree between TypeScript and CSS

*For any* token defined in both the TypeScript tokens module and the generated CSS `@theme` block, the two definitions hold the same value.

**Validates: Requirements 13.1**

### Property 18: Tetum entries are flagged and default to unverified

*For any* Tetum_Entry in the Brand_Copy_Module, its verification flag is exactly one of `unverified` or `verified-by-native-speaker`, and any entry without an explicit verification is treated as `unverified`.

**Validates: Requirements 14.2**

## Error Handling

Error handling is layered so a single failure degrades locally and the demo keeps running (Req 18).

- **Per-section boundaries.** Each section (`HauntedEntrance`, `DescentSection`, each `ChallengeSection`, `FinalReveal`) is wrapped in a `catchError` boundary. A render error in one section replaces only that section with an in-theme recovery panel ("This passage failed to open") containing a recovery control, while the Control_Bar stays visible and operable (Req 18.1). The recovery control stops all sound, closes any overlay, resets the machine to `entrance` (zeros, Sound_Preference kept), and scrolls the entrance into view within 1 s (Req 18.2).
- **Route-level fallback.** `app/error.tsx` (Client Component) catches errors not handled by a section boundary and renders an in-theme full-route recovery screen with a reload control, keeping its own `<title>` (metadata exports are unavailable in error files). `app/global-error.tsx` is the last resort: it defines its own `<html>`/`<body>`, shows the MATEKLAMAR wordmark and a control that reloads `/` (Req 18.3). Both apply the dark theme inline because global-error does not receive app styles.
- **Scare failures.** The variant error boundary and the 5000 ms watchdog both route to the retry control (Req 18.6, 18.7); a variant that errors is marked unusable for the Run (Property 6 then selects from the remaining set or the fallback).
- **Audio failures.** Context creation failure sets preference `disabled`, announces once, and leaves every visual path intact (Req 2.13, 12.12, 18.4); a single failed sound is skipped silently (Req 12.17).
- **Animation failure.** Because CSS keeps content visible and GSAP only adds hidden start states when it runs, a GSAP initialization failure leaves every unlocked section at full opacity with no transform offset and every control operable; locked sections remain unrendered (Req 18.5).
- **Storage failure.** `sessionStorage` access is wrapped in try/catch; on failure the preference is held in memory for the page load with no visible error (Req 12.11).
- **Console cleanliness.** The target is zero console errors across a full Run with at least one wrong answer, once with sound enabled and once disabled (Req 18.8); verified by the e2e run and the manual checklist.

## Testing Strategy

### Dual approach

Unit and example tests cover specific behaviors, edge cases, and integration points; property-based tests cover universal correctness over large input spaces. Both are required and complementary. Property tests are kept to the consolidated set in Correctness Properties (one test each, ≥ 100 runs) to avoid redundant coverage; unit tests fill in concrete examples and edge cases rather than re-checking universal facts.

### Tooling

- **Unit + property:** Vitest with the jsdom environment, `@testing-library/react`, and fast-check, configured per the bundled Next.js 16 Vitest guide (`vitest.config.mts` using `@vitejs/plugin-react` and `vite-tsconfig-paths`, `test.environment = 'jsdom'`). Async Server Components are not unit tested (the guide's caveat); the page shell is covered by e2e. Web Audio and `matchMedia` are faked through the injected factories so audio logic is tested deterministically without a real context.
- **Property config:** each property test runs `fc.assert(fc.property(...), { numRuns: 100 })` minimum (Req 20.6), tagged with its feature/property comment.
- **Empty suite:** `vitest run` fails when it finds no test files, and the `on-task-quality` hook runs `npm run test` after every task, so the suite must never be empty. Either set `passWithNoTests: true` in `vitest.config.mts`, or ship a smoke test in the Vitest setup task. The plan ships the smoke test, which also proves that jsdom, React Testing Library, and fast-check load, and leaves `passWithNoTests` unset so that a broken `include` pattern that finds zero tests still fails.
- **End-to-end:** Playwright, Chromium only, against `next build` then `next start`. Covers a keyboard-only full Run (entrance → final reveal), reduced-motion behavior, the six viewport widths (320/390/768/1024/1440/1920) with zero horizontal overflow, scroll progression through every unlocked section, and zero console errors (Req 20.8, 18.8, 16.1). An axe pass checks the accessibility tree and locked-section exclusion.
- **Manual checklist:** a documented checklist in `docs/manual-checks.md` records, per check, the date, browser, and pass/fail result (Req 20.9). It covers the perceptual checks that automation cannot judge — flash review of every scare, audio layering, Lighthouse medians (LCP, CLS, perf ≥ 85, a11y ≥ 95), and frame-timing traces — and doubles as the browser-level fallback if Playwright cannot be installed, which Req 20.8 permits.

### Property-to-requirement coverage

Properties 1–18 above implement the mandated property tests: Req 20.1 → Property 1; Req 20.2 → Property 3; Req 20.3 → Property 6; Req 20.4 → Property 5; Req 20.5 → Property 12. The remaining properties (4, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18) extend coverage to intensity, flash safety, the Scroll_Gate, catalog validation, audio gating, and the design system.

### Required unit tests (Req 20.7)

At least one unit test each for: sound-permission choice (enable/disable), mute, unmute, the no-audio-before-gesture rule, retry, replay, Scroll_Gate locking, Scroll_Gate unlocking, and exit. Plus example/edge tests for: metadata constraints (1.5), single `<h1>` (1.9), no placeholder content (1.8), marker text+icon (5.1), Escape-as-retry (6.6), reduced-motion-change-applies-next (8.9), storage failure (12.11), hidden/visible audio lifecycle (12.14/12.16), individual sound failure (12.17), unmount cleanup leaving zero registrations (17.8), dependency allow-list (17.11), the import-graph assertion that `lib/game` pulls in no React/DOM/GSAP/audio (19.4), and the Tetum lexical scan of Challenge text (14.8).

### Quality gates (Req 20.10–20.12)

`npm run check` runs `tsc --noEmit` (zero errors, no `any`/`@ts-ignore` in app source, Req 19.3), `eslint .` (zero errors), and `vitest run` (zero failures, zero skipped). `next build` must also pass. Gate failures are fixed in source with no added disable/suppression comments and no skipped tests; documentation reports only gate results from commands actually run.

## Kiro Configuration

### Steering documents

Six Markdown documents in `.kiro/steering/`, each a dedicated document whose top heading names one required topic (Req 21.1). They state only facts consistent with the Fixed engineering constraints — Next.js 16.4.6 / React 19.3 / TS strict / Tailwind 4 via the turbopack loader / `cacheComponents` + `partialPrefetching`, GSAP as the sole animation engine, the Scroll_Gate rule, and the single Audio_Manager (Req 21.2). Front matter uses the documented fields (`inclusion: always` / `fileMatch` + `fileMatchPattern` / `manual`); live file references use `#[[file:path]]`.

| File | Top heading | Front matter |
| --- | --- | --- |
| `.kiro/steering/product.md` | `# Product Vision` | `inclusion: always` |
| `.kiro/steering/tech.md` | `# Technical Architecture` | `inclusion: always` |
| `.kiro/steering/design-system.md` | `# Design System` | `inclusion: fileMatch`, `fileMatchPattern: ["app/**/*.css","components/**/*.tsx","lib/design/**/*.ts"]` |
| `.kiro/steering/coding-standards.md` | `# Coding Standards` | `inclusion: always` |
| `.kiro/steering/accessibility.md` | `# Accessibility` | `inclusion: fileMatch`, `fileMatchPattern: ["components/**/*.tsx","app/**/*.tsx"]` |
| `.kiro/steering/testing.md` | `# Testing Strategy` | `fileMatch`, `fileMatchPattern: ["**/*.test.ts","**/*.test.tsx","e2e/**/*.ts"]` |

Example front matter (`product.md`):

```markdown
---
inclusion: always
---

# Product Vision
MATEKLAMAR is a single-page cinematic horror experience on route `/` ...
```

`tech.md` references the live spec with `#[[file:.kiro/specs/mateklamar-horror-experience/design.md]]` so steering stays in sync with this design.

### Hook definitions

Two hook files in `.kiro/hooks/`, v1 schema, running all four required checks: formatting and linting on file save, type checking and tests after a task (Req 21.3). Every command runs an npm script that exists in `package.json` (Req 21.4), so a clean checkout can run each script to exit 0 (Req 21.7).

The save hooks run per-file scripts on the saved file only: `format:file` (`prettier --write`) and `lint:file` (`eslint`), each given the saved path. Running the whole-project `format` (`prettier --write .`) and `lint` (`eslint .`) on every save would rewrite files that are still being edited and is slow, so those scripts are kept for whole-project runs only. The save hooks' `matcher` is a regex on the saved file path that selects TypeScript and CSS files under `app/`, `components/`, and `lib/`. It is separator-agnostic because on this Windows machine the event subject may be an absolute path with backslashes: each folder name must follow either the start of the path or a `/` or `\` separator. Because the folder names are no longer anchored to the project root, a nested `app/`, `components/`, or `lib/` folder elsewhere (for example inside `.kiro/skills` or `node_modules`) can also match; the per-file scripts then skip that file, because `.prettierignore` and ESLint's ignores cover those folders (see File Structure). Hooks only report; they never modify or revert source as part of reporting (Req 21.6). `lint:file` runs without `--fix`, and only the format hook writes, which is its purpose, not failure reporting.

`.kiro/hooks/on-save-quality.json`:

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "Format on save",
      "trigger": "PostFileSave",
      "matcher": "(^|[\\\\/])(app|components|lib)[\\\\/].*\\.(tsx?|css)$",
      "action": { "type": "command", "command": "npm run format:file -- \"{{filePath}}\"" }
    },
    {
      "name": "Lint on save",
      "trigger": "PostFileSave",
      "matcher": "(^|[\\\\/])(app|components|lib)[\\\\/].*\\.(tsx?|css)$",
      "action": { "type": "command", "command": "npm run lint:file -- \"{{filePath}}\"" }
    }
  ]
}
```

`.kiro/hooks/on-task-quality.json`:

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "Type-check after task",
      "trigger": "PostTaskExec",
      "action": { "type": "command", "command": "npm run typecheck" }
    },
    {
      "name": "Test after task",
      "trigger": "PostTaskExec",
      "action": { "type": "command", "command": "npm run test" }
    }
  ]
}
```

Because this workspace runs `PostTaskExec` hooks whenever a task's status changes, `npm run typecheck` and `npm run test` must pass at the end of every task. The scripts and the Vitest setup must therefore be created before any hook file exists (enforced by task ordering in the plan). A non-zero exit from any hook command surfaces the failing script name and output to the developer without touching source (Req 21.6). The README documents each hook by its file identifier and trigger — `on-save-quality` (PostFileSave) and `on-task-quality` (PostTaskExec) — per Req 21.8.

**Save-hook verification (required in the hook task).** The matcher and the `{{filePath}}` placeholder are assumptions about the PostFileSave event until they are observed. The task that creates `on-save-quality.json` must save a real file under `app/` and confirm that both save hooks fired. If they did not fire, broaden the pattern until a save under `app/` fires them. The same check confirms that the saved path reached the script: the Kiro hooks documentation says command hooks receive the saved file path and session context as JSON on STDIN ([Kiro docs: Hooks](https://kiro.dev/docs/hooks/); content was rephrased for compliance with licensing restrictions), so if Prettier or ESLint reports the literal text `{{filePath}}`, the command must read the path from STDIN instead. The task records what it observed in `docs/manual-checks.md`: the date, the path format the event reported, which hooks fired, and the final matcher and commands.

### package.json scripts (added during implementation)

`typecheck` (`tsc --noEmit`), `lint` (`eslint .`), `lint:file` (`eslint`), `format` (`prettier --write .`), `format:file` (`prettier --write`), `format:check` (`prettier --check .`), `test` (`vitest run`), `test:e2e` (`playwright test`), `check` (`npm run typecheck && npm run lint && npm run test`), and `measure-js` (`node scripts/measure-js.mjs`). `format`, `format:check`, and `lint` are the whole-project runs; `format:file` and `lint:file` take file paths after `--` and exist for the save hooks. Runtime `dependencies` stay limited to `next`, `react`, `react-dom`, `gsap`, `@gsap/react`; everything else (`vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/*`, `fast-check`, `vite-tsconfig-paths`, `prettier`, `@playwright/test`, Tailwind/ESLint tooling) is in `devDependencies` (Req 17.11).

### Skills

The installed agent skills remain real directories under `.kiro/skills` (not symlinks), each recorded in `skills-lock.json` with its source and content hash (Req 21.9); this is the existing repository state and is preserved.

## File Structure

```
app/
  layout.tsx            # Server: metadata, viewport, three next/font faces, <html>/<body>
  page.tsx              # Server: static entrance shell + mounts <HorrorLanding/>
  globals.css           # Tailwind v4 entry; @theme from tokens; scoped @source includes
  error.tsx             # Client: route-level in-theme recovery + reload
  global-error.tsx      # Client: last-resort wordmark screen, own <html>/<body>
components/
  HorrorLanding.tsx  Atmosphere.tsx  ControlBar.tsx  LiveRegion.tsx
  ScrollExperience.tsx  HauntedEntrance.tsx  SoundPermission.tsx  ScrollIndicator.tsx
  ChallengeSection.tsx  MultipleChoice.tsx  ProgressIndicator.tsx
  JumpScareEngine.tsx  JumpScareOverlay.tsx  FinalReveal.tsx  ReplayExperience.tsx  ExitState.tsx
  icons/                # custom inline SVG control icons (no lucide)
lib/
  game/                 # transition reducer + store (no React/DOM/GSAP/audio imports)
  preference/           # Sound_Preference store (sessionStorage + in-memory fallback)
  scare/                # registry, select (pure), variants/*, watchdog
  audio/                # HorrorAudioManager (injectable AudioContext factory)
  safety/               # luminance/flash analyzer
  motion/               # GSAP helpers, matchMedia wrappers
  content/              # challenges (Challenge_Catalog), copy (Brand_Copy_Module)
  design/               # tokens.ts (+ generated CSS theme)
  controller/           # ExperienceController (side-effect orchestration)
e2e/                    # Playwright specs (Chromium)
scripts/                # measure-js.mjs
docs/                   # manual-checks.md
.kiro/steering/         # six steering docs
.kiro/hooks/            # on-save-quality.json, on-task-quality.json
```

Configuration excludes `.kiro`, `.claude`, and `.agents` from every tool so the third-party skill files (which include a stray `.ts` and `.js`/`.cjs`) never break a gate:

- **tsconfig.json** — replace the broad `include` with explicit `["next-env.d.ts","app/**/*.ts","app/**/*.tsx","components/**/*.ts","components/**/*.tsx","lib/**/*.ts","e2e/**/*.ts","scripts/**/*.mjs",".next/types/**/*.ts"]` and add `.kiro`, `.claude`, `.agents` to `exclude`.
- **eslint.config.mjs** — add `.kiro/**`, `.claude/**`, `.agents/**`, `e2e/**` (separate TS project) to `globalIgnores`.
- **.prettierignore** — ignore `.kiro`, `.claude`, `.agents`, `.next`, `node_modules`.
- **vitest.config.mts** — `test.exclude` adds `.kiro/**`, `.claude/**`, `.agents/**`, `e2e/**`.
- **app/globals.css** — scope Tailwind scanning with `@source "../app"; @source "../components"; @source "../lib";` (and, if needed, `@source not "../.kiro";` etc.) so class scanning never descends into the skill folders.

## Risks and Mitigations

| # | Risk | Likelihood / impact | Mitigation |
| --- | --- | --- | --- |
| 1 | **JS budget headroom is ~35 KB gzip** after GSAP (measured 215 KB of 250 KB). Adding a dependency or heavy code could breach Req 17.10. | Medium / high | No runtime deps beyond the allow-list; custom inline SVG icons instead of `lucide-react`; hand-written lean modules; `npm run measure-js` reproduces the cold-load measurement as a tracked gate; ScrollToPlugin (~2 KB) is the only extra GSAP plugin. |
| 2 | **`cacheComponents` prerender guard** throws if `Math.random`, `Date.now`, `new Date`, `crypto.randomUUID`, `matchMedia`, `AudioContext`, or `sessionStorage` run during client render. | Medium / high | Architectural rule: these run only in effects/handlers. `useSyncExternalStore` returns a server snapshot of `unset`/initial state. Verified by a throwaway probe that built cleanly with GSAP imported and registered at module scope. |
| 3 | **Flash-safety regressions** as scares evolve. | Medium / high | The same luminance track drives the animation and the proof; Property 7 tests every variant × intensity × mode; the engine clamps opposing keyframes to ≥ 334 ms apart and red fill to ≤ 25% area. |
| 4 | **Audio onset (≤ 50 ms) and quality** with procedural Web Audio. | Medium / medium | Nodes pre-built on unlock; stinger fired on the timeline's first tick; limiter prevents clipping as layers stack; logic tested with a fake context; perceptual quality on the manual checklist. |
| 5 | **Scare onset ≤ 150 ms under 4× CPU throttle.** | Medium / medium | `prepare()` preloads art in idle time; the overlay mounts a lightweight shell first and draws on the next frame; measured in the e2e/manual perf pass. |
| 6 | **Lighthouse a11y ≥ 95 / perf ≥ 85.** | Low / high | Server-rendered shell, token-verified contrast, semantic native controls, no raster images, paused off-screen animation; medians recorded on the manual checklist. |
| 7 | **Tooling descends into `.kiro`/`.claude`/`.agents`** (a stray `.ts` and `.js`/`.cjs` live there) and breaks a gate. | High / medium | tsconfig `include`/`exclude`, ESLint `globalIgnores`, `.prettierignore`, Vitest `exclude`, and scoped Tailwind `@source` all exclude those folders. |
| 8 | **Playwright cannot be installed** in a restricted environment. | Medium / low | Req 20.8 allows a documented manual checklist; `docs/manual-checks.md` covers the same browser-level checks with date/browser/result. |
| 9 | **`experimental.agentFeedback: true`** makes `next dev` write/update an `AGENTS.md` block. | Low / low | Dev-only, never in CI or build; leave the managed block intact and commit `AGENTS.md`; it does not affect gates. |
| 10 | **Exactly-one-answer integrity** of each Challenge. | Low / high | Each rule is deducible from the text; the single-answer deduction (especially Challenge V) is documented; `validateCatalog` enforces one correct option and the lexical/no-folklore checks run in CI. |

## Requirements Traceability Matrix

| Requirement | Design sections |
| --- | --- |
| 1 — Product vision & page structure | Overview; Architecture (rendering/hydration); Components (HorrorLanding, HauntedEntrance); Data Models → Scroll_Gate; Property 10; Challenge Catalog & Brand Copy |
| 2 — Haunted Entrance & sound permission | Components (HauntedEntrance, SoundPermission); Architecture (preference restore); Audio Architecture (gesture rules); Accessibility (focus map); Properties 10, 13; Error Handling (audio) |
| 3 — First Descent | Data Models → Scroll_Gate (programmatic scrolls); Design System → Motion; Property 1, 10; Accessibility (focus map) |
| 4 — Challenge content | Data Models → Challenge/personality types; Challenge Catalog (full text); Properties 10, 11 |
| 5 — Gameplay rules & progression | Data Models → state model, transition table, state diagram; Properties 1, 3, 8, 10; Components (MultipleChoice, ProgressIndicator) |
| 6 — Retry after a wrong answer | Data Models → transition table; Jump-Scare Architecture (lifecycle); Properties 1, 3; Accessibility (focus map) |
| 7 — Jump-scare engine | Jump-Scare Architecture (registry, selection, lifecycle, variants, fallback, flash model); Data Models → scare types; Properties 6, 7, 8, 9 |
| 8 — Photosensitivity & scare safety | Jump-Scare Architecture (flash-safety, reduced motion); Design System → Motion; Properties 7, 9; Accessibility (overlay controls) |
| 9 — Progressive nightmare | Design System → Intensity mapping, Atmosphere, Per-Challenge; Audio Architecture (layers); Properties 4, 9, 14, 16 |
| 10 — Final revelation & replay | Components (FinalReveal, ReplayExperience); Data Models → transition table; Properties 5, 7; Accessibility (focus map) |
| 11 — Exit control | Components (ControlBar, ExitState); Data Models → transition table; Property 1, 5; Accessibility (focus map); Error Handling |
| 12 — Audio | Audio Architecture (graph, API, gesture rules, failures); Data Models → preference model; Properties 12, 13, 14; Error Handling |
| 13 — Design system & visual identity | Design System (tokens + contrast, typography, layout, motion, atmosphere); Properties 15, 16, 17 |
| 14 — Cultural respect & copy | Challenge Catalog & Brand Copy (Tetum entry, fiction notices); Property 18; Testing (lexical scan) |
| 15 — Keyboard & screen-reader accessibility | Accessibility (focus map, live region, inert); Components (MultipleChoice, LiveRegion); Properties 10, 16 |
| 16 — Responsive layout & touch | Responsive & Performance Strategy; Design System → Layout; Components (ControlBar) |
| 17 — Performance | Responsive & Performance Strategy (budgets & measurement); Architecture (layers); Design System → Motion/Atmosphere; File Structure (deps) |
| 18 — Reliability & error handling | Error Handling (boundaries, fallbacks); Jump-Scare Architecture (watchdog, error boundary); Property 5; Testing (e2e console) |
| 19 — Code architecture | Architecture (layer model); Data Models (pure reducer, catalog-driven N); File Structure; Properties 2, 10, 11; Testing (import-graph) |
| 20 — Testing & quality gates | Testing Strategy; Correctness Properties (1–18); Kiro Configuration (scripts, check) |
| 21 — Kiro project configuration | Kiro Configuration (steering, hooks JSON, scripts, skills) |

## Open question for the user

One decision is worth confirming before implementation, though the design proceeds without it: the Tetum name gloss ("mate" ≈ dead/death, "klamar" ≈ soul/spirit) ships flagged `unverified` with a visible pending-verification note (Req 14.2–14.4). If you can provide native-speaker confirmation, the flag flips to `verified-by-native-speaker` and the note is removed; otherwise it stays `unverified`, which fully satisfies the requirement.
