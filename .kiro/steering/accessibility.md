---
inclusion: fileMatch
fileMatchPattern: ["components/**/*.tsx", "app/**/*.tsx"]
---

# Accessibility

A Visitor must be able to complete a full Run, from START to replay, with only a keyboard and with a screen reader. The target is WCAG 2.2 AA and a Lighthouse accessibility score of at least 95. A horror theme is no excuse for hostile controls; the dread comes from the content, never from fighting the interface.

## Controls

- Every control is a native `<button>`: reachable with Tab and Shift+Tab, activated with Enter or Space. Native elements give correct semantics and keyboard behavior for free.
- Answer_Options form one group whose accessible name includes the question. Each option is a native button and its own Tab stop.
- Correct and incorrect markers show text plus an icon, never color alone.
- Icon-only controls (Mute, Exit) have a non-empty accessible name that describes the action. The Mute name also states the current sound state ("Mute sound (sound is on)"). Do not add `aria-pressed` to Mute, because the name already carries the state.
- The wordmark is the only `<h1>`.
- Escape also activates the retry control in the scare overlay.

## Focus

- The focus ring is `--color-blood`, 2 px solid with a 2 px offset. It reaches at least 3:1 against adjacent colors in every personality and at every intensity.
- The controller moves focus on every phase change, so focus never falls to `document.body`. If the focused element is about to be removed or made `inert`, move focus to the new target first.

| Moment | Focus target |
| --- | --- |
| Load (`entrance`, preference `unset`) | ENABLE SOUND |
| Sound chosen | START YOUR NIGHTMARE, within 600 ms |
| `descent` begins | stays on START |
| Challenge unlocked | the new section heading (`tabindex="-1"`), with no scroll |
| Scare overlay opens | the overlay container (`role="dialog"`, `aria-modal`) |
| Retry control appears | the retry control |
| Retry activated | first Answer_Option of the same Challenge, within 100 ms |
| `complete` | the Final_Reveal heading |
| `exited` | the exit screen's return control |
| Return to entrance | START (preference kept) |
| Replay | the first Challenge heading |

## Hiding content

- Locked sections are not rendered (the Scroll_Gate), so they are absent from the DOM, the accessibility tree, and the Tab order. Never hide them with CSS alone.
- While the scare overlay is open, set everything outside the overlay and the Control_Bar to `inert`, and cycle Tab only among the overlay and the Control_Bar. Exit must stay reachable during a scare.
- Atmosphere layers and all scare art are `aria-hidden` with no focusable children.

## Live region

One `LiveRegion` component holds a `polite` region (answers, progress) and an `assertive` region (scare onset, exit). All messages come from `lib/content/copy`.

- Correct answer: `live.correct`, including "solved X of N".
- Wrong answer: announce exactly once per scare that a scare is playing and a retry follows. Never describe the imagery.
- Completion: `live.complete`. Exit: `live.exited`. Audio failure: `live.soundUnavailable`, once.
- Every outcome is also shown visually, so sound and announcements are never the only channel.

## Contrast and text

- Text is at least 4.5:1 against its background and the scrim at every intensity. Non-text graphics and icons are at least 3:1. Use the tokens in `design-system.md`, which are verified by test.
- Body text is at least 16 px, utility labels at least 14 px, and line length is capped at 66ch.

## Motion and flash safety

- Honor `prefers-reduced-motion: reduce` with `gsap.matchMedia()`. Reduced motion swaps zoom, shake, glitch, and fast movement for static or opacity-only reveals, and turns programmatic scrolls into instant jumps. A mid-session change applies to the next animation.
- Every scare shows at most 3 flashes in any 1-second window, and saturated red covers at most 25% of the viewport, in both motion modes. This protects Visitors with photosensitive epilepsy and is not negotiable for any scare.
- The entrance shows a content warning (sudden jump scares, intense but non-flashing imagery, sound) before START.

## Touch and layout

- Touch targets are at least 44×44 px with at least 8 px gaps.
- Every interaction works with tap and single-finger vertical scroll. Nothing depends on hover, right-click, or multi-finger gestures.
- No horizontal scroll from 320 to 2560 px. The fixed Control_Bar stays inside safe-area insets and never covers the retry control or centered controls.
