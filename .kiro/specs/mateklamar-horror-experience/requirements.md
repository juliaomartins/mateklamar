# Requirements Document

## Introduction

MATEKLAMAR is a single-page, vertically scrolling, cinematic interactive horror experience built for Kiroween 2026 (primary category: Best Costume; secondary category: Best Demo). A Visitor enters a haunted landing screen, chooses whether to enable sound, deliberately starts the nightmare, and descends through a sequence of original fictional horror Challenges. Each Challenge is a multiple-choice question. A correct answer unlocks the next section. A wrong answer triggers a cinematic jump scare, after which the Visitor retries the same Challenge. Completing every Challenge unlocks a final revelation and an optional replay.

The product is not a blog, folklore encyclopedia, conventional quiz app, multi-page site, portfolio, or dashboard. Priorities, in order: distinctive horror aesthetics, memorable interaction, technically impressive and varied jump scares, smooth scrolling and cinematic transitions, excellent UI/UX, reliability, responsive quality, and demo potential. Every visual and audio effect must serve the experience.

The name MATEKLAMAR draws on Tetum, the language of Timor-Leste ("mate" ≈ dead/death, "klamar" ≈ soul/spirit; translation pending native-speaker verification). Timor-Leste identity appears through branding only. All horror scenarios are explicitly fictional.

### Fixed engineering constraints

These decisions were made before the requirements phase and bind the design:

1. The existing stack is kept: Next.js 16.4.6 App Router, React 19.3.0, TypeScript 5 in strict mode, Tailwind CSS 4.3.3 through the `@tailwindcss/turbopack` loader, with `cacheComponents` and `partialPrefetching` enabled. The Experience is a single route `/` rendered as one vertically scrolling page.
2. GSAP (core, ScrollTrigger, and `@gsap/react` `useGSAP`) is the only animation engine. Framer Motion and other animation libraries are excluded. Lucide icons are permitted for control icons.
3. Content beyond the current unsolved Challenge is unreachable and unreadable (unrendered, or hidden and `inert`) until the Challenge is solved. Automatic scrolling happens only in direct response to an explicit Visitor action.
4. A single centralized Audio_Manager owns all sound. Procedurally synthesized Web Audio sound is acceptable so the Experience does not depend on downloaded audio assets.
5. Scare visuals and sounds are original or properly licensed. The design phase selects the rendering technique (SVG, canvas, or CSS).
6. English is the primary language. Any Tetum copy is centralized and flagged for native-speaker verification.
7. Unit and property-based tests are expected (likely Vitest, React Testing Library, and fast-check). The design phase decides between automated end-to-end browser tests and a documented manual checklist for browser-level checks.

## Glossary

- **Experience**: The MATEKLAMAR single-page web application served at route `/`.
- **Visitor**: A person using the Experience in a web browser.
- **Entrance_Section**: Section 01, "Haunted Entrance", the full-viewport landing section containing the wordmark, the Content_Warning, the sound choice, and the start control.
- **Descent_Section**: Section 02, "First Descent", the transitional section shown after the Visitor starts the nightmare.
- **Challenge**: One fictional horror scenario consisting of a title, atmospheric scenario text, a question, between 3 and 4 Answer_Options, exactly one correct Answer_Option, and a Challenge_Personality.
- **Answer_Option**: One selectable answer within a Challenge.
- **Challenge_Section**: The on-page section that presents one Challenge.
- **Challenge_Catalog**: The single typed data module that defines every Challenge and its content.
- **Challenge_Personality**: The per-Challenge set of atmosphere parameters (palette shift, typography distortion, ambient sound layer, transition style) that gives each Challenge a distinct mood.
- **Final_Reveal_Section**: Section 06, "Final Revelation", the last section on the page, shown after every Challenge is solved. Section numbers follow the creative brief: Section 03 is the whole Challenge sequence (one Challenge_Section per Challenge), and Sections 04 (jump-scare engine) and 05 (progressive nightmare) describe cross-cutting systems rather than page positions.
- **Game_State_Machine**: The UI-independent gameplay logic module that holds the current Phase, current Challenge index, solved Challenges, attempt counts, and scare history, and that computes every state transition.
- **Phase**: One discrete state of the Game_State_Machine. The Phases are `entrance`, `descent`, `challenge`, `scaring`, `complete`, and `exited`.
- **Scroll_Gate**: The mechanism that keeps sections after the current unsolved Challenge unrendered, or hidden and `inert`, until that Challenge is solved.
- **Scare_Engine**: The reusable module that selects a Scare_Variant and orchestrates a jump scare's visual and audio playback.
- **Scare_Overlay**: The modal full-viewport layer in which a jump scare is rendered.
- **Scare_Variant**: One distinct jump-scare presentation registered with the Scare_Engine.
- **Scare_Asset**: Any image, vector, canvas routine, or sound used by a Scare_Variant.
- **Usable_Scare_Variant**: A Scare_Variant whose Scare_Assets have all loaded successfully and that has not thrown a rendering error in the current Run.
- **Audio_Manager**: The single centralized module that creates, plays, layers, mutes, and disposes of every sound in the Experience.
- **Sound_Preference**: The Visitor's sound choice, with values `enabled`, `disabled`, or `unset`.
- **User_Gesture**: A click, tap, or keyboard activation performed by the Visitor that browsers accept as permission to start audio.
- **Control_Bar**: The persistent set of controls containing the Mute_Control and the Exit_Control.
- **Mute_Control**: The control that toggles sound on and off.
- **Exit_Control**: The control that immediately ends the horror sequence and returns the Visitor to a calm state without navigating away from the page.
- **Progress_Indicator**: The visual element showing how many Challenges are solved out of the total.
- **Scroll_Indicator**: The visual cue in the Descent_Section and between unlocked sections that invites the Visitor to keep scrolling.
- **Intensity_Level**: An integer from 0 to N, where N is the number of Challenges, equal to the number of Challenges solved in the current run. The Intensity_Level drives the progressive darkening of the atmosphere.
- **Reduced_Motion_Mode**: The mode active when the operating system reports `prefers-reduced-motion: reduce`.
- **Content_Warning**: The notice in the Entrance_Section warning of sudden scares, flashing-free but intense imagery, and sound.
- **Fiction_Notice**: The visible statement that all scenarios are fictional and do not represent real Timorese folklore or sacred practice.
- **Brand_Copy_Module**: The single module that holds all Visitor-visible display copy other than Challenge content, including every Tetum_Entry, with a verification flag on each Tetum_Entry.
- **Tetum_Entry**: A Brand_Copy_Module entry that presents one or more Tetum words together with their English meaning. The project name MATEKLAMAR is a proper noun and is not itself a Tetum_Entry.
- **Design_Tokens**: The centralized definitions of color, typography, spacing, motion timing, and layering used by every component.
- **Live_Region**: An ARIA live region through which the Experience announces status changes to screen readers.
- **Flash**: A pair of opposing changes in relative luminance of 10% or more of the maximum luminance, as defined by WCAG 2.2.
- **Quality_Gates**: The commands that must pass before the Experience is considered complete: TypeScript type check, ESLint, unit and property-based tests, and the Next.js production build.
- **Kiro_Configuration**: The steering documents in `.kiro/steering` and the hook definitions in `.kiro/hooks` for this project.
- **Run**: One pass through the Experience from starting the nightmare to either completion, exit, or replay.

## Requirements

### Requirement 1: Product vision and page structure

**User Story:** As a Kiroween judge, I want a single cinematic horror page with a distinct identity, so that the submission is memorable and clearly different from a conventional quiz or website.

#### Acceptance Criteria

1. THE Experience SHALL render all content on the single route `/` as one vertically scrolling document, with no horizontal page scrolling at viewport widths from 320 px to 2560 px.
2. THE Experience SHALL present sections in this top-to-bottom order, each exactly once: Entrance_Section, Descent_Section, one Challenge_Section for each Challenge in the Challenge_Catalog in Challenge_Catalog order, and Final_Reveal_Section.
3. WHEN the Experience finishes its initial load, THE Experience SHALL display the tagline "You can scroll. But can you survive?" verbatim in the Entrance_Section, fully visible within the initial viewport without scrolling.
4. WHEN the Experience finishes its initial load, THE Experience SHALL display the supporting line "Some things should never be awakened." verbatim in the Entrance_Section, fully visible within the initial viewport without scrolling.
5. THE Experience SHALL set a document title that contains the word "MATEKLAMAR" and a meta description of 50 to 160 characters that contains the word "MATEKLAMAR", and neither the title nor the description SHALL contain the text "Create Next App".
6. THE Experience SHALL contain zero links or controls that navigate the Visitor to another route or origin during a Run, and the URL path SHALL remain `/` from the start of a Run until the Run ends by completion, exit, or replay.
7. THE Experience SHALL contain zero non-functional buttons in the production build, where a button is functional only if activating it produces an observable change in Phase, visible content, sound state, scroll position, or keyboard focus.
8. THE Experience SHALL contain zero placeholder text (including "Lorem ipsum", "TODO", and the default Next.js starter copy) and zero placeholder images (including the default Next.js and Vercel logos) in the production build.
9. THE Experience SHALL display the MATEKLAMAR wordmark in the Entrance_Section as the page's only level-1 heading.

### Requirement 2: Haunted Entrance and sound permission

**User Story:** As a Visitor, I want a haunting entrance that asks before playing sound, so that I control what I hear and start the nightmare on my own terms.

#### Acceptance Criteria

1. WHEN the Experience finishes initial load, THE Entrance_Section SHALL occupy at least 100% of the dynamic viewport height at viewport widths from 320 px to 2560 px.
2. THE Entrance_Section SHALL display the MATEKLAMAR wordmark and the copy lines "YOU HAVE ENTERED MATEKLAMAR.", "Something is waiting below.", and "Do you dare to continue?", with all copy sourced from the Brand_Copy_Module.
3. WHILE Reduced_Motion_Mode is inactive, THE Entrance_Section SHALL display an atmospheric background containing a fog layer, a particle layer, and a shadow layer, each in continuous motion, and producing zero Flashes.
4. WHEN the Experience finishes initial load, THE Entrance_Section SHALL display the Content_Warning and the Fiction_Notice in the same viewport as the two sound choices, without requiring the Visitor to scroll and before any sound choice is made.
5. WHILE the Sound_Preference is `unset`, THE Entrance_Section SHALL display exactly two sound choices labeled "ENABLE SOUND" and "CONTINUE WITHOUT SOUND", each activatable by click, tap, Enter key, and Space key.
6. WHEN the Visitor activates "ENABLE SOUND", THE Experience SHALL set the Sound_Preference to `enabled`, and THE Audio_Manager SHALL create and resume its audio context within the handler of that same User_Gesture.
7. WHEN the Visitor activates "CONTINUE WITHOUT SOUND", THE Experience SHALL set the Sound_Preference to `disabled` and THE Audio_Manager SHALL produce no audible output.
8. WHEN the Sound_Preference changes from `unset` to `enabled` or `disabled`, THE Entrance_Section SHALL remove both sound choices, reveal a control labeled "START YOUR NIGHTMARE" within 600 ms, and move keyboard focus to that control.
9. WHILE the Sound_Preference is `unset`, THE Entrance_Section SHALL keep the "START YOUR NIGHTMARE" control unrendered.
10. WHEN the Visitor activates "START YOUR NIGHTMARE" while the Game_State_Machine is in the `entrance` Phase, THE Game_State_Machine SHALL transition to the `descent` Phase exactly once and SHALL ignore any further activation of that control.
11. WHILE the Game_State_Machine is in the `entrance` Phase, THE Scroll_Gate SHALL keep the Descent_Section and every later section unrendered, or hidden and `inert`, so that the Visitor cannot scroll, tab, or use a screen reader to reach content below the Entrance_Section.
12. WHILE the Sound_Preference is `unset`, THE Audio_Manager SHALL produce no audible output.
13. IF the Audio_Manager fails to start audio playback after the Visitor activates "ENABLE SOUND", THEN THE Experience SHALL handle the failure as defined in Requirement 12, criterion 12, making a single Live_Region announcement, and SHALL still reveal the "START YOUR NIGHTMARE" control.
14. WHILE Reduced_Motion_Mode is active, THE Entrance_Section SHALL display the fog, particle, and shadow layers as a static composition with no continuous motion.

### Requirement 3: First Descent

**User Story:** As a Visitor, I want a cinematic descent after starting, so that I feel pulled into the nightmare before the first Challenge.

#### Acceptance Criteria

1. WHILE Reduced_Motion_Mode is inactive, WHEN the Game_State_Machine enters the `descent` Phase, THE Experience SHALL play a cinematic transition from the Entrance_Section to the Descent_Section that starts within 100 ms of the Phase change and lasts between 800 ms and 2000 ms, using motion timing values defined in the Design_Tokens.
2. THE Descent_Section SHALL display the copy lines "You are not alone." and "Keep scrolling. Whatever happens, do not look away.", sourced from the Brand_Copy_Module, with both lines fully visible no later than the end of the descent transition.
3. WHILE the Game_State_Machine is in the `descent` Phase, THE Descent_Section SHALL display the Scroll_Indicator, and THE Experience SHALL hide the Scroll_Indicator within 300 ms after the top edge of the first Challenge_Section reaches the vertical midpoint of the viewport.
4. WHEN the Visitor activates "START YOUR NIGHTMARE", THE Experience SHALL begin scrolling the Descent_Section into view within 100 ms of that activation and SHALL complete the scroll within 2000 ms, as the direct result of that activation.
5. WHILE the Game_State_Machine is in the `descent` Phase, THE Experience SHALL perform zero automatic scroll movements other than the single scroll defined in criterion 4.
6. WHEN the top edge of the first Challenge_Section reaches the vertical midpoint of the viewport for the first time in the current Run, THE Game_State_Machine SHALL transition from the `descent` Phase to the `challenge` Phase with the current Challenge index set to 0, the solved Challenge count set to 0, and the Intensity_Level set to 0.
7. WHILE the Game_State_Machine is in the `descent` Phase, THE Scroll_Gate SHALL keep the first Challenge_Section rendered and reachable by scrolling, and SHALL keep every section after the first Challenge_Section unrendered, or hidden and `inert`.
8. WHILE Reduced_Motion_Mode is active, THE Experience SHALL replace the cinematic descent transition with an opacity-only transition lasting no more than 200 ms and SHALL perform the scroll in criterion 4 as an instant jump with no animated scrolling.
9. IF the Visitor activates "START YOUR NIGHTMARE" again, or presses keyboard or pointer input that would trigger a scroll, while the descent transition is still playing, THEN THE Experience SHALL keep playing the current transition without restarting it, SHALL start no second transition or automatic scroll, and SHALL leave the Game_State_Machine in the `descent` Phase.

### Requirement 4: Challenge content

**User Story:** As a Visitor, I want each Challenge to be an original, atmospheric scenario, so that every step feels like a new scene in a horror film.

#### Acceptance Criteria

1. THE Challenge_Catalog SHALL define between 4 and 5 Challenges, inclusive.
2. THE Challenge_Catalog SHALL define between 3 and 4 Answer_Options, inclusive, for each Challenge.
3. THE Challenge_Catalog SHALL define exactly one correct Answer_Option for each Challenge.
4. THE Challenge_Catalog SHALL assign each Challenge a non-empty identifier that is unique across the Challenge_Catalog, a non-empty title, non-empty scenario text, a non-empty question, and a Challenge_Personality.
5. THE Challenge_Catalog SHALL assign each Challenge a Challenge_Personality that differs from every other Challenge's Challenge_Personality in at least two of these parameters: palette shift, typography distortion, ambient sound layer, transition style.
6. THE Challenge_Catalog SHALL contain only original fictional scenarios, such as "The Forbidden Door", "The Whispering Room", "The Unknown Visitor", "The Last Warning", and "The Final Choice", and no Challenge title, scenario text, question, or Answer_Option SHALL name a real person, a real Timorese folklore figure, or a real Timorese sacred practice.
7. THE Challenge_Section SHALL display scenario text, the question, and Answer_Option labels in the body typeface defined in the Design_Tokens at a minimum computed font size of 16 CSS px, and SHALL apply the Challenge_Personality typography distortion only to the Challenge title.
8. IF the Challenge_Catalog fails validation for Challenge count, Answer_Option count, identifier uniqueness, exactly one correct Answer_Option per Challenge, text length limits, Answer_Option uniqueness, or Challenge_Personality distinctness, THEN THE test suite SHALL fail with a message identifying the invalid Challenge by identifier and naming the rule that failed.
9. THE Challenge_Catalog SHALL limit each Challenge title to 1–60 characters, each scenario text to 1–600 characters, each question to 1–200 characters, and each Answer_Option label to 1–120 characters.
10. THE Challenge_Catalog SHALL give each Answer_Option within a Challenge an identifier and a label that are unique within that Challenge.
11. THE Challenge_Catalog SHALL define a fixed Challenge order, and THE Experience SHALL present Challenges in that order in every Run.

### Requirement 5: Gameplay rules and progression

**User Story:** As a Visitor, I want correct answers to unlock the next scene and wrong answers to punish me, so that each choice feels consequential.

#### Acceptance Criteria

1. WHILE the Game_State_Machine is in the `challenge` Phase, WHEN the Visitor selects an Answer_Option in the current Challenge, THE Challenge_Section SHALL, within 100 ms of the selection, display on the selected Answer_Option a marker that identifies it as correct or incorrect through a text label or icon in addition to any color change.
2. WHILE the Game_State_Machine is in the `challenge` Phase, WHEN the Visitor selects the correct Answer_Option of the current Challenge, THE Game_State_Machine SHALL add that Challenge to the solved Challenges, increment the current Challenge index by exactly 1, and increment the Intensity_Level by exactly 1.
3. WHILE the Game_State_Machine is in the `challenge` Phase, WHEN the Visitor selects the correct Answer_Option of the current Challenge and that Challenge is not the last Challenge, THE Game_State_Machine SHALL remain in the `challenge` Phase.
4. WHILE the Game_State_Machine is in the `challenge` Phase, WHEN the Visitor selects the correct Answer_Option of the current Challenge, THE Scroll_Gate SHALL, within 300 ms of the selection, render the next section (the next Challenge_Section, or the Final_Reveal_Section after the last Challenge) without the `inert` attribute and without hiding it from assistive technology.
5. WHILE the Game_State_Machine is in the `challenge` Phase, WHEN the Visitor selects an incorrect Answer_Option of the current Challenge, THE Game_State_Machine SHALL transition to the `scaring` Phase, keep the current Challenge index unchanged, keep the solved Challenges unchanged, and keep the Intensity_Level unchanged.
6. WHILE the Game_State_Machine is in the `scaring` Phase, THE Challenge_Section SHALL ignore every Answer_Option selection, so that the selection produces no feedback marker, no state transition, and no additional jump scare.
7. WHEN the Visitor selects an Answer_Option of a Challenge that is already solved, THE Game_State_Machine SHALL return its state unchanged, and THE Challenge_Section SHALL keep the original correct-answer marker displayed.
8. WHILE a Challenge is unsolved, THE Scroll_Gate SHALL keep every later Challenge_Section and the Final_Reveal_Section unrendered, or hidden and `inert`, so that their text cannot be read, focused, or reached by scrolling, keyboard navigation, or assistive technology.
9. THE Game_State_Machine SHALL keep the number of solved Challenges equal to the current Challenge index after every state transition.
10. THE Game_State_Machine SHALL compute every transition as a pure function of the current state and an event, returning the same resulting state for the same input state and event, with zero dependence on React, the DOM, or audio APIs.
11. IF the Game_State_Machine receives an event that is invalid for the current Phase, including an answer event while in the `entrance`, `scaring`, `complete`, or `exited` Phase, an answer event referencing a Challenge index other than the current Challenge index, or an answer event referencing an Answer_Option that does not exist in the current Challenge, THEN THE Game_State_Machine SHALL return the current state unchanged.
12. WHILE the Game_State_Machine is in the `descent`, `challenge`, `scaring`, or `complete` Phase, THE Progress_Indicator SHALL display the number of solved Challenges (0 to N) and the total number of Challenges N from the Challenge_Catalog, and SHALL update within 300 ms of every change in the number of solved Challenges.
13. WHEN the Visitor solves the last Challenge, THE Game_State_Machine SHALL transition to the `complete` Phase with the number of solved Challenges and the Intensity_Level both equal to N.
14. IF the Visitor selects an Answer_Option of the first Challenge while the Game_State_Machine is in the `descent` Phase, THEN THE Game_State_Machine SHALL transition to the `challenge` Phase with the current Challenge index set to 0 and SHALL then process the selection as defined in criteria 1 through 5.

### Requirement 6: Retry after a wrong answer

**User Story:** As a Visitor, I want a clear way back to the same Challenge after a scare, so that I can try again without losing progress.

#### Acceptance Criteria

1. WHEN the main scare sequence of the active Scare_Variant ends (per Requirement 7, criterion 4, or Requirement 8, criterion 3 while Reduced_Motion_Mode is active), THE Scare_Overlay SHALL display, within 100 ms, a single visible retry control whose label is a 1-to-4-word action phrase (for example "Try again") taken from the Brand_Copy_Module, and SHALL move keyboard focus to that retry control.
2. WHEN the Visitor activates the retry control with a click, a tap, the Enter key, or the Space key, THE Game_State_Machine SHALL transition from the `scaring` Phase to the `challenge` Phase with the same Challenge index as before the scare.
3. WHEN the Visitor activates the retry control, THE Challenge_Section SHALL remove the previous incorrect selection marker from every Answer_Option, render every Answer_Option of the same Challenge in its unselected state, and accept a new selection.
4. WHEN the Visitor activates the retry control, THE Game_State_Machine SHALL leave the set of solved Challenges and the current Intensity_Level unchanged from their values immediately before the scare, and THE Experience SHALL keep the Sound_Preference at its current value, including any change the Visitor made with the Mute_Control during the scare.
5. WHEN the Visitor activates the retry control, THE Game_State_Machine SHALL increment the attempt count of the current Challenge by exactly 1 and leave the attempt counts of every other Challenge unchanged.
6. WHEN the Visitor presses the Escape key while the retry control is displayed, THE Experience SHALL perform the same action as activating the retry control, including the Phase transition, selection reset, and attempt-count increment defined in criteria 2, 3, and 5.
7. WHEN the Visitor activates the retry control, THE Scare_Overlay SHALL close within 500 ms and THE Audio_Manager SHALL stop every sound belonging to the jump scare within the same 500 ms, while the current Challenge_Section remains in the viewport and the Scroll_Gate keeps every section after the current Challenge unreachable.
8. IF the Visitor activates the retry control or presses the Escape key more than once before the Scare_Overlay has closed, THEN THE Game_State_Machine SHALL process only the first activation, so the attempt count increases by exactly 1 and no additional Phase transition occurs.
9. WHILE the main scare sequence is still playing and the retry control is not yet displayed, THE Experience SHALL ignore Escape key presses, so that Escape neither triggers a retry nor changes the Phase, while the Exit_Control and the Mute_Control remain operable as defined in Requirement 8, criterion 5.

### Requirement 7: Jump-scare engine

**User Story:** As a Visitor, I want varied, cinematic jump scares that never misfire, so that each mistake is genuinely startling and the experience stays reliable.

#### Acceptance Criteria

1. THE Scare_Engine SHALL register at least 5 distinct Scare_Variants: a full-screen supernatural face, a glitch sequence revealing a creature silhouette, a rapid camera-like zoom, a blackout followed by a disturbing reveal, and an entity appearance accompanied by a short horror sound.
2. WHEN the Game_State_Machine enters the `scaring` Phase, THE Scare_Engine SHALL select one Scare_Variant with uniform probability from the Usable_Scare_Variants other than the Scare_Variant played immediately before in the current Run. The previously played Scare_Variant is eligible again only when it is the sole Usable_Scare_Variant.
3. WHEN the Game_State_Machine enters the `scaring` Phase, THE Scare_Overlay SHALL begin rendering the selected Scare_Variant within 150 ms of the Visitor's incorrect Answer_Option selection.
4. WHILE Reduced_Motion_Mode is inactive, THE Scare_Engine SHALL play the main scare sequence of each Scare_Variant for at least 1200 ms and at most 3000 ms, measured from the start of Scare_Overlay rendering, before the retry control appears. WHILE Reduced_Motion_Mode is active, the main scare sequence is the reveal defined in Requirement 8, criterion 3.
5. WHILE the Scare_Overlay is active, THE Scare_Engine SHALL ignore every additional scare trigger, so that no second Scare_Variant starts and the selection history and attempt counts do not change.
6. THE Scare_Engine SHALL trigger a jump scare only in response to an incorrect Answer_Option selection. A correct Answer_Option selection, page load, scrolling, Mute_Control activation, and Exit_Control activation SHALL NOT trigger a jump scare.
7. THE Scare_Engine SHALL accept a random-number source as an injectable dependency, so that a given sequence of random values always produces the same sequence of selected Scare_Variants under test.
8. WHEN the Experience finishes initial load, THE Scare_Engine SHALL start preloading every Scare_Asset and SHALL treat any Scare_Asset not loaded within 10 seconds as failed. IF a scare is triggered while a Scare_Variant's Scare_Assets are still loading, THEN THE Scare_Engine SHALL treat that Scare_Variant as ineligible for that scare, so that preloading never delays gameplay or scare onset.
9. IF one or more Scare_Assets fail to load, THEN THE Scare_Engine SHALL treat every Scare_Variant that depends on a failed Scare_Asset as not usable for the rest of the Run and SHALL select only from Usable_Scare_Variants.
10. THE Scare_Overlay SHALL present jump scares inside the page, with zero use of `window.alert`, `window.confirm`, or `window.prompt`.
11. WHEN the Scare_Overlay closes, whether through the retry control or the Exit_Control, THE Scare_Engine SHALL release every timer, animation timeline, and audio node created for that scare within 100 ms.
12. IF no Usable_Scare_Variant exists when a scare is triggered, THEN THE Scare_Engine SHALL play a fallback scare that depends on no preloaded Scare_Asset, lasts as long as a main scare sequence in the current mode (Requirement 7, criterion 4, or Requirement 8, criterion 3), and ends with the retry control, so that the Game_State_Machine still moves from `scaring` back to `challenge`.
13. WHILE the Sound_Preference is `disabled` or the Mute_Control is set to muted, THE Scare_Engine SHALL play the visual part of the selected Scare_Variant with the same timing and SHALL request zero sound playback from the Audio_Manager.
14. THE Scare_Engine SHALL render every Scare_Variant, and the fallback scare defined in criterion 12, with no more than 3 Flashes in any 1-second period.

### Requirement 8: Photosensitivity and scare safety

**User Story:** As a Visitor with photosensitivity or motion sensitivity, I want scares that are intense but safe, so that I can enjoy the experience without physical harm.

#### Acceptance Criteria

1. THE Experience SHALL produce no more than 3 Flashes in any 1-second period, measured across the whole viewport, including the Scare_Overlay, section transitions, and Challenge_Personality effects.
2. THE Experience SHALL limit the combined area of all simultaneously visible regions undergoing a Flash that involves saturated red to no more than 25% of the viewport area, where saturated red is any color whose red channel value divided by the sum of its red, green, and blue channel values is 0.8 or greater, as defined by WCAG 2.2.
3. WHILE Reduced_Motion_Mode is active, WHEN a jump scare is triggered, THE Scare_Engine SHALL replace each Scare_Variant's zoom, shake, glitch, and rapid movement with a static or opacity-only reveal of the same imagery lasting between 300 ms and 1000 ms, with zero changes to the position, scale, or rotation of any Scare_Asset during the reveal.
4. WHILE Reduced_Motion_Mode is active, THE Experience SHALL replace parallax and scroll-linked movement with opacity-only transitions, with zero scroll-driven changes to the position, scale, or rotation of any element.
5. WHILE the Scare_Overlay is active, THE Experience SHALL keep the Exit_Control and the Mute_Control visible above the Scare_Overlay, reachable by keyboard Tab navigation, and operable by pointer, touch, and keyboard activation.
6. WHILE the Scare_Overlay is active, WHEN the Visitor activates the Mute_Control, THE Audio_Manager SHALL silence all sound within 100 ms.
7. WHILE the Scare_Overlay is active, WHEN the Visitor activates the Exit_Control, THE Scare_Engine SHALL stop the active Scare_Variant and remove the Scare_Overlay within 200 ms.
8. THE Experience SHALL keep the browser in its current display mode, making zero requests for fullscreen, pointer lock, or device vibration.
9. WHEN the operating system's `prefers-reduced-motion` setting changes during a session, THE Experience SHALL apply the new Reduced_Motion_Mode state to the next jump scare and the next transition that starts after the change, without a page reload.

### Requirement 9: Progressive nightmare

**User Story:** As a Visitor, I want the environment to grow darker and stranger as I progress, so that the tension builds toward the finale.

#### Acceptance Criteria

1. WHEN the Visitor solves a Challenge, THE Game_State_Machine SHALL increase the Intensity_Level by exactly 1, up to a maximum value equal to the number of Challenges in the Challenge_Catalog.
2. WHILE a Run is in progress, THE Game_State_Machine SHALL keep the Intensity_Level non-decreasing, leaving it unchanged when the Visitor selects a wrong Answer_Option, when a jump scare plays, and when the Visitor retries a Challenge.
3. WHEN the Intensity_Level increases, THE Experience SHALL, within 2000 milliseconds, set the background relative luminance strictly lower, the display-heading typography distortion amount strictly higher, and the fog and particle density strictly higher than the values defined in the Design_Tokens for the previous Intensity_Level.
4. WHERE the Sound_Preference is `enabled`, WHEN the Intensity_Level increases, THE Audio_Manager SHALL either start at least one suspense sound layer that was not playing at the previous Intensity_Level or raise the gain of at least one playing suspense sound layer above its gain at the previous Intensity_Level.
5. WHEN a Challenge_Section becomes reachable through the Scroll_Gate, THE Experience SHALL apply that Challenge's Challenge_Personality to the section's palette, display-heading typography distortion, ambient sound layer, and entrance transition, with the distinctness between Challenge_Personalities defined in Requirement 4, criterion 5.
6. THE Experience SHALL keep scenario text, questions, Answer_Options, Progress_Indicator text, and Control_Bar controls at a contrast ratio of at least 4.5:1 against their background at every Intensity_Level from 0 to the maximum, including while fog and particle effects are rendered behind them.
7. THE Experience SHALL apply typography distortion only to display headings, rendering scenario text, questions, Answer_Options, and controls without any distortion-related transform, blur, skew, or per-letter displacement.
8. WHEN a new Run starts through replay, THE Game_State_Machine SHALL reset the Intensity_Level to 0, and THE Experience SHALL restore the background luminance, typography distortion, fog and particle density, and suspense sound layers to their Intensity_Level 0 values.
9. WHILE Reduced_Motion_Mode is active, THE Experience SHALL express Intensity_Level increases through background luminance, palette, and static fog and particle density, rendering typography distortion as a static, non-animated effect and rendering fog and particles without continuous motion.
10. WHEN a jump scare starts, THE Scare_Engine SHALL pass the current Intensity_Level to the selected Scare_Variant, and the Scare_Variant SHALL scale at least one of these parameters with the Intensity_Level: main-sequence duration (within the bounds for the current mode in Requirement 7, criterion 4, or Requirement 8, criterion 3), distortion amount, or scare sound gain. The scaled parameter SHALL be non-decreasing as the Intensity_Level rises and strictly greater at Intensity_Level N − 1 than at Intensity_Level 0, while staying within the limits of Requirement 8.

### Requirement 10: Final revelation and replay

**User Story:** As a Visitor who survived, I want an unforgettable ending and the option to play again, so that the experience closes with impact and invites a second run.

#### Acceptance Criteria

1. WHEN the Game_State_Machine enters the `complete` Phase, THE Scroll_Gate SHALL make the Final_Reveal_Section rendered and not `inert` within 300 ms, consistent with Requirement 5, criterion 4, without scrolling the page unless the Visitor performs an explicit action.
2. THE Final_Reveal_Section SHALL display the copy lines "YOU SURVIVED.", "Congratulations. You made it through MATEKLAMAR.", and "Thank you for visiting. But are you sure you're alone?", sourced from the Brand_Copy_Module.
3. WHEN at least 50% of the Final_Reveal_Section's height first enters the viewport during the current Run, THE Experience SHALL play the final reveal sequence exactly once for that Run, lasting between 2000 ms and 6000 ms, containing no more than 3 Flashes in any 1-second period, playing reveal audio through the Audio_Manager only while the Sound_Preference is `enabled`, and ending with every copy line readable.
4. THE Final_Reveal_Section SHALL display the Fiction_Notice no later than the end of the final reveal sequence.
5. THE Final_Reveal_Section SHALL display a replay control that is keyboard-focusable, has an accessible name indicating that it starts a new Run, and is visible and operable no later than the end of the final reveal sequence.
6. WHEN the Visitor activates the replay control, THE Game_State_Machine SHALL set the Phase to `challenge` and reset the current Challenge index to the first Challenge, solved Challenges to none, attempt counts to 0, scare history to empty, and Intensity_Level to 0, and THE Progress_Indicator SHALL show 0 of N Challenges solved.
7. WHEN the Visitor activates the replay control, THE Experience SHALL preserve the current Sound_Preference and Mute_Control state without asking the Visitor to choose sound again.
8. WHEN the Visitor activates the replay control, THE Experience SHALL scroll to the first Challenge_Section within 1500 ms (instantly while Reduced_Motion_Mode is active) and move keyboard focus to that section's heading.
9. WHEN the Visitor activates the replay control, THE Scroll_Gate SHALL make every Challenge_Section after the first, and the Final_Reveal_Section, unrendered or hidden and `inert` before the scroll to the first Challenge_Section completes.
10. WHEN the Game_State_Machine enters the `complete` Phase, THE Experience SHALL announce through the Live_Region that all Challenges are solved and the final revelation is unlocked.
11. WHILE Reduced_Motion_Mode is active, WHEN the Final_Reveal_Section meets the visibility condition in criterion 3, THE Experience SHALL display every copy line, the Fiction_Notice, and the replay control within 500 ms without motion-based animation.
12. IF the Visitor activates the Exit_Control while the final reveal sequence is playing, THEN THE Experience SHALL stop the sequence and all reveal audio within 200 ms and enter the exit state defined in Requirement 11.

### Requirement 11: Exit control

**User Story:** As a Visitor, I want to leave the horror at any moment, so that I am never trapped in an experience I no longer want.

#### Acceptance Criteria

1. WHILE the Game_State_Machine is in the `descent`, `challenge`, `scaring`, or `complete` Phase, THE Control_Bar SHALL display the Exit_Control as a visible, focusable control with an accessible name indicating that it exits the experience.
2. WHILE the Game_State_Machine is in the `scaring` Phase, THE Experience SHALL keep the Exit_Control visible above the Scare_Overlay and operable by pointer and by keyboard (Tab focus plus Enter or Space activation).
3. WHEN the Visitor activates the Exit_Control by click, tap, Enter, or Space, THE Game_State_Machine SHALL transition to the `exited` Phase from any of the `descent`, `challenge`, `scaring`, or `complete` Phases within one interaction, without a confirmation prompt.
4. WHEN the Game_State_Machine enters the `exited` Phase, THE Experience SHALL, within 200 ms, remove any active Scare_Overlay, silence every sound played by the Audio_Manager, and stop every GSAP animation, scroll-triggered effect, and Intensity_Level-driven atmosphere effect, leaving only the static exit state and the transition into it.
5. WHEN the Game_State_Machine enters the `exited` Phase, THE Experience SHALL display, on route `/` without navigating to another route, a calm exit state that contains no Scare_Variant, plays no sound, contains no Flash, and contains a visible control to return to the Entrance_Section.
6. WHEN the Game_State_Machine enters the `exited` Phase, THE Experience SHALL move keyboard focus to the exit state's return control and announce through the Live_Region that the horror sequence has ended.
7. WHILE the Game_State_Machine is in the `exited` Phase, THE Experience SHALL keep the Scare_Engine from starting any Scare_Variant and hide the Exit_Control.
8. WHEN the Visitor activates the return control in the exit state, THE Game_State_Machine SHALL reset to the `entrance` Phase with the current Challenge index set to the first Challenge, solved Challenges and attempt counts cleared, scare history cleared, Intensity_Level set to 0, and the Sound_Preference preserved at its value before exit.
9. WHEN the Game_State_Machine resets to the `entrance` Phase from the `exited` Phase, THE Experience SHALL scroll the page to the top of the Entrance_Section, re-apply the Scroll_Gate so that no section after the Entrance_Section is reachable, display the "START YOUR NIGHTMARE" control with the preserved Sound_Preference applied, and start no sound until the Visitor performs a new User_Gesture.

### Requirement 12: Audio

**User Story:** As a Visitor, I want atmospheric sound that I control, so that audio heightens the horror without being forced on me.

#### Acceptance Criteria

1. THE Audio_Manager SHALL be the only module in the Experience that creates audio contexts, creates audio nodes or audio elements, or plays sound.
2. THE Audio_Manager SHALL create zero audio contexts and play zero sounds before the first User_Gesture of the page load.
3. WHILE the Sound_Preference is `disabled` or `unset`, THE Audio_Manager SHALL play zero sounds.
4. WHERE the Sound_Preference is `enabled`, THE Audio_Manager SHALL provide at least one distinct sound for each of these categories: ambience, wind, distant whispers, suspense layers, scare effects, interaction feedback, and a final cinematic sound.
5. WHERE the Sound_Preference is `enabled`, WHEN the Visitor activates "START YOUR NIGHTMARE", THE Audio_Manager SHALL start the ambience layer within 500 ms of the activation.
6. WHERE the Sound_Preference is `enabled`, WHEN a jump scare begins, THE Audio_Manager SHALL start the active Scare_Variant's sound within 50 ms of the first rendered frame of the Scare_Overlay.
7. WHILE the Sound_Preference is `enabled`, WHEN the Visitor activates the Mute_Control, THE Audio_Manager SHALL reduce all audio output to silence within 100 ms and set the Sound_Preference to `disabled`.
8. WHILE the Sound_Preference is `disabled`, WHEN the Visitor activates the Mute_Control, THE Audio_Manager SHALL set the Sound_Preference to `enabled` and, within 500 ms, start the looping layers for the current Phase: no layers in the `entrance` and `exited` Phases; the ambience layer in the `descent`, `challenge`, `scaring`, and `complete` Phases; and in the `challenge` and `scaring` Phases, also the current Challenge's Challenge_Personality ambient layer and the suspense layers for the current Intensity_Level. The Audio_Manager SHALL NOT replay any one-shot sound (scare effect, interaction feedback, or final cinematic sound) that was triggered before the unmute.
9. WHEN the Sound_Preference changes to `enabled` or `disabled`, THE Experience SHALL write the new Sound_Preference to sessionStorage before the next user-visible state change.
10. WHEN the Experience loads and sessionStorage holds a Sound_Preference of `enabled` or `disabled`, THE Entrance_Section SHALL apply that Sound_Preference without asking the Visitor to choose again and SHALL display "START YOUR NIGHTMARE" as an activatable control. The Audio_Manager SHALL create zero audio contexts until the next User_Gesture. A missing, `unset`, or unrecognized stored value SHALL be treated as no stored preference.
11. IF reading from or writing to sessionStorage is unavailable or throws an error, THEN THE Experience SHALL hold the Sound_Preference in memory for the current page load, show no error to the Visitor, and continue every gameplay and visual function unchanged.
12. IF the audio context fails to be created or fails to reach the running state after a User_Gesture, THEN THE Experience SHALL set the Sound_Preference to `disabled`, announce once through the Live_Region that sound is unavailable, show no visual error, and keep rendering every visual effect, including jump scares, with unchanged timing.
13. THE Experience SHALL convey every gameplay outcome, including correct answer, incorrect answer, scare, and completion, through visible text or imagery that is present whether or not sound plays.
14. WHILE the page visibility state is `hidden`, THE Audio_Manager SHALL keep all audio output suspended, starting within 100 ms of the visibility change.
15. WHILE the Sound_Preference is `enabled` or `disabled`, THE Control_Bar SHALL display the Mute_Control with an accessible name that names both its action and the current sound state, for example "Mute sound (sound is on)" or "Unmute sound (sound is off)", and that updates within 100 ms of every Sound_Preference change.
16. WHERE the Sound_Preference is `enabled`, WHEN the page visibility state changes from `hidden` to `visible`, THE Audio_Manager SHALL resume the looping layers for the current Phase, as defined in criterion 8, within 500 ms and SHALL NOT replay one-shot sounds triggered while the page was hidden.
17. IF an individual sound fails to load or play while the audio context is running, THEN THE Audio_Manager SHALL skip that sound, keep all other sounds playing, leave the Sound_Preference unchanged, and show no visual error or Live_Region announcement.

### Requirement 13: Design system and visual identity

**User Story:** As a judge in the Best Costume category, I want a premium, unsettling visual identity, so that MATEKLAMAR feels like a psychological horror film rather than a template.

#### Acceptance Criteria

1. THE Design_Tokens SHALL define every color, typeface, type scale step, spacing step, motion duration, motion easing, and z-index layer used by the Experience, each with a unique name and exactly one value. WHERE a token is needed by both stylesheets and TypeScript code, THE Experience SHALL derive both from one source definition, or THE test suite SHALL verify that the two definitions hold the same value.
2. THE Design_Tokens SHALL define a palette in which every background color has an HSL lightness of at most 12%; every accent color is a crimson or blood-red hue (HSL hue between 340° and 360° or between 0° and 10°), except one muted ochre accent (HSL hue between 30° and 45°, saturation at most 45%, lightness at most 40%) reserved for tais-inspired motifs; every text color is a gray with HSL saturation of at most 15%; and the single blood-red accent is the only color with HSL saturation above 70%.
3. THE Experience SHALL use exactly one display typeface for headings and the wordmark, exactly one body typeface for scenario text, questions, Answer_Options, and controls, and at most one additional utility typeface for small labels such as the Progress_Indicator. Scenario text, questions, and Answer_Option labels SHALL render at a computed font size of at least 16 CSS pixels, and all other control labels at least 14 CSS pixels.
4. THE Experience SHALL style every component through references to Design_Tokens, with zero color, typeface, motion duration, motion easing, or z-index literals in component code or stylesheets outside the Design_Tokens definition. Scare_Asset artwork is exempt from this literal rule, provided its colors satisfy the palette rules in criterion 2.
5. THE Experience SHALL render the atmosphere of the Entrance_Section, the Descent_Section, every Challenge_Section, and the Final_Reveal_Section using at least three of the following layers: shadow vignette, fog or smoke, noise texture with an opacity of at most 15%, directional lighting, and distorted display text, where any distortion is applied only to display-typeface text and leaves scenario text, questions, Answer_Options, and controls undistorted.
6. THE Experience SHALL limit motion outside the Scare_Overlay to fades, parallax, glitch, zoom with a scale factor between 0.9 and 1.15, reveals, and scroll-triggered environment changes. Each animation SHALL be started by a scroll position, a Visitor action, a Game_State_Machine Phase transition, or the continuous ambient atmosphere loop, and each one-shot animation sequence other than the final reveal sequence SHALL last between 100 ms and 2000 ms.
7. THE Experience SHALL limit body text line length to at most 75 characters per line at every viewport width from 320 CSS pixels to 2560 CSS pixels.
8. THE Experience SHALL contain zero cartoon Halloween imagery (including pumpkins, jack-o'-lanterns, cartoon bats, cartoon ghosts, witch hats, candy, and cartoon skeletons), zero interactive controls using unmodified browser or component-library default styles, and zero gradients other than those defined in the Design_Tokens as named atmosphere tokens.
9. THE Experience SHALL render scenario text, questions, Answer_Options, and control labels with a contrast ratio of at least 4.5:1 against their background, and non-text Progress_Indicator graphics and control icons with a contrast ratio of at least 3:1, as defined by WCAG 2.2.
10. IF a display or body typeface fails to load, THEN THE Experience SHALL render the affected text in a fallback typeface defined in the Design_Tokens, keep all text readable and all controls operable, and preserve the line-length limit of criterion 7.

### Requirement 14: Cultural respect and copy

**User Story:** As a Timorese or Tetum-speaking Visitor, I want my culture to be referenced respectfully, so that the horror theme never misrepresents real beliefs.

#### Acceptance Criteria

1. THE Brand_Copy_Module SHALL hold every Visitor-visible display string other than Challenge content, including every Tetum_Entry, and THE Challenge_Catalog SHALL hold every Challenge title, scenario text, question, and Answer_Option label, so that zero Visitor-visible strings are defined inline in presentational components.
2. THE Brand_Copy_Module SHALL mark each Tetum_Entry with a verification flag whose value is exactly one of `unverified` or `verified-by-native-speaker`, and SHALL default every Tetum_Entry to `unverified` until a native speaker confirms it.
3. WHILE a displayed Tetum_Entry's verification flag is `unverified`, THE Experience SHALL display, next to that entry, a short note that the translation is pending native-speaker verification.
4. THE Brand_Copy_Module SHALL state the name meaning as a Tetum_Entry in the form: "mate" ≈ dead/death and "klamar" ≈ soul/spirit.
5. THE Experience SHALL express Timor-Leste identity only through branding elements, limited to the MATEKLAMAR name and its stated meaning, palette accents defined in the Design_Tokens, and geometric pattern or typographic motifs such as tais-inspired geometry, and SHALL NOT use Timor-Leste identity in any Challenge scenario text, question, Answer_Option, or Scare_Asset.
6. WHEN the Entrance_Section is rendered, THE Experience SHALL display the Fiction_Notice within the Entrance_Section, visible before the Visitor activates the start control, stating that all scenarios are fictional and do not depict real Timorese folklore or sacred practice.
7. WHEN the Final_Reveal_Section is rendered, THE Experience SHALL display the Fiction_Notice within the Final_Reveal_Section.
8. THE Challenge_Catalog SHALL contain zero claims about real Timorese folklore, spirits, rituals, or sacred practice, and SHALL contain zero Tetum words and zero names of real Timorese spirits, places of worship, or rituals in any Challenge title, scenario text, question, or Answer_Option.
9. THE Experience SHALL present every Visitor-visible string in English. Tetum words SHALL appear only in Tetum_Entries within branding elements, each accompanied by its English meaning in the same section. The project name MATEKLAMAR is exempt from this rule.

### Requirement 15: Keyboard and screen-reader accessibility

**User Story:** As a Visitor who uses a keyboard or screen reader, I want full control of the experience, so that I can complete it without a mouse or sight.

#### Acceptance Criteria

1. THE Experience SHALL make every interactive control reachable with the Tab and Shift+Tab keys and activatable with the Enter key or the Space key, so that a Visitor can complete a Run, from the Entrance_Section start control to the Final_Reveal_Section replay control, without a pointing device.
2. THE Challenge_Section SHALL expose its 3 to 4 Answer_Options as a single group whose accessible name includes the Challenge question, built from either native buttons (each one a Tab stop) or native radio inputs (one Tab stop for the group, with the Arrow keys moving between options).
3. THE Experience SHALL display a visible focus indicator on every focusable control while it has keyboard focus. The indicator SHALL be at least 2 CSS pixels thick and have a contrast ratio of at least 3:1 against adjacent colors, in every Challenge_Personality palette and at every Intensity_Level from 0 to N.
4. WHEN the Scare_Overlay opens, THE Experience SHALL move keyboard focus to the Scare_Overlay container and SHALL keep Tab and Shift+Tab focus cycling only among focusable elements inside the Scare_Overlay and the Control_Bar until the Scare_Overlay closes. WHEN the retry control appears at the end of the scare's main sequence, THE Experience SHALL move focus to the retry control.
5. WHEN the Scare_Overlay closes because the Visitor activates the retry control, THE Experience SHALL return keyboard focus to the first Answer_Option of the same Challenge within 100 ms of the Scare_Overlay being removed. IF the Scare_Overlay closes because the Visitor activates the Exit_Control, THEN THE Experience SHALL NOT move focus to an Answer_Option, and SHALL move focus to the exit state's return control as Requirement 11, criterion 6 specifies.
6. WHEN the Visitor solves a Challenge, THE Experience SHALL move keyboard focus, without scrolling the page, to the heading of the section the Scroll_Gate has just unlocked: the next Challenge_Section, or the Final_Reveal_Section after the last Challenge. The heading SHALL be focusable by script but SHALL NOT be added to the Tab order.
7. WHEN the Visitor selects an Answer_Option, THE Experience SHALL announce through the Live_Region within 500 ms whether the answer was correct or incorrect. For a correct answer, the announcement SHALL also state the updated Progress_Indicator count in the form "solved X of N".
8. WHEN a jump scare begins, THE Experience SHALL announce through the Live_Region that a scare is playing and that a retry control follows. The announcement SHALL be made exactly once per scare and SHALL contain no description of the scare imagery.
9. THE Experience SHALL give every icon-only control a non-empty accessible name that describes its action. THE Mute_Control SHALL expose the current sound state through its accessible name as defined in Requirement 12, criterion 15, without also using a pressed state.
10. THE Experience SHALL hide every decorative atmospheric layer from assistive technology, including Challenge_Personality backgrounds, particle and fog layers, distortion overlays, and Scare_Asset visuals. Hidden layers SHALL contain no focusable elements.
11. WHILE a section is locked by the Scroll_Gate, THE Experience SHALL keep that section's content out of the accessibility tree and the Tab order, so that no Tab, Shift+Tab, or screen-reader virtual-cursor navigation reaches it.
12. THE Scare_Overlay SHALL be exposed to assistive technology as a modal dialog with a non-empty accessible name, and WHILE the Scare_Overlay is open, THE Experience SHALL keep all content outside the Scare_Overlay and the Control_Bar `inert`.
13. IF the element that has keyboard focus is removed or made `inert` by a Phase transition, THEN THE Experience SHALL move focus to the defined target for the new Phase (as in criteria 4 through 6, or the Exit_Control's return control), so that focus never falls back to the document body.

### Requirement 16: Responsive layout and touch

**User Story:** As a Visitor on a phone, tablet, laptop, or desktop, I want the experience to look and work well on my device, so that the demo succeeds on any screen.

#### Acceptance Criteria

1. THE Experience SHALL render with a document scroll width no greater than the viewport width (zero horizontal scrolling) at every viewport width from 320 CSS px to 2560 CSS px inclusive and every viewport height from 320 CSS px to 1600 CSS px inclusive, in every Phase.
2. THE Experience SHALL render every interactive control, including every Answer_Option, the start control, the sound choice controls, the Mute_Control, and the Exit_Control, with a touch target of at least 44 by 44 CSS px, and with at least 8 CSS px between the touch targets of adjacent controls.
3. THE Experience SHALL make every interaction available through taps and single-finger vertical scrolling alone, so that no control, content, or state change requires hover, right-click, or a multi-finger gesture.
4. WHILE the Control_Bar displays at least one control, THE Experience SHALL keep the Control_Bar within the visible viewport and outside the device safe-area insets, including in the `scaring` Phase, at every viewport width from 320 CSS px to 2560 CSS px.
5. THE Experience SHALL display every copy line, question, and Answer_Option label at a rendered font size of at least 16 CSS px for body copy and Answer_Option labels, with no text truncated, clipped, or overflowing its container, and with no overlap between text and other in-flow elements of its section, at viewport widths of 320, 390, 768, 1024, 1440, and 1920 CSS px. Fixed-position layers (the Control_Bar and the Scare_Overlay) are excluded from this overlap rule; criterion 9 limits where the Control_Bar may sit.
6. WHILE the viewport is in landscape orientation with a height from 360 CSS px to 1600 CSS px, THE Challenge_Section SHALL display the question and every Answer_Option with zero overlap between their bounding boxes, and SHALL allow the Visitor to reach every Answer_Option by vertical scrolling within the unlocked content.
7. WHEN the viewport size or orientation changes, THE Experience SHALL preserve the current Challenge index, solved Challenges, attempt counts, Intensity_Level, Sound_Preference, and scroll position relative to the current section, SHALL make no Phase transition other than the `descent`-to-`challenge` transition of Requirement 3, criterion 6, and SHALL re-lay out content to satisfy criteria 1, 4, and 5 within 500 ms after the change completes.
8. WHEN the Scare_Engine renders a Scare_Variant or the fallback scare, THE Scare_Overlay SHALL cover 100% of the visible viewport width and height, including safe-area regions, at every viewport width from 320 CSS px to 2560 CSS px, with no page content visible around its edges.
9. THE Experience SHALL position the Control_Bar so that it never overlaps the retry control or any Entrance_Section content at the initial scroll position, and does not overlap any other interactive control while that control is scrolled to the vertical center of the viewport.

### Requirement 17: Performance

**User Story:** As a Visitor, I want smooth scrolling and instant scares, so that technical hiccups never break the immersion.

#### Acceptance Criteria

1. THE Experience SHALL achieve a Largest Contentful Paint of at most 2.5 s for route `/`, taken as the median of 3 Lighthouse runs using the default mobile preset (simulated throttling, cold cache) against the production build served by `next start`.
2. THE Experience SHALL achieve a Cumulative Layout Shift of at most 0.1 for route `/`, taken as the median of 3 Lighthouse runs using the default mobile preset against the production build served by `next start`.
3. THE Experience SHALL achieve a Lighthouse performance score of at least 85 and an accessibility score of at least 95 for route `/`, each taken as the median of 3 Lighthouse runs using the default mobile preset against the production build served by `next start`.
4. WHEN the Visitor selects an Answer_Option, THE Experience SHALL complete the next paint within 200 ms of the input event, for every one of at least 10 consecutive selections (correct and wrong) measured in a Chromium-based browser with 4x CPU throttling on the production build.
5. WHILE a scroll-linked animation or a Scare_Variant animation is running, THE Experience SHALL change only the CSS properties `transform`, `opacity`, and `filter`, plus canvas or SVG drawing operations, and SHALL change no property that triggers layout (including `width`, `height`, `top`, `left`, `margin`, and `padding`).
6. WHILE an animated atmospheric layer has zero pixels intersecting the viewport, THE Experience SHALL keep that layer's animation paused, so that the layer issues no animation-frame callbacks and advances no GSAP timeline.
7. WHILE the page visibility state is `hidden`, THE Experience SHALL keep canvas animations and continuous GSAP animations paused, and WHEN the visibility state returns to `visible`, THE Experience SHALL resume those animations from their paused position.
8. WHEN a component that registers GSAP timelines, ScrollTriggers, event listeners, or animation frames unmounts, THE Experience SHALL remove every registration created by that component, so that 0 of those registrations remain active after unmount.
9. THE Experience SHALL deliver every raster image through the Next.js image pipeline in AVIF or WebP format, and SHALL deliver every non-raster graphic as inline SVG or canvas drawing.
10. THE Experience SHALL keep the total gzip-compressed size of all JavaScript files requested during a cold-cache load of route `/` at or below 250 KB. The total SHALL be measured as the sum of the compressed transfer sizes of every JavaScript request made against the production build served by `next start`, from navigation start until network idle and before any Visitor interaction, and SHALL NOT rely on size output printed by `next build`.
11. THE Experience SHALL declare in the `dependencies` field of `package.json` no packages other than `next`, `react`, `react-dom`, `gsap`, `@gsap/react`, and optionally `lucide-react`, with all build, lint, format, and test tooling declared in `devDependencies`.
12. WHEN the Visitor selects a wrong Answer_Option, THE Scare_Engine SHALL meet the 150 ms scare-onset limit of Requirement 7, criterion 3, measured in a Chromium-based browser with 4x CPU throttling on the production build.
13. WHILE the Sound_Preference is `enabled` and a Scare_Variant is playing, THE Audio_Manager SHALL meet the 50 ms audio-onset limit of Requirement 12, criterion 6, under the measurement conditions of criterion 12.
14. WHILE the Visitor scrolls through unlocked sections with scroll-linked animations active, THE Experience SHALL keep at most 5% of frames longer than 33.4 ms, measured over a continuous 10 s scroll in a performance trace of the production build on a desktop Chromium-based browser without CPU throttling.

### Requirement 18: Reliability and error handling

**User Story:** As a judge running a live demo, I want the experience to recover from failures, so that one error never ruins the presentation.

#### Acceptance Criteria

1. IF a rendering error occurs in any section, THEN THE Experience SHALL replace only the failed section with an in-theme recovery message that states the section failed to load and contains a recovery control, while the Control_Bar stays visible and operable.
2. WHEN the Visitor activates the recovery control, THE Experience SHALL stop all sound through the Audio_Manager, close any open Scare_Overlay, reset the Game_State_Machine to the `entrance` Phase with zero solved Challenges, zero attempt counts, and an Intensity_Level of 0, keep the current Sound_Preference, and scroll the Entrance_Section into view within 1 second.
3. IF a rendering error occurs in the recovery message itself, THEN THE Experience SHALL display a static full-viewport fallback screen containing the MATEKLAMAR wordmark and a control that reloads the route `/`.
4. IF the Web Audio API is unavailable or fails to initialize, THEN THE Experience SHALL set the Sound_Preference to `disabled`, show the Mute_Control in its muted state, and allow every Phase from `entrance` through `complete` to be reached with no error shown to the Visitor.
5. IF JavaScript animation fails to initialize, THEN THE Experience SHALL display the content of every section unlocked by the Scroll_Gate in its final readable state, with full opacity, no transform offset, and every Answer_Option operable, while sections beyond the current unsolved Challenge remain unrendered, or hidden and `inert`.
6. IF the selected Scare_Variant throws an error while rendering, THEN THE Scare_Engine SHALL stop it, release its resources, treat it as not usable for the rest of the Run, and display the retry control within 1000 ms of the error, so that the Visitor continues through the retry flow in Requirement 6.
7. IF the retry control has not appeared within 5000 ms after a scare starts, THEN THE Scare_Engine SHALL stop the scare and its sound and display the retry control, so that the Visitor continues through the retry flow in Requirement 6.
8. WHEN a Visitor completes a Run on the Next.js production build from the Entrance_Section to the Final_Reveal_Section, with at least one wrong answer and once each with the Sound_Preference set to `enabled` and `disabled`, THE Experience SHALL log zero errors to the browser console.

### Requirement 19: Code architecture

**User Story:** As a maintainer, I want clean, typed, separated modules, so that the experience is easy to extend and reason about.

#### Acceptance Criteria

1. THE Experience SHALL separate gameplay logic in the Game_State_Machine, challenge content in the Challenge_Catalog, display copy in the Brand_Copy_Module, sound in the Audio_Manager, and scare orchestration in the Scare_Engine from presentational components, such that each of these modules lives in its own source file or directory and no presentational component defines Challenge content, display copy strings, Phase transition rules, or sound synthesis inline.
2. THE Experience SHALL implement a distinct presentational component for each of these responsibilities: landing composition, haunted entrance, sound permission, scroll experience, scroll indicator, challenge section, multiple choice, jump-scare engine host, jump-scare overlay, progress indicator, control bar, exit state, final reveal, and replay.
3. THE Experience SHALL pass the TypeScript type check with `strict` enabled, with zero occurrences of the `any` type (explicit annotations or `as any` casts) and zero `@ts-ignore` or `@ts-nocheck` directives in application source, where application source means all TypeScript and TSX files of the Experience excluding test files and generated files.
4. THE Game_State_Machine SHALL import no React, DOM, GSAP, Web Audio, or presentational component modules, so that every Phase transition can be exercised by unit tests running without a browser environment.
5. WHEN a given Game_State_Machine state and event are supplied to the transition logic, THE Game_State_Machine SHALL return the same resulting state on every invocation and SHALL NOT mutate the input state.
6. THE Experience SHALL allow a new Scare_Variant to be added by creating one module and registering it with the Scare_Engine, with zero changes to the Game_State_Machine, the Challenge_Catalog, or any presentational component.
7. THE Experience SHALL allow a new Challenge to be added by editing only the Challenge_Catalog and its associated Challenge_Personality data, with the Progress_Indicator total, the Intensity_Level maximum N, the Scroll_Gate section order, and the Final_Reveal_Section unlock condition all derived from the Challenge_Catalog without further code changes.
8. IF a Challenge_Catalog entry has fewer than 3 or more than 4 Answer_Options, a count of correct Answer_Options other than exactly 1, or a missing title, scenario text, question, or Challenge_Personality, THEN THE Experience SHALL fail at least one Quality_Gate (TypeScript type check or unit test) identifying the invalid entry.

### Requirement 20: Testing and quality gates

**User Story:** As a maintainer, I want automated tests and verified quality gates, so that the experience is proven correct before submission.

#### Acceptance Criteria

1. FOR ALL generated sequences of between 0 and 200 gameplay events (start, first Challenge reached, select correct Answer_Option, select incorrect Answer_Option, scare main sequence end, retry, exit, return to entrance, replay) applied from the initial `entrance` Phase, THE Game_State_Machine tests SHALL verify after every event that the number of solved Challenges equals the current Challenge index, that the current Challenge index is between 0 and the total number of Challenges inclusive, and that the Phase is one of the six defined Phases (invariant property).
2. FOR ALL generated sequences of correct and incorrect answers, THE Game_State_Machine tests SHALL verify that each correct answer increases the current Challenge index by exactly 1, that each incorrect answer leaves the current Challenge index and solved Challenges unchanged and moves the Phase to `scaring`, and that the retry following that scare returns the Phase to `challenge` at the same Challenge index (property).
3. FOR ALL generated random-number sequences and sets of Usable_Scare_Variants, THE Scare_Engine tests SHALL verify that the selected Scare_Variant differs from the immediately previous Scare_Variant whenever at least 2 Usable_Scare_Variants exist, that the previous Scare_Variant is selected again only when it is the sole Usable_Scare_Variant, that the fallback scare is selected when no Usable_Scare_Variant exists, and that a trigger received while a scare is active starts zero additional scares (property).
4. FOR ALL game states reachable in the `complete` Phase, THE Game_State_Machine tests SHALL verify that replay produces the `challenge` Phase at Challenge index 0 with zero solved Challenges, all attempt counts at 0, empty scare history, and Intensity_Level 0, with the Sound_Preference equal to its value before replay; and FOR ALL reachable states in any other Phase, the tests SHALL verify that a replay event returns the state unchanged (property).
5. FOR ALL Sound_Preference values (`enabled`, `disabled`, `unset`), THE tests SHALL verify that storing then loading the Sound_Preference returns the same value (round-trip property).
6. THE test suite SHALL run every property-based test in criteria 1 through 5 with at least 100 generated cases per property.
7. THE test suite SHALL include at least one unit test for each of the following behaviors: sound permission choice, mute, unmute, the no-audio-before-User_Gesture rule, retry, replay, Scroll_Gate locking, Scroll_Gate unlocking, and exit.
8. THE test suite SHALL include browser-level checks, automated or as a documented manual checklist chosen in design, that cover responsive layout at viewport widths of 320, 390, 768, 1024, 1440, and 1920 CSS px, completion of a full Run from the Entrance_Section to the Final_Reveal_Section using only the keyboard, Reduced_Motion_Mode behavior, and scroll progression through every unlocked section.
9. WHERE browser-level checks are a documented manual checklist, THE project documentation SHALL record for each check the date executed, the browser used, and a pass or fail result.
10. THE Experience SHALL pass every Quality_Gate: `tsc --noEmit` with zero errors, ESLint with zero errors, the unit and property-based test suite with zero failures and zero skipped tests, and `next build` with zero errors.
11. THE project documentation SHALL report Quality_Gate results only from commands actually executed, including the command run and its outcome for each Quality_Gate.
12. IF a Quality_Gate fails, THEN THE project SHALL fix the cause in source, with zero added lint-rule disable comments, zero added type-check suppression comments, and zero tests marked as skipped or exclusive to pass the gate.

### Requirement 21: Kiro project configuration

**User Story:** As a Kiroween participant, I want the project's Kiro setup to guide and check development, so that the submission demonstrates real, working Kiro usage.

#### Acceptance Criteria

1. THE Kiro_Configuration SHALL include steering documents in `.kiro/steering` that together cover each of these six topics: product vision, technical architecture, design system, coding standards, accessibility, and testing strategy, with each topic covered by a dedicated section or document whose heading names that topic.
2. THE steering documents in the Kiro_Configuration SHALL state only facts consistent with the Fixed engineering constraints in this document, including the framework versions, GSAP as the sole animation engine, the Scroll_Gate rule, and the single Audio_Manager.
3. THE Kiro_Configuration SHALL include hook definition files in `.kiro/hooks` that, taken together, run formatting, linting, type checking, and tests, with each of those four checks bound to at least one trigger that Kiro supports, such as a file-save, post-task-execution, or agent-stop trigger. The hook file format and trigger names SHALL match the Kiro hooks documentation current at implementation time.
4. THE Kiro_Configuration SHALL define each hook so that it runs one or more scripts defined in the `package.json` `scripts` field, either through a shell-command action or through an agent action as defined in criterion 5, and every referenced script name SHALL exist in `package.json` at submission time.
5. WHERE a hook in the Kiro_Configuration uses an agent action, THE hook definition SHALL instruct the agent to run one or more scripts defined in the `package.json` `scripts` field and to report their result.
6. IF a command invoked by a hook in the Kiro_Configuration exits with a non-zero status, THEN THE hook SHALL surface the failure to the developer, showing the failing script name and its output, and SHALL NOT modify or revert source files as part of reporting the failure.
7. WHEN each script referenced by the Kiro_Configuration hooks is run from the project root on a clean checkout of the submitted code, THE script SHALL exit with status 0, consistent with the Quality_Gates.
8. THE project documentation, meaning the repository README and Markdown files written for this project outside `.kiro` (excluding third-party skill files under `.kiro/skills`, `.claude/skills`, and `.agents/skills`), SHALL describe only steering documents, hooks, skills, and specs that exist in the Kiro_Configuration, in `.kiro/skills`, or in `.kiro/specs` at submission time, and SHALL name each hook it describes by the hook's file identifier and trigger.
9. THE repository SHALL keep the installed agent skills as real directories, not symbolic links, in `.kiro/skills`, with each skill's source and content hash recorded in `skills-lock.json`.
