# OpenReader Agent Guide

This file gives future coding agents the durable context needed to work safely
and effectively in this repository. Read the relevant documents in `knowledge-docs/`
before changing an architectural boundary. Never place passwords, API keys,
database URLs, or other secrets in this file, commits, logs, or PR text.

## Project

OpenReader is a single-user, local document reader with synchronized
text-to-speech playback for EPUB, PDF, TXT, Markdown, and DOCX. It runs on the
owner's own computer, as the desktop app (Electron) or in a browser at
`http://127.0.0.1:3003` (`pnpm dev` / `pnpm start`), with no sign-in. It supports
progressive generation, a durable reusable document-audio timeline, word-level
alignment, PDF layout analysis, previews, and audiobook export.

This repository is mtermos's local-only fork of `richardr1126/openreader`
(remote `upstream`). Hosting, multi-user accounts, Postgres, Docker, the docs
site and the MCP server were removed on purpose; do not reintroduce them.
Existing SQLite databases (including ones upgraded from v4) must keep opening:
`packages/database/migrations/sqlite` is migration history, never rewritten.
Delete superseded code rather than retaining duplicate logic or dead fallback
paths.

The owner tags releases. Do not bump the root package version or tag a release
unless asked.

## Architecture Boundaries

- Next.js is the authenticated control plane. It owns the owner's session, SQL
  (SQLite), authorization, provider configuration, and bounded operation
  creation.
- The compute worker is the heavy/long-running data plane. It owns parsing,
  layout analysis, TTS generation/alignment, derived artifacts, and cleanup.
  Bootstrap always runs it embedded, on loopback.
- NATS JetStream carries durable operation/job state and events.
- Object storage is SeaweedFS (`weed mini`), run by bootstrap on loopback.
  Browsers get file bytes through app or worker routes, never presigned URLs.
- The worker must not query the application database. It obtains provider
  execution configuration, and runs the few SQL steps it needs (limits, storage
  usage, maintenance), through the authenticated app-owned broker routes under
  `/api/internal/compute/` (`pnpm check:compute-boundary`).
- Provider credentials must never appear in NATS jobs, operation state, events,
  logs, browser responses, or artifacts.
- Keep the six authentication boundaries distinct
  (`knowledge-docs/AUTHENTICATION.md`):
  1. browser to Next.js: Better Auth session cookie for the local owner,
     started by `GET /api/auth/local/session` (loopback `Host` allowlist and
     Fetch Metadata guard; `knowledge-docs/LOCAL_OWNER.md`);
  2. Next.js to worker: `COMPUTE_WORKER_TOKEN`;
  3. client to worker audio, operation events and reader commands: short-lived
     HMAC tickets signed for distinct purposes;
  4. worker to app broker: `COMPUTE_CREDENTIAL_BROKER_TOKEN`;
  5. desktop shell to Next.js: per-launch `DESKTOP_LAUNCH_TOKEN`, exchanged at
     `POST /api/auth/desktop/session` for a boundary-1 owner session. Unset
     everywhere except the desktop app; the route is then absent. Embedded
     services never receive it (`packages/bootstrap` filters it).
  6. connected apps to Next.js v1: OAuth access token (DCR clients, auth code
     with PKCE or device grant), bound to this instance's `/api/v1` resource and
     approved scopes. OAuth tokens cannot authenticate private/admin routes or
     worker services. Disconnecting an app revokes its consent and refresh
     access; JWT verification checks the current grant.
- The server binds `127.0.0.1`. Any local process that can reach the port can
  act as the owner (as with the desktop app); web pages cannot. Do not weaken the
  Host or Fetch Metadata checks.
- `desktopApp` (true when `DESKTOP_LAUNCH_TOKEN` is configured) is a derived,
  presentation-only fact. It must never take part in authorization;
  `pnpm check:desktop-app` keeps it out of `src/app/api/**`,
  `src/lib/server/auth/**` and `src/proxy.ts`.
- Provider ciphertext is encrypted with `AUTH_SECRET`; do not invent a second
  at-rest key without a complete migration.

Knowledge docs (current behavior):

- `knowledge-docs/PLAYBACK_ARCHITECTURE.md`
- `knowledge-docs/READER_BOOTSTRAP.md`
- `knowledge-docs/READER_SETTINGS.md`
- `knowledge-docs/READER_ANNOTATIONS.md`
- `knowledge-docs/OPERATION_EVENT_STREAMS.md`
- `knowledge-docs/PDF_LAYOUT.md`
- `knowledge-docs/TTS_PROVIDERS.md`
- `knowledge-docs/AUTHENTICATION.md`
- `knowledge-docs/LOCAL_OWNER.md`
- `knowledge-docs/COMPUTE_LIMITS.md`
- `knowledge-docs/CODEBASE_CONVENTIONS.md`
- `knowledge-docs/BROWSER_TESTING.md`
- `knowledge-docs/BROWSER_EXTENSION.md`
- `knowledge-docs/DESKTOP_SHELL.md`
- `knowledge-docs/PUBLIC_API.md`
- `knowledge-docs/READER_AGENT_CONTEXT.md`
- `knowledge-docs/LANGUAGE_STUDY.md`
- `knowledge-docs/VITEST_ISSUES.md`: tests that do not yet prove behavior, for the Vitest refactor
- `knowledge-docs/prs/`: one file per in-progress or planned PR (see Collaboration Preferences)

## Playback Invariants

Playback behavior matters more than making a test pass or making a file short.
Preserve these contracts:

- A document has one durable canonical playback timeline. Cached/generated
  ranges remain visible and reusable across pause, seek, section changes,
  reloads, and export.
- A seek or resume must not discard the timeline or create a replacement
  playback session merely to restart audio. Refill jobs may change internally,
  but the canonical session/cache identity remains stable.
- Pause, cancellation, and superseded location changes must stop or supersede
  unnecessary forward generation. They must not leave stale generation running.
- Playback should generate far enough ahead to stay smooth under real network
  latency, while remaining responsive to a changed cursor.
- Readiness and progress should use existing SSE state rather than new polling
  loops. Avoid parallel sources of truth.
- The UI must distinguish preparing/loading/buffering from actually playing.
  Never show “playing” during a silent generation wait.
- Word highlighting must follow audio timestamps closely, especially in EPUB.
  PDF highlighting is a useful known-good comparison.
- Audio streaming must remain bounded and backpressure-aware; do not buffer an
  entire document or many whole segments in worker memory.
- Stalled-stream recovery reopens the same session only when the SSE read model
  proves cached audio is available. It must not spin or create new sessions.

The client playback controller was deliberately simplified on `main`: browser
audio lifecycle, seek policy, projection, foreground SSE/cursor ownership, and
recovery have separate owners. Do not reintroduce manual competing processing
flags, independent seek polling, duplicate cursor writers, or scattered teardown.

## Testing Workflow

Commands:

- `pnpm test` runs all Vitest projects on a migrated temporary SQLite database,
  never `docstore/`. Each app test file gets its own copy
  (`tests/unit/setup-env.ts`).
- `pnpm test:e2e` runs Playwright.
- `pnpm exec tsc --noEmit` checks the application.
- `pnpm --dir packages/compute-worker exec tsc --noEmit` checks the worker.
- `pnpm build` is the production build and lint/type gate.
- `pnpm lint`, `pnpm lint:route-errors`, `pnpm check:compute-boundary` and
  `pnpm check:desktop-app` enforce lint and boundaries.
- `pnpm --filter @openreader/browser-extension test` runs the extension's unit
  tests.
- `tests/unit/__snapshots__/openapi.json` is a reviewed copy of the served v1
  spec; rewrite it with
  `pnpm vitest run tests/unit/public-api-openapi.vitest.spec.ts -u` and review
  the diff.

Browser tests were rebuilt from a clean slate. For new or changed user journeys:

1. Run the application and inspect the real visible behavior with computer use.
2. Reproduce the journey through user-facing controls.
3. Fix product defects in product code; do not encode a broken state into tests.
4. Add the smallest useful Playwright assertion, preferring roles and labels.
5. Use targeted runs only while diagnosing. Before completion, run the complete
   Vitest suite and complete Playwright matrix.

Current Playwright policy:

- Tests are fully parallel with `workers: '50%'`. Never change this to 100%; it
  can freeze the development machine.
- Chromium and WebKit are enabled.
- Firefox projects remain present but commented out because Playwright Firefox
  hangs at 100% CPU on macOS 27. Do not silently re-enable Firefox, replace the
  local matrix with Linux, or Dockerize it as a workaround. Revisit only after
  confirming an upstream fix with the owner.
- True generation/playback coverage is three journeys per enabled browser (text,
  EPUB, and PDF with DOCX). Each playback project has `workers: 1`, so at most
  one playback journey runs per browser.
- True playback cases do not run in GitHub CI because CI lacks the external TTS
  service; ordinary browser journeys still run there.
- As of 2026-12-28 the expected clean result is 2216 passing Vitest tests (4 skipped).
  Playwright lists 136 tests: on Windows 128 pass and 8 skip (six because its
  WebKit has no audio, two because only Chromium loads the browser extension).
  Each test gets an owner of its own (`knowledge-docs/BROWSER_TESTING.md`).
  Treat counts as a checkpoint, not a rule preventing legitimate new coverage.
- A flaky test is a product bug to root-cause, never to retry or loosen. First
  rule out an overloaded machine: on the owner's 6-core Windows computer six
  workers hold the CPU at 100% and different waits run out each time, while
  `pnpm test:e2e --workers=3` passes cleanly in about the same time. Run nothing
  else beside the suite.

## Local Stack Discipline

Port 3003 belongs to one app stack at a time. Duplicate stacks have repeatedly
caused conflicts, high CPU, misleading failures, and overheating.

- Before starting a stack or E2E run, check whether port 3003 is already in use.
- Playwright owns and tears down its own stack. Do not start a manual stack
  before `pnpm test:e2e`.
- Never run a manual stack and the Playwright stack simultaneously.
- The owner may already have a dev server on port 3003 or a TTS server running
  in a terminal. Do not kill or restart processes you did not start.
- Stop only the exact servers/processes launched for the current task.
- Avoid broad process-killing commands and repeated stack restarts.
- When manual testing is genuinely needed, use the owner's normal `pnpm build`
  then `pnpm start` flow (or `pnpm dev`, if one is not already running).
- Start that stack from the shell as a background command, then open its URL
  in the browser. Do not use the desktop app's preview server tool or
  `.claude/launch.json`: it stops the session to ask for approval in the
  Documents folder.
- After tests, confirm port 3003 is free. Do not leave background stacks unless
  the owner explicitly asks to smoke-test one.

## Code and Cleanup Preferences

- Prefer deletion and one clear owner over adapters, aliases, compatibility
  layers, duplicate state, or dead code.
- Extract by cohesive ownership, not merely line count. Moving complexity to a
  new file is not itself simplification.
- Do not add a library, state machine framework, schema column, environment
  variable, or architectural layer without demonstrating that it is necessary.
- Ask before a schema addition or migration whose need is not already explicit.
- When replacing a route or protocol, remove its implementation, callers,
  schemas, generated types, tests, and active documentation together.
- Preserve Playwright dependencies, scripts, configuration, and GitHub workflows;
  the suite is active even when individual cases are being replaced.
- Preserve user changes in a dirty worktree. Inspect and checkpoint them before
  broad deletion or refactoring.
- Use `apply_patch` for edits and `rg`/`rg --files` for searches.
- Prefer product fixes over unusual test setup or assertions tailored to bugs.

## Collaboration Preferences

- Be direct about the observed failure, its evidence, and the actual fix. Avoid
  vague status messages or repeatedly saying a test is “some EPUB thing.”
- Do not claim a platform has no fix without verifying it. Do not substitute an
  unwanted workaround for the requested environment.
- Work efficiently: avoid repeated server startups, unnecessary selective runs,
  redundant polling, and live GitHub watchers. Use bounded status checks.
- Explain material architecture or data-model decisions before expanding scope.
- If behavior regressed, compare recent commits and the `knowledge-docs/` documents before
  redesigning it; many playback invariants were solved and documented already.
- Use the browser and logs together for product diagnosis. Real provider latency
  and event delivery can expose issues that a fast fixture hides.
- Commit only when requested, using a concise conventional message. Before a PR
  merge, inspect all inline/general comments and checks, fix valid findings,
  revalidate, then squash-merge. Version bumps, tags and releases are the
  owner's: do not bump the root package version or tag unless asked.
- An in-progress or planned PR keeps its plan and remaining work in
  `knowledge-docs/prs/<branch>.md`.
  As part of the PR, before it merges, fold whatever stays true into the parent
  knowledge docs, written as current behavior rather than a log, and delete the
  PR file. Nothing under `knowledge-docs/prs/` should outlive its PR.

## Desktop App

- `desktop/` is a separate pnpm project (Electron + electron-builder) outside the
  root workspace. It stages the runtime `pnpm start` runs, with `weed`,
  `nats-server`, ffmpeg and Node.js bundled, for the host platform
  (`pnpm --dir desktop run stage`, after the production build with
  `OPENREADER_DESKTOP_BUILD_VERSION` set from `desktop/package.json`) and packages it
  (`pnpm --dir desktop package`). See `knowledge-docs/DESKTOP_SHELL.md`.
- The shell adds no server code and no environment variables beyond
  `DESKTOP_LAUNCH_TOKEN`; it configures the runtime through existing settings.
- Bundled binaries are pinned by SHA-256 (`desktop/runtime-binaries.json`,
  `packaging/ffmpeg/manifest.json`). Never ship `.env*` from the checkout.
- The desktop runtime picks free app ports, and bootstrap moves any of
  `weed mini`'s internal ports that are taken, so desktop can run beside a dev
  stack. Keep weed's admin UI off: its server ignores `-ip.bind`.
- The Help menu links to this repository's README; the in-app changelog and the
  extension offers read GitHub releases of the repository named in
  `src/lib/shared/repository.ts`.

## Startup Configuration

- `packages/bootstrap` owns startup for `pnpm dev`, `pnpm start` and desktop.
  `preflight.mjs` reports every configuration problem at once and exits:
  `AUTH_SECRET` and `BASE_URL` are required, `weed` and `nats-server` must be on
  `PATH` (desktop bundles them), and a desktop launch token must be long enough.
- Bootstrap starts `weed mini`, embedded NATS and the compute worker on
  loopback, generates the worker and broker tokens per start when unset, and
  stops them on exit. Data lives under `docstore/` by default.
- `runtime-secrets.mjs` derives `TTS_PLAYBACK_TOKEN_SECRET` from `AUTH_SECRET`
  when unset (an explicit value wins) and keeps app-only settings
  (`AUTH_SECRET`, `SQLITE_DB_PATH`, `DESKTOP_LAUNCH_TOKEN`) out of the embedded
  services' environment. The playback secret only signs short-lived audio and
  reader-stream URLs: rotating it breaks open players and reader streams until
  they reconnect, not cached audio.
- The owner record is created or adopted on first use, so `AUTH_SECRET` and
  `BASE_URL` are the only required settings.
- **Settings → Maintenance** (`/api/admin/system-check`) is the health check.
  Prefer extending it over adding a setup wizard. The `setup` onboarding step
  (`SetupCheckModal`, before the changelog) runs the same check once per app
  version and opens only when a row is not OK.

## Current State

- Undecided, so do not change either without the owner:
  - Release links still point at upstream `richardr1126/openreader`, not this
    fork: `GITHUB_REPOSITORY` in `src/lib/shared/repository.ts`, the desktop Help
    menu (`desktop/src/menu.mjs`), the updater feed (`publish` in
    `desktop/scripts/package.mjs`) and the README. Change them all together.
  - The v1 `Me` schema keeps `storageLimit` (never sent), `isAnonymous` and
    `userType`, and the compute-limit defaults keep `audience: 'anonymous'` rows.
    Removing them breaks the public contract.
- SQLite migrations run through 0033.
  Old multi-user columns and tables stay until an explicit cleanup migration,
  which needs the owner's approval.
- Settings are one layout for every install: General (Customize, Model & Voice,
  Providers, Library and storage, Profile, Word bank, Connected apps), Advanced
  (Features, Maintenance) and About. The owner is always an admin.
- Per-user and site compute-limit policies are off by default and have no admin
  UI; worker safety and provider-capacity limits always apply
  (`knowledge-docs/COMPUTE_LIMITS.md`).
- Connected apps with `reader:read` see the open reader (`/api/v1/reader`), and
  with `reader:control` move, play or pause it (`/api/v1/reader/commands`; play
  also needs `audio:generate`). Live reader state is never stored: the worker
  asks the open tabs over plain NATS when an app asks;
  `src/lib/server/reader/presence.ts` owns it. See
  `knowledge-docs/READER_AGENT_CONTEXT.md`.
- Chapters come from the worker-extracted outline (EPUB nav/NCX, PDF bookmarks,
  Markdown headings), stored as a sidecar beside each plan. They serve the reader,
  `GET /documents/{id}/chapters` and audiobook titles.
- Audiobooks are listed with `GET /documents/{id}/audiobooks`, stopped with
  `POST .../{audiobookId}/cancel`, and deleted (request and file, never the cached
  segment audio) with `DELETE .../{audiobookId}`.
- The in-app changelog reads `https://api.github.com/repos/<repo>/releases`
  straight from the browser (`src/lib/client/changelog.ts`); a failure shows a
  link to the releases page and nothing else.
- Modals are native `<dialog>` elements through `ModalFrame` and `DrawerFrame` in
  `src/components/ui/dialog.tsx`; do not reintroduce Headless UI `Dialog`, z-index
  stacking or `afterLeave` sequencing. An open modal makes the page inert, so
  errors a user must act on show inside the dialog. Toasts stay visible above
  modals through `AboveModals` (`src/components/ui/top-layer.tsx`).
- Each reader is pinned to the PDF parser version it first opened a document
  with, until it chooses Update or redoes the layout, and the layout revision is
  part of plan identity (`knowledge-docs/PDF_LAYOUT.md`). Text in tables and
  charts is kept (#243); PDFs added since then skip it by default, and older
  PDFs keep their earlier skip list (#247).
- Language study (`knowledge-docs/LANGUAGE_STUDY.md`): the player's study tools
  live in one Study menu and one tray (`src/components/player/StudyMenu.tsx`);
  add a tool there as a row, not as a player-bar button. `/api/translate` allows
  a loopback model only to an administrator and charges a provider model to the
  `tts_synthesis` character limit; keep both.
- Study progress (the Progress page, `/app/progress`) is computed from the
  `study_days` table by `studySummary` (`src/lib/shared/study-progress.ts`).
  Store only seconds and answers per day and language; never store a streak, rest
  day, total or milestone. On a page, `StudyProgressContext` is the only owner
  that sends to `/api/user/study`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
