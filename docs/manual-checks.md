# Manual checks

## Quality gate results

Results below come only from commands run for task 1.4 (Requirements 20.10, 20.11, 20.12).

- Date: 2026-12-01
- Environment: Windows, PowerShell, Node.js v24.13.1, npm 11.8.0
- Source fixes needed: none. No lint-disable comments, type-check suppression comments, or skipped or exclusive tests were added.

| Gate       | Command             | Exit code | Key output                                                                                     |
| ---------- | ------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| Type check | `npm run typecheck` | 0         | `tsc --noEmit` printed no diagnostics: 0 errors.                                               |
| Lint       | `npm run lint`      | 0         | `eslint .` printed no problems: 0 errors, 0 warnings.                                          |
| Tests      | `npm run test`      | 0         | Vitest v5.1.2: `Test Files 1 passed (1)`, `Tests 2 passed (2)`; 0 failed, 0 skipped.           |
| Build      | `npm run build`     | 0         | Next.js 16.4.6 (Turbopack), Cache Components and Partial Prefetching enabled; 4/4 pages built. |

Build route summary:

```text
Route (app)
┌ ○ /
└ ○ /_not-found
○  (Static)  prerendered as static content
```

The route `/` is prerendered as static content, so `cacheComponents` raised no prerender errors.

### Observations

- `next build` adds `.next/dev/types/**/*.ts` back to the `include` list in `tsconfig.json`. Tasks 1.2 and 1.3 observed this. In this run the entry was already present before the build and was still present after it.
- Vitest warns that the `vite-tsconfig-paths` plugin is redundant because Vite now resolves tsconfig paths natively (`resolve.tsconfigPaths`). This run printed the warning again. It is a warning only, and the test gate exited 0.

## Save-hook verification

Results below come from task 2.3 (Requirements 21.3, 21.6). Each step was a real agent save of `app/page.tsx`, made with the agent file-write or file-edit tool and no content change. Evidence comes from the npm debug logs in `%LOCALAPPDATA%\npm-cache\_logs`, which record the argv and exit code of every `npm run`. A temporary probe also captured the raw STDIN. The agent's tool results never showed hook output, so hook runs are confirmed only from these logs.

- Date: 2026-12-01
- Environment: Windows, PowerShell, Node.js v24.13.1, npm 11.8.0
- `app/page.tsx` SHA-256 before and after every save: `5A51FDB3F4C514F83E3415B8568D481455656AFEC2167D61167181C6483C62FF`. The file was already Prettier-formatted (`prettier --check` passed), so Prettier made no change. An unchanged hash proves nothing either way.

### Observed PostFileSave payload

Kiro sent this JSON on STDIN to each command hook (session id shortened):

```json
{
  "session_id": "sess_…",
  "hook_event_name": "PostFileSave",
  "cwd": "c:\\workplace\\mateklamar",
  "file_path": "c:\\workplace\\mateklamar\\app\\page.tsx"
}
```

- Path format: an absolute Windows path with a lowercase drive letter and backslash separators (`c:\workplace\mateklamar\app\page.tsx`). It is not relative and does not use forward slashes.
- The command string was not templated. Both hooks received `{{filePath}}` as literal text.

### What fired

| Step                                                | Hook commands                                                                     | Fired                                  | Argv received by npm                                                                        | Exit    |
| --------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------- | ------- |
| 1. Original config, file-write save                 | `npm run format:file -- "{{filePath}}"` and `npm run lint:file -- "{{filePath}}"` | both, 1 s and 2 s after the save       | `"run" "format:file" "--" "{{filePath}}"` and `"run" "lint:file" "--" "{{filePath}}"`       | 2 and 2 |
| 2. Original config, file-edit save                  | same                                                                              | both                                   | same literal `{{filePath}}`                                                                 | 2 and 2 |
| 3. Probe config (`node scripts/hook-probe.mjs …`)   | probe recorded STDIN                                                              | both, 0.2 s apart                      | payload above                                                                               | n/a     |
| 4. Final config, file-edit save after a marker time | `node scripts/hook-file.mjs format:file` and `… lint:file`                        | both, 1.2 s and 2.5 s after the marker | `"run" "format:file" "--" "c:\\workplace\\mateklamar\\app\\page.tsx"`, same for `lint:file` | 0 and 0 |

The matcher did not need broadening, because both hooks fired on the first save. The commands were broken: Prettier and ESLint each got the literal `{{filePath}}`, matched no file, and exited 2. Editing a hook file took effect on the next save in the same session, with no restart.

### Final configuration

Matcher (unchanged), as stored in `.kiro/hooks/on-save-quality.json`:

```text
"(^|[\\\\/])(app|components|lib)[\\\\/].*\\.(tsx?|css)$"
```

After JSON parsing, the regex is `(^|[\\/])(app|components|lib)[\\/].*\.(tsx?|css)$`.

Commands:

- Format on save: `node scripts/hook-file.mjs format:file`
- Lint on save: `node scripts/hook-file.mjs lint:file`

`scripts/hook-file.mjs` reads `file_path` from the STDIN JSON and runs `npm run <script> -- <file_path>`. It accepts only `format:file` and `lint:file`, forwards the script's output and exit code, and never writes the file. To keep the path away from shell parsing, it calls npm through `node npm-cli.js` with no shell. If the STDIN is not JSON, has no `file_path`, or names an unknown script, it prints a `[hook-file]` message and exits 1. Both hooks still run the package scripts `format:file` and `lint:file` (Requirement 21.4).

### Independent command checks (shell)

| Command                                                           | Exit                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------- |
| `npm run format:file -- "app/page.tsx"`                           | 0 (`unchanged`)                                             |
| `npm run lint:file -- "app/page.tsx"`                             | 0                                                           |
| `npm run format:file -- "C:\workplace\mateklamar\app\page.tsx"`   | 0 (`unchanged`)                                             |
| `npm run lint:file -- "C:\workplace\mateklamar\app\page.tsx"`     | 0                                                           |
| `hook-file.mjs format:file` with the observed payload piped in    | 0                                                           |
| `hook-file.mjs lint:file` with the observed payload piped in      | 0                                                           |
| `hook-file.mjs lint:file` with `{}` piped in                      | 1, `[hook-file] hook event has no file_path`                |
| `hook-file.mjs build`                                             | 1, rejected script name                                     |
| `hook-file.mjs lint:file` with a missing `app\does-not-exist.tsx` | 2, ESLint "No files matching the pattern", output forwarded |

### Matcher checks

The regex was read with `JSON.parse` from the hook file. Both hooks use the same matcher.

| Path                                                                           | Result                                    |
| ------------------------------------------------------------------------------ | ----------------------------------------- |
| `app/page.tsx`                                                                 | match                                     |
| `C:\workplace\mateklamar\app\page.tsx`                                         | match                                     |
| `c:\workplace\mateklamar\app\page.tsx` (observed form)                         | match                                     |
| `app/globals.css`, `lib/game/reducer.ts`, `components/HorrorLanding.tsx`       | match                                     |
| `.kiro\skills\x.ts`, `.kiro/skills/x.ts`                                       | no match                                  |
| `.claude\skills\brainstorming\scripts\helper.js`                               | no match                                  |
| `scripts/hook-file.mjs`, `myapp/page.tsx`, `app/page.tsx.bak`                  | no match                                  |
| `.claude\skills\x\app\y.ts`, `.kiro\skills\x\lib\y.ts`                         | match (nested folder, expected by design) |
| `C:\workplace\mateklamar\node_modules\@babel\types\lib\index.d.ts` (real file) | match (nested folder, expected by design) |

### Surprises

- `{{filePath}}` is not substituted in command hooks on this Kiro build. The path arrives only in the STDIN JSON as `file_path`.
- Nested matches in `.kiro`, `.claude`, and `.agents` are skipped cleanly. On `.claude\skills\brainstorming\scripts\helper.js`, `format:file` exited 0 without writing, and `lint:file` exited 0 with an "ignored" warning. The file hash did not change.
- Nested matches inside `node_modules` are not fully clean. On the real `node_modules\@babel\types\lib\index.d.ts`, `lint:file` exited 0 with an "ignored by default" warning. But `format:file` exited 2 with `[error] No matching files`, because Prettier skips `node_modules` before matching. The file was not modified. The only effect is a reported hook failure if the agent ever saves a file inside `node_modules`.

## Checkpoint 5 results

Results below come only from commands run for task 5 (Checkpoint: foundation).

- Date: 2026-12-01
- Environment: Windows, PowerShell, Node.js v24.13.1, npm 11.8.0, 4 logical processors. No other task was running.
- Source change: `lib/game/invariant.property.test.ts` only (see "Flaky property test"). No lint-disable comments, type-check suppressions, or skipped or exclusive tests were added.

### Gates

| Command                       | Exit code | Key output                                                                                                                                                |
| ----------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`               | 0         | `tsc --noEmit` and `eslint .` printed no diagnostics. Vitest v5.1.2: `Test Files 21 passed (21)`, `Tests 201 passed (201)`, 47.08 s; 0 failed, 0 skipped. |
| `npm run build`               | 0         | Next.js 16.4.6 (Turbopack), Cache Components and Partial Prefetching enabled; compiled in 7.0 s; 4/4 static pages generated.                              |
| `npm run format:check`        | 0         | `All matched files use Prettier code style!`                                                                                                              |
| `npm ls --depth=0`            | 0         | Lists the 5 runtime and 18 dev packages from `package.json`, plus 2 extraneous packages (below).                                                          |
| `npm ls --depth=0 --omit=dev` | 0         | `@gsap/react@2.1.2`, `gsap@3.15.1`, `next@16.4.6`, `react-dom@19.3.0`, `react@19.3.0`, plus the 2 extraneous packages.                                    |

Build route summary:

```text
Route (app)
┌ ○ /
└ ○ /_not-found
○  (Static)  prerendered as static content
```

Runtime dependencies: the `dependencies` keys in `package.json` are exactly `@gsap/react`, `gsap`, `next`, `react`, `react-dom`. `npm ls` also flags `@emnapi/runtime@1.11.3` and `@img/sharp-wasm32@0.35.5` as `extraneous`. Neither is declared in `package.json`. Both appear in `package-lock.json` with `"optional": true`, and no package in the lockfile currently declares `@img/sharp-wasm32` as an optional dependency, so they are leftover optional installs in `node_modules`. They were left in place; `npm prune` would remove them.

### Flaky property test

Symptom from task 3.4: one `npm run test` run failed `lib/game/invariant.property.test.ts` > "keeps solved, challengeIndex, intensity, and attempts sound after every event, and invalid events are no-ops" while other agents were running tests on the same machine.

Before the fix:

| Run                                                               | Result                                                                                                  | Property test duration                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `npx vitest run lib/game/invariant.property.test.ts`, 10 runs     | 10/10 exit 0, 3/3 tests each                                                                            | 1364 to 1967 ms                         |
| `npx vitest run`, 2 sequential full-suite runs                    | 2/2 exit 0, 201/201 tests each                                                                          | 1486 ms and 2630 ms                     |
| `npx vitest run`, 3 full suites started at once (PowerShell jobs) | 1 passed, 2 exited 1 with `TestTimeoutError: Test timed out in 5000ms` on this test only, 200/201 tests | 4716 ms (pass), 5084 and 5745 ms (fail) |

Root cause: the Vitest default 5000 ms test timeout under CPU load. No fast-check seed or counterexample was printed, because the property never failed an assertion. A one-off profile (100 samples, seed 42, 8422 events) split the time as: stream generation 34 ms, `Object.freeze` plus `transition` plus `isNoOpEvent` 11 ms, and the per-field `expect` calls 1329 ms for 96,558 calls. About 96% of the test's time was `expect` overhead, so concurrent load pushed it past 5000 ms.

Fix: the soundness checker now uses plain comparisons and throws an `Error` naming the broken rule and the full state. The rules, `numRuns: 100`, the 0 to 200 event streams, the deep freeze, and the no-op identity check are unchanged, and no timeout was raised. The arbitraries and the reducer were not changed.

Red-green check: with `transition` temporarily changed to return `{ ...state }` for a no-op `START`, the property failed with `seed: 535179146, path: "1:1:1:3:4:9"`, counterexample `{"total":4,"events":[{"type":"START"},{"type":"START"}]}`, and the message `no-op {"type":"START"} returned a new state from {"phase":"descent",…}`. The mutant was then reverted. The existing mutant test ("skip the first solved increment") still passes, so the solved check also still fails a broken reducer.

After the fix:

| Run                                                           | Result                         | Property test duration |
| ------------------------------------------------------------- | ------------------------------ | ---------------------- |
| `npx vitest run lib/game/invariant.property.test.ts`, 10 runs | 10/10 exit 0, 3/3 tests each   | 48 to 319 ms           |
| `npx vitest run`, 3 full suites started at once               | 3/3 exit 0, 201/201 tests each | 127, 157, and 185 ms   |

### Observations

- Vitest still prints the `vite-tsconfig-paths` redundancy warning. It is a warning only.
- Vitest reports that jsdom was created 21 times (96.80 s, 75% of tracked time) and suggests `pool: 'vmThreads'` or `isolate: false`. Not changed in this task.

### Audio silence property timing

- Date: 2026-12-02. Windows, PowerShell, Node.js v24.13.1, 4 logical processors. Task 7.5 was running on the same machine.
- Test: `lib/audio/silence.property.test.ts` > "creates no context and starts no sound without a gesture, then creates exactly one context" (Property 13).

Symptom: `TestTimeoutError: Test timed out in 5000ms`, in the full suite and once in isolation.

Before the fix:

| Run                                                         | Result                | Test duration       |
| ----------------------------------------------------------- | --------------------- | ------------------- |
| `npx vitest run lib/audio/silence.property.test.ts`, 5 runs | 4 passed, 1 timed out | 3515 to 5031 ms     |
| Same file, 3 runs started at once (PowerShell jobs)         | 3/3 timed out         | 5054, 5214, 5290 ms |

Root cause: a one-off instrumented copy (seed 42, 100 runs, 930 steps) took 7649 ms with the timeout lifted. The manager calls took 6190 ms, and 5735 ms of that was the first `unlock` or `unmute` of each run (86 calls). That first gesture builds the graph, which fills the reverb impulse (2 × 2.4 s) and the noise loop (3 s) at the fake's default 48 kHz, about 65 ms per run. The `setTimeout(0)` settle after each `unmute` took 1060 ms for 109 calls (about 10 ms each on Windows timers). `expect` calls took 302 ms and the `fake.events` rescans 25 ms. With the fake at 3000 Hz, the same profile fell to 2412 ms, and the settle then dominated.

Fix, in the test file only:

- The fake context runs at 3000 Hz, the lowest rate Web Audio supports. No check reads a sample.
- The settle uses `setImmediate`. The fake's `resume()` resolves at once, so the `unlock()` chain is microtasks only and drains before it.
- Per-step checks are plain comparisons that throw an `Error` naming the broken rule, the step index, the step, and the model.
- An event tracker reads `fake.events` once with a cursor instead of rescanning the log for `factoryCalls()`, `playing()`, and start counts.

`numRuns: 100`, the generators, and every rule are unchanged. No per-test timeout was added. The manager and the fake were not changed.

Red-green check: with the `isEnabled()` guard removed from `startVoice` in `HorrorAudioManager.ts`, the property failed after 6 tests (`seed: 400789893, path: "5:1:3:2"`), counterexample `["unset",[{"call":"unlock"},{"call":"startAmbience"}]]`, message `sound started while not enabled: {"index":1,"step":{"call":"startAmbience"},…}`. The guard was then restored.

After the fix:

| Run                                                         | Result                         | Test duration    |
| ----------------------------------------------------------- | ------------------------------ | ---------------- |
| `npx vitest run lib/audio/silence.property.test.ts`, 5 runs | 5/5 passed                     | 191 to 313 ms    |
| Same file, 3 runs started at once                           | 3/3 passed                     | 200, 319, 344 ms |
| `npx vitest run`, full suite                                | 36 files, 526/526 tests passed | 394 ms           |
| `npx vitest run`, 3 full suites started at once             | 3/3 passed, 526/526 tests each | 353, 425, 470 ms |

## Smoke run: core experience

Results below come only from commands run for task 9 (Checkpoint: core experience; Requirements 18.8, 20.9, 20.10, 20.11, 20.12).

- Date: 2026-12-02
- Environment: Windows, PowerShell, Node.js v24.13.1, npm 11.8.0
- Source fixes needed: none. No lint-disable comments, type-check suppression comments, or skipped or exclusive tests were added.

### Gates

| Command                | Exit code | Key output                                                                                                                                                 |
| ---------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`        | 0         | `tsc --noEmit` and `eslint .` printed no diagnostics. Vitest v5.1.2: `Test Files 56 passed (56)`, `Tests 703 passed (703)`, 190.35 s; 0 failed, 0 skipped. |
| `npm run build`        | 0         | Next.js 16.4.6 (Turbopack), Cache Components and Partial Prefetching enabled; compiled in 7.2 s; 4/4 static pages generated; `/` is `○ (Static)`.          |
| `npm run format:check` | 0         | `All matched files use Prettier code style!`                                                                                                               |

### Smoke walk

- How it ran: automated, not by hand. A throwaway Node script (outside the repository, deleted afterwards, not part of the e2e suite) drove the browser through Playwright 1.65 (`@playwright/test`). Selectors used accessible names from `lib/content/copy.ts`.
- Server: `npx next start -p 3100` as a background process against the build above. Port 3100 was confirmed free before start and after stop.
- Browser: Google Chrome 158.0.8127.89 (headless, Playwright `chrome` channel), viewport 1440×900. Playwright's bundled Chromium build was not downloaded on this machine, so the installed Chrome was used.
- Sound choice: CONTINUE WITHOUT SOUND.
- Wrong answer used: option `a` of Challenge I ("The Forbidden Door"; correct is `b`).

| Step               | Result | Observed                                                                                                                                                         |
| ------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Entrance        | pass   | Exactly one `<h1>`, text `MATEKLAMAR`, visible. ENABLE SOUND and CONTINUE WITHOUT SOUND both visible.                                                            |
| 2. Sound choice    | pass   | After CONTINUE WITHOUT SOUND, START YOUR NIGHTMARE was visible and focused. `sessionStorage['mateklamar.sound']` was `disabled`.                                 |
| 3. START           | pass   | `scrollY` moved from 0 to 900 (the descent scroll). The "The Forbidden Door" heading was present; no "The Whispering Room" heading was in the DOM.               |
| 4. First challenge | pass   | The answer group named by the question held 4 enabled buttons.                                                                                                   |
| 5. Wrong answer    | pass   | A `role="dialog"` named "Jump scare" with `aria-modal="true"` was visible 79 ms after the click. Option `a` showed `data-marker="incorrect"`.                    |
| 6. Scare → retry   | pass   | "Try again" appeared about 2653 ms after the click and had focus. Enter closed the dialog; focus landed on option `a` of the same Challenge; options re-enabled. |

Console errors (`console` type `error` and `pageerror`): none.

### Observation

- At load, before any interaction, `document.activeElement` was `<body>`, not ENABLE SOUND as the design.md focus map's "Load" row says. No smoke step checks this. The accessibility audit (task 14), which walks every focus-map row, should confirm it. Browsers often keep initial focus on `<body>` on page load regardless of script, so check it with a real keyboard before treating it as a defect.
