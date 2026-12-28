# Browser Testing

How the Playwright suite is written and run. The suite was rebuilt from a clean
slate in 2026: no old spec, helper, selector or wait was carried over.

## Writing a test

Every new browser test starts from the running application, not from source:

1. Start the app with controlled data and perform the journey through the
   visible UI with computer use: click, type, select, use the keyboard, upload
   through the file input, and drag where drag-and-drop is the contract.
   Direct API calls or `page.evaluate(fetch(...))` are not user journeys.
2. Note the controls used (by role and name), route changes, intermediate
   states, the success condition and any failure or recovery state.
3. Decide what belongs in Playwright and what Vitest can own deterministically.
   Backend protocol, hashing, storage, retry and lifecycle logic belong in
   Vitest.
4. Write the smallest test that reproduces the observed journey, run it in
   every enabled browser at once, and fix the product (or the test) at the
   boundary that is actually wrong. Never encode a broken state into a test.

Rules:

- Prefer accessible roles, names, labels and visible text. Use a test ID only
  when the state has no accessible representation. Never use CSS details as
  readiness signals or sleeps as proof that something finished.
- Each test owns its data and runs alone or alongside every other project.
  Collisions between browsers, owners or storage prefixes are product or
  isolation defects, never a reason to serialize.
- The app has one owner, so tests sharing the stack would share a library.
  `support/owner.ts` gives each test an owner of its own: it adds a user to the
  disposable database and makes it the recorded owner, then the page starts its
  session through the real `/api/auth/local/session` route. A lock covers only
  that moment. A session stays with the owner it was started for, so tests then
  run side by side. Start every test that needs a session with
  `openNewLibrary`, `openAsNewOwner` or `asNewOwner`.
- Shared providers and runtime settings belong to the whole app, not to an
  owner. Give a test's provider a slug and name of its own, remove it at the
  end, and never change the default provider.
- Titles say what the user accomplishes. A timeout must report the last visible
  state.
- Keep actions and assertions local to their spec. Extract a helper only when
  at least two accepted tests repeat the same action with the same
  preconditions and result, and only if failures still show the last visible
  state. A helper performs one action or observes one state, never a whole
  journey, and never injects storage, cookies, sessions or API state. The owner
  record above is the one exception; the cookie still comes from the app.
- Today's helpers are `tests/e2e/support/owner.ts` (an owner for this test),
  `onboarding.ts` (fresh context to an empty library), `upload.ts` (open the
  library chooser and pick files), `selection.ts` (select a passage with the
  mouse), `preferences.ts` (wait for the save a choice causes), `providers.ts`
  (add and remove a shared provider), `audio.ts` (skip a journey where the
  browser has no audio), `speech-server.ts` (a loopback speech and
  chat provider) and `runtime.ts` (where the disposable stack keeps its state).
  `signed-out-visit.spec.ts` and `supported-upload.spec.ts` keep their journeys
  inline because those journeys are what they test.
- The app refuses a book voice while its provider does not answer, and the
  default provider may point nowhere. A journey that picks a book's voice adds a
  provider backed by `speech-server.ts`.
- Flakes are product bugs: reproduce with `--repeat-each` and root-cause them.
  Do not add retries or loosen assertions.

## Running the suite

- `playwright.config.ts` runs fully parallel with `workers: '50%'`. Never raise
  it; 100% can freeze the development machine.
- Projects: `chromium` and `webkit` run the ordinary journeys. Firefox projects
  stay commented out while Playwright Firefox hangs at 100% CPU on macOS 27;
  restore them only after an upstream fix is confirmed with the owner.
- True generation and playback is three journeys per browser, for text, EPUB,
  and PDF with DOCX (`playback-controls.spec.ts`, projects `playback-chromium`
  and `playback-webkit`). Each project has `workers: 1`, so a browser runs one
  playback journey at a time. These projects are local-only: CI has no TTS
  service.
- The playback projects use the default provider, which is the one `API_BASE` in
  `.env` names. With no TTS server running, seed the built-in voice instead by
  setting `RUNTIME_SEED_JSON` for the run:
  `{"version":1,"runtimeConfig":{"defaultTtsProvider":"kokoro"},"providers":[{"slug":"kokoro","displayName":"Kokoro","providerType":"kokoro-local"}]}`
- Playwright's WebKit for Windows cannot play or decode audio, so journeys that
  need sound skip there through `skipWithoutAudio`. They run in WebKit on macOS
  and Linux.
- The DOCX journeys need LibreOffice's `soffice` on `PATH`. Its Windows
  installer does not add it.
- `study-playback.spec.ts` also generates and plays real audio, in the ordinary
  projects and in CI. It adds its own provider that points at `speech-server.ts`,
  so it needs no TTS service: the voice is silence of a known length. Use that
  server for a journey that needs real playback but not a real voice. Voice
  quality and word timing still belong to the playback projects.
- Playwright owns its stack (`pnpm build`, then `pnpm start` on port 3003, with
  state under `tests/results/runtime`). Never start a manual stack alongside
  it, and confirm port 3003 is free afterwards.
- CI (`.github/workflows/playwright.yml`) sets `failOnFlakyTests` and two
  retries, so a retry that passes still fails the run. It installs `weed` and
  `nats-server` from `desktop/runtime-binaries.json` with SHA-256 checks, caches the
  checksum-verified PDF layout model and prepares it before the tests, installs
  `libreoffice-writer-nogui` from Canonical's archive with apt retries, and
  uploads the report and `tests/results/` under a run-attempt-specific artifact
  name, even on failure. Vitest runs in its own workflow.
- Assertions must not depend on OS rendering details: CI LibreOffice paginates
  the DOCX fixture differently from macOS, so the DOCX journey checks for a
  multi-page document rather than a page count.
- For worker logs while diagnosing, temporarily set `stdout: 'pipe'` on
  `webServer`. Do not set `DEBUG=pw:webserver`, because `weed mini` parses
  `DEBUG` and exits. Traces land in `tests/results/<test>/trace.zip`.
