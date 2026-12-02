---
inclusion: always
---

# Product Vision

MATEKLAMAR is a single-page cinematic horror experience on route `/`, built for Kiroween 2026 (primary: Best Costume, secondary: Best Demo). It should read as a psychological-horror film. It is not a quiz app, blog, folklore encyclopedia, portfolio, or dashboard, so never reach for those patterns.

## The Run

1. **Haunted Entrance.** Wordmark, tagline, content warning, and fiction notice. The Visitor picks ENABLE SOUND or CONTINUE WITHOUT SOUND, then activates START YOUR NIGHTMARE.
2. **First Descent.** One programmatic scroll down to the first Challenge.
3. **Challenges.** A fixed sequence of 4 to 5 original, fictional multiple-choice Challenges. Each one states its own rule (RULE I to V), so the correct answer can be deduced from the text and a scare feels earned.
   - A correct answer unlocks the next section.
   - A wrong answer plays one jump scare, then a retry control returns the Visitor to the same Challenge.
4. **Final Revelation.** Survival copy, the fiction notice, and a replay control that starts a new Run.

An Exit control in the Control_Bar ends the horror from any active phase and shows a calm, silent exit screen with a return control.

## Priorities, in order

When two goals conflict, the higher one wins.

1. Distinctive, premium horror identity.
2. Memorable, reliable interaction: deterministic gameplay and scares that never misfire.
3. Varied jump scares built only from original inline SVG and canvas art, flash-safe at every intensity.
4. Smooth scrolling and cinematic transitions at 60 fps that respect reduced motion.
5. Accessibility to WCAG 2.2 AA and responsive layout from 320 to 2560 px.
6. Proven correctness through a pure gameplay core and property-based tests.

## Product rules

- **Scroll_Gate.** Content beyond the current unsolved Challenge is never rendered. The Visitor cannot scroll to, tab to, or read it until the Challenge is solved. This keeps the descent honest and the answers unspoilable.
- **Scares come only from wrong answers.** Load, scroll, correct answers, mute, and exit never scare. A scare that fires at any other time breaks trust in the rules.
- **Sound is opt-in.** No sound plays before the Visitor enables it with a gesture, and every outcome is also shown visually, so sound is never required to understand state.
- **Automatic scrolling happens only in response to an explicit Visitor action**: START (to the descent) and replay (to the first Challenge).
- **The URL stays `/` for the whole Run.** There is no navigation and no `<a>` link.

## Cultural respect

The name draws on Tetum, the language of Timor-Leste ("mate" ≈ dead/death, "klamar" ≈ soul/spirit). The gloss ships flagged `unverified` with a visible note that the translation is pending native-speaker verification.

- Timor-Leste identity appears only in branding: the MATEKLAMAR name and its stated meaning, the ochre palette accent, and tais-inspired geometric motifs.
- Challenge text, questions, answers, and scare art contain no Tetum words, no real Timorese folklore figures, spirits, rituals, places of worship, or sacred practice. The horror is invented so it never misrepresents real beliefs.
- The fiction notice appears in the entrance (before START) and in the final revelation.
- All Visitor-visible text is English. Tetum appears only in Tetum entries in the Brand_Copy_Module, each next to its English meaning.

## Where content lives

- Challenge text: `lib/content/challenges` (the Challenge_Catalog).
- Every other Visitor-visible string: `lib/content/copy` (the Brand_Copy_Module).
- Components never inline copy, so wording can change in one place and cultural rules can be checked by test.
