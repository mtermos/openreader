# refactor/local-only: a single-user local app

Status: approved; phase 1 in progress.

## Goal

OpenReader becomes a single-user app on the owner's own computer:

- the desktop app (Electron), and
- the same app in a browser on localhost (`pnpm dev` / `pnpm start`),

both with **no sign-in**. Hosting, multi-user and SaaS surfaces go. A future
phone app will connect to the desktop over Wi-Fi, so the public v1 API and its
token auth stay.

Owner decisions (2026-12-12):

- Desktop + local browser, no login.
- Phone connects to desktop later: keep `/api/v1`, OAuth tokens, DCR and the
  device grant.
- Remove the MCP / AI-assistant integration.

## What stays (and why)

- Next.js control plane, embedded compute worker, NATS, `weed mini`, SQLite.
  The playback architecture and its invariants are untouched.
- The worker token and credential-broker boundary (`/api/internal/compute/*`).
  The embedded worker uses it for credentials, limits, storage and maintenance;
  bootstrap generates the tokens. Only the *external* worker mode goes.
- Better Auth for sessions and the OAuth provider. Every data table is keyed by
  user id, so one real owner `user` row stays (the existing `desktopOwner`
  record).
- `/api/v1`, OAuth (JWT, consent, device grant, DCR), Connected apps (minus
  MCP), reader presence: needed by the phone later and by the browser
  extension now.
- Admin sections that are not multi-user: Providers, Local voices, Features,
  Maintenance, tasks. The owner is always admin.
- Server-side worker safety and provider-capacity limits (they protect the
  machine, not a billing plan).

## Phases

Each phase ends with `pnpm exec tsc --noEmit`, the worker typecheck, the full
Vitest suite and a manual check in the browser. One commit per phase.

### 1. No sign-in: the local owner everywhere

- Add a local-owner session endpoint to the `desktop-owner.ts` plugin
  (`GET /api/auth/desktop/local-session?next=…`): reuse `ensureDesktopOwner()`,
  mint the normal Better Auth session cookie, 302 to a same-origin path.
  Required checks, all new:
  - `Host` must be the app's own loopback host:port (DNS-rebinding defence);
  - `Sec-Fetch-Site` `none`/`same-origin` and `Sec-Fetch-Mode: navigate`;
  - the server stays bound to `127.0.0.1`.
  Accepted trade-off (already true for desktop): any local process that can
  reach the port can act as the owner. Web pages cannot.
- `proxy.ts`, `AuthLoader` and `/signin` send a cookieless visitor to that
  endpoint; `/` redirects to `/app`.
- The owner is created on first start, so `AUTH_SECRET`/`BASE_URL` stay the
  only required settings; bootstrap admin env goes.
- Delete: sign-up, sign-in form, forgot/reset password, verify email pages;
  account email (Resend settings, delivery, worker email job, broker route);
  bootstrap admin; guest/anonymous sessions, claim-data, guest retention;
  signup policy, per-IP creation limits; OIDC and GitHub sign-in; Admin →
  Users, Access, Limits (panels, routes, settings keys); per-user/site usage
  buckets of compute limits (admission becomes a pass-through, callers kept
  simple).
- Collapse `installProfile`: one profile, so its branches and
  `pnpm check:install-profile` go.
- No schema migration: unused columns/tables stay until a later, explicit
  cleanup migration (owner approval needed for that).

### 2. Remove MCP

- `src/app/api/mcp`, `src/lib/server/mcp/*`, the MCP protected-resource route,
  `signUploadLink` and its dead upload-link branch, `@modelcontextprotocol/server`
  (and `zod` if nothing else in `src/` uses it), MCP tests and snapshot.
- MCP-only parts of `oauth.ts` (resource, audiences, CIMD profile), the
  Connected apps MCP address/snippets, CIMD + client-logo (only the hosted
  extension origin used them).

### 3. Remove hosting

- Vercel: `vercel.json`, `docs-site/vercel.json`, analytics, cookie banner,
  privacy onboarding step, `/api/admin/tasks/tick` + `CRON_SECRET`, `VERCEL`
  branches (keep the in-process scheduler), the `'cloud'` compute location.
- Public site: landing page, download/privacy/policies pages, OG images,
  robots, sitemap, iOS banner, region gate (`RICHARDRDEV_PRODUCTION`).
  `/extension/releases.json` is used by the extension banner: move or drop it
  with the extension decision.
- Docker: `Dockerfile`s, `examples/docker`, `compose*` scripts,
  `docker-publish.yml`; repoint the acknowledgements script and the
  boundary tests at `desktop/runtime-binaries.json`; Playwright CI fetches
  `weed` without Docker.
- External worker mode (`COMPUTE_WORKER_URL`, `COMPUTE_WORKER_PUBLIC_URL`,
  `NATS_CREDS`, worker Dockerfile, preflight's external branch).
- External S3 fallback: `weed` becomes required for local runs (fetched like
  desktop's pinned binary if missing).
- v4 upgrade notice and `runV4Decommission` (it scans storage on every start).
  The SQLite v4→v5 migrations stay. **Needs the owner to waive the AGENTS.md
  rule about preserving the v4 upgrade.**

### 4. SQLite only

Remove Postgres: `schema_*postgres.ts`, `migrations/postgres`, `pg`,
`withAdvisoryLock` (SQLite path kept), and the ~20 `POSTGRES_URL ? x :
JSON.stringify(x)` branches, each collapsed to its SQLite side. Wide but
mechanical; the SQLite migration journal is untouched.

### 5. Docs

- `docs-site/` goes, or shrinks to a README section (owner decision). Four
  tests write or read `docs-site/` files and are repointed or removed. The
  in-app changelog reads the hosted docs feed: point it at GitHub releases or
  drop it.
- Rewrite AGENTS.md and the knowledge docs to the new shape; fold this file
  into them and delete it before merge.

## Progress

- Phase 1 done: `local-owner.ts` signs a loopback browser in as the owner
  (adopting the existing account, an admin first); accounts, email, guests,
  bootstrap admin, Users/Access/Limits and storage quotas are gone;
  `installProfile` became the presentation-only `desktopApp` flag (Electron
  protocol handoff, extension offer, library-folder text, bundled programs),
  guarded by `pnpm check:desktop-app`. Per-user compute limits were already off
  by default; the admission engine is untouched. Vitest: 2221 passed.
- Phase 2 done: MCP route, server, protected-resource metadata, signed upload
  links, CIMD, client logos and the "verified" app identity are gone; every app
  is an unverified DCR client. OAuth issues tokens only for `/api/v1`. A stale
  `/api/mcp` `oauth_resource` row and consents naming it stay in old databases
  (no migration); `oauthGrantPolicy` refuses any token for it. The extension
  dropped its hosted CIMD client ID and always registers. Docs: `/reference/mcp`
  redirects to Connected apps.
- Phase 3 done: Vercel (config, cron tick route, `VERCEL` branches, the
  `'cloud'` compute location, `@vercel/analytics`), the public site
  (`src/app/(public)`, robots, sitemap, OG images, iOS banner, region gate),
  Docker (Dockerfiles, `examples/docker`, `compose*` scripts,
  `docker-publish.yml`), external worker mode (`COMPUTE_WORKER_URL` override,
  `COMPUTE_WORKER_PUBLIC_URL`, `NATS_CREDS*`), external S3 and presigned
  transport (`S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_BROWSER_TRANSPORT`,
  `S3_AUTO_CREATE_BUCKET`, `USE_EMBEDDED_WEED_MINI`, the
  `@openreader/runtime-config/storage-transport` module, the preview presign
  route, `@aws-sdk/s3-request-presigner`) and the v4 notice/decommission are
  gone. Bootstrap always runs `weed mini` and the worker on loopback, and stops
  with a preflight error when `weed` or `nats-server` is missing. The extension
  offers link to the GitHub releases page. Playwright CI installs `weed` and
  `nats-server` from `desktop/runtime-binaries.json` with SHA-256 checks. The
  OpenAPI spec lost the 307/303 storage redirects of the two file downloads.
- Phase 4 done: SQLite only. `migrations/postgres`, the Postgres schemas,
  `drizzle.config.pg.ts`, the node-postgres migrator/driver/transaction paths,
  `advisory-lock.ts` (only the audiobook lock used it; the in-process queue
  stays), `AUDIOBOOK_BUSY` and its retry, `pg`/`@types/pg` and every
  `POSTGRES_URL` branch are gone; JSON columns are written with
  `JSON.stringify` as SQLite did. `migrations/sqlite` is untouched.

## Remaining work found along the way

- The Playwright suite still signs in through the deleted form and seeds a
  bootstrap admin (`tests/e2e/bootstrap-admin.setup.ts` and helpers): rebuild
  its setup around `/api/auth/local/session` before merge.
- AGENTS.md and `DESKTOP_SINGLE_OWNER.md` still describe `installProfile` and
  the account flows (phase 5).
- The v1 `Me` schema keeps an optional `storageLimit` that is never sent, and
  `isAnonymous` plumbing stays in the principal and `/me` (public contract).

## Not in scope

- A phone app (later; it will use `/api/v1` with OAuth device pairing).
- Replacing Next.js/NATS/SeaweedFS with something lighter.
- Dropping now-unused DB columns/tables.

## Settled (2026-12-12)

- Browser extension: keep (it shares the pairing the phone will use).
- v4 upgrade: rule waived; remove the notice and the startup purge, keep the
  SQLite migrations.
- `docs-site/`: delete; a short README section replaces it, and the in-app
  changelog reads GitHub releases.
- Plan approved; phases run in order, one commit each.
