# The Local Owner

OpenReader has one person: the owner of the computer it runs on. There is no
sign-in form, password, account email, guest or second user. The same app runs
in two places:

- the desktop app (Electron, `knowledge-docs/DESKTOP_SHELL.md`), and
- a browser on the same computer, opening `pnpm dev` or `pnpm start` at
  `http://127.0.0.1:3003`.

Both end in an ordinary Better Auth session for the one owner. Every document,
setting, cache entry and usage record is still keyed by a user id and every
route still checks a session, so one real owner `user` row keeps all of that
unchanged. The owner is always an admin.

`src/lib/server/auth/local-owner.ts` owns the owner record, both ways in and
their checks.

## The owner record

`ensureLocalOwner()` returns the owner's user id, recording it on first use in
the `desktopOwner` row of `admin_settings` (`{ version: 1, userId }`). No
schema column holds it.

- A library that already has an account keeps it: the first call adopts the
  existing person, an admin first, then the oldest, never an anonymous user,
  the `unclaimed` data holder or an account marked for deletion.
- An empty library gets a new owner, `owner@openreader.localhost` (`.localhost`
  is reserved and never deliverable), with no credential account.
- Either way the owner becomes an active managed admin
  (`isAdmin: true, adminSource: 'managed', accessStatus: 'active'`) in the same
  transaction.
- Later calls only read the record. If the recorded row was deleted, the choice
  is made again; data owned by the old id stays with it.
- If the owner address is held by an account that cannot be adopted, the call
  fails (500) rather than taking it over.

## A browser on this computer

`GET /api/auth/local/session?returnTo=…` (`LOCAL_SESSION_URL` in
`src/lib/shared/sign-in-return.ts`) starts an owner session and redirects to
`/app` or an allowed return path. `localBrowserAllowed` keeps web pages out:

- **Host allowlist.** `Host` must be `BASE_URL`'s host or a loopback name
  (`localhost`, `127.0.0.1`, `[::1]`) on `BASE_URL`'s port. A DNS-rebound site
  sends its own host name and is refused.
- **Fetch Metadata.** When the browser sends them, `Sec-Fetch-Site` must be
  `none` or `same-origin` and `Sec-Fetch-Mode` must be `navigate`: a top-level
  navigation typed or followed inside this app, never one started by another
  site, a script fetch or a frame.
- **Loopback only.** `pnpm dev` and `pnpm start` bind `127.0.0.1`, and bootstrap
  binds the worker, NATS and `weed mini` to loopback, so other machines cannot
  reach any of them.

A refusal is a bare 403, logged as `auth.local_session.rejected`. The accepted
trade-off, the same as for the desktop app: any process on this computer that
can reach the port can act as the owner. Web pages cannot.

How a visitor arrives there:

- `src/proxy.ts` redirects `/` to `/app`, and sends a request for `/app`,
  `/pdf`, `/epub` or `/html` without a session cookie to `signInPathFor(path)`.
- `/signin` has no form. It forwards its whole query to the local session
  endpoint.
- `AuthLoader` does the same for a stale cookie, after asking the server once.
- Return paths are limited to what `signInReturnPath` allows (reader links,
  audiobook pages, `/app/upload`, `/oauth/device`). An OAuth authorization sent
  to sign in resumes at `/api/auth/oauth2/authorize` without the provider's
  signing parameters, so the provider checks the client, redirect URI and PKCE
  again and then asks for consent (`localSessionTarget`).

## The desktop shell

The shell cannot rely on a browser navigation, so it has its own way in, the
fifth authentication boundary (`AUTHENTICATION.md`):

`POST /api/auth/desktop/session` with `Authorization: Bearer <DESKTOP_LAUNCH_TOKEN>`

- **The token.** On every launch the shell's main process generates 32 random
  bytes and passes them to the app process as `DESKTOP_LAUNCH_TOKEN`. It lives
  only in the shell's memory and the app's environment: never on disk, in the
  renderer, a URL, a log or the database. A new launch makes the previous token
  worthless. Preflight refuses a value shorter than 32 characters.
- **Not configured means not present.** Without the token the endpoint is not
  registered and the path returns 404 (`desktop-launch-token.ts`).
- **Checks.** Constant-time comparison of SHA-256 digests. Any request carrying
  `Origin` or `Sec-Fetch-Site` is refused: the shell calls from its main
  process, which sends neither, and a browser page always sends one. Every
  failure is a bare 401, logged with a reason code, never the token.
- **Effect.** The same `ensureLocalOwner()` and Better Auth session as the
  browser path; it never creates a second user.
- **Never forwarded.** `embeddedServiceEnv` in
  `packages/bootstrap/src/runtime-secrets.mjs` keeps the token (with
  `AUTH_SECRET` and `SQLITE_DB_PATH`) out of the worker, NATS and SeaweedFS
  environments.

Shell flow: start the runtime with the token, wait until it is healthy, call the
exchange from the main process, put the cookie into the window's cookie store,
and open `/app`. If the window ever navigates to `/signin` (an expired or
revoked session), the shell cancels it, repeats the exchange and reloads.

The desktop window keeps its own cookie store, so opening the desktop app's
loopback URL in an ordinary browser goes through the browser path above
instead.

## `desktopApp`: presentation only

`desktopApp` is a derived fact on the public runtime config: true exactly when
`DESKTOP_LAUNCH_TOKEN` is configured (`resolveDesktopApp()` in
`src/lib/server/runtime-config.ts`). It is not an admin setting and is not
stored.

It only chooses what the Electron window shows:

- the OAuth consent and device pages offer **Open OpenReader Desktop**
  (`openreader-desktop://…` links, below);
- the browser extension offer is hidden (`useBrowserExtensionBeta`);
- the upload dialog's library-folder text;
- the bundled programs listed in Settings → About.

It must never take part in authorization. `pnpm check:desktop-app`
(`scripts/check-desktop-app.mjs`) fails if `desktopApp` appears under
`src/app/api/**`, `src/lib/server/auth/**` or `src/proxy.ts`. The desktop
exchange authorizes with its token, not with this flag.

Native capabilities are a separate thing: the Electron preload bridge
(`src/lib/client/desktop-bridge.ts`) offers reveal-in-file-manager, open logs
and file-dialog actions, and the UI shows a native action only when the bridge
has it, never by reading `desktopApp`. `DesktopDocumentOpener` in the `/app`
layout uploads documents the shell opens (menu, file associations, drag and
drop) through the ordinary upload flow.

## Settings

One layout for every install (`src/components/settings/settings-sections.ts`):
*General* (Customize, Model & Voice, Providers, Library and storage, Profile,
Word bank, Connected apps), *Advanced* (Features, Maintenance), *About*. Section
ids are stable, so links and tests keep working. Profile holds the display name
and Export My Data; there is no account deletion, sign-out or user menu.

## Connected apps on desktop

Connected apps (the browser extension, local tools, later a phone) use the
Public API's OAuth, never the launch token or an owner cookie. Their approval
often starts in the system browser. On desktop, an app's authorization page and
the device page show **Open OpenReader Desktop**, an
`openreader-desktop://oauth/authorize?…` or
`openreader-desktop://oauth/device?user_code=…` link. The shell
(`desktop/src/handoff.mjs`) maps it to the authorize endpoint (dropping the
provider's signing parameters and the `login`/`select_account` prompts the owner
cannot answer) or the device page and loads it in the signed-in window. Nothing
else is accepted, and the owner still chooses Allow or Deny. When the decision
redirects to the app's loopback address or callback scheme, the system opens it
and the window returns to Settings → Connected apps; a successful device
approval returns there too unless the owner already left the consent screen. A
device link without a code opens the code-entry page.

## Local voices (model download)

Settings → Providers starts with **Local models**: `LocalModelCard`, titled
**Kokoro-82M** with its language summary, **Default** and **Ready** badges, an
offer toggle and **Set as default**. State lives in `useLocalVoices`.

- State line: *Not downloaded · about 316.9 MB*, *Downloading · 128 MB of 316.9 MB*,
  *Partly downloaded · 40 MB of 316.9 MB*, *Downloaded · 316.9 MB*, or the failure
  reason (a cancel reads *The Kokoro download was canceled.*).
- Components listed with progress while downloading: Model weights, Voice pack,
  Pronunciation data. Each file is checked against a pinned size and SHA-256
  before it is renamed into place.
- Actions: **Download** (or **Resume download**), **Cancel** while running, then
  **Remove** behind a confirmation that names the reclaimable size.
- The download is a `model_download` worker operation (`jobs.model_download`,
  one consumer loop, outside compute limits). It joins the download playback
  would start, so the two never fetch twice; opening the card while playback
  downloads joins that download to show its progress.
- Progress arrives over the operation's SSE stream
  (`/api/admin/local-voices/event-ticket`, then direct worker SSE), at most
  every 8 MB or second. No polling loop.
- Routes: `GET/POST/DELETE /api/admin/local-voices` and `POST …/cancel`, admin
  only, over the worker's `/v1/models/kokoro-82m` routes. Removing refuses (409)
  while a download runs.
- Files live under `DOCSTORE_DIR/model/kokoro-82m`.

The worker download API is
`ensureKokoroAssets(onProgress?, selection?: KokoroAssetSelection)`, where
`KokoroAssetSelection` has `voices?: readonly string[]` and
`language?: 'us' | 'gb' | LearnedLanguage`. A selection ensures the model plus
only the named voice packs and the chosen language's pronunciation data. For a
blend, pass every member's voice id and the first voice's language; voice ids do
not implicitly select pronunciation languages. An empty selection prepares only
the model. Omitting the selection joins an active download without adding files,
or returns immediately if any usable voice is already installed. Otherwise it
downloads the model, `af_heart`, and the US gold/silver pronunciation
dictionaries: 332,322,617 bytes (316.9 MB in the UI).
Other voice packs and language data download only when selected for synthesis.
Overlapping selections and setup share a serial download queue, verified files,
progress listeners and cancellation.

Status is ready when the model and at least one complete voice/pronunciation
pair are installed. It prefers the default `af_heart`/US baseline if complete,
otherwise the first complete voice in sorted voice-id order. If none is
complete, the three required components show the default baseline and its
missing files. Thus Spanish-first (or another supported language) is ready
without downloading US data. Installed files outside the chosen baseline are
reported as **Additional voices** and **Additional pronunciation data** rows,
whose total and installed bytes are equal. Missing optional files never make
status partial. Removing the pack clears download readiness.

Local Kokoro's pronunciation tables cover English, Spanish, Hindi, Italian, and
Brazilian Portuguese. They do not include French, and Kokoro has no Arabic
voice. Playback downloads Supertonic 3 into `DOCSTORE_DIR/model/supertonic-3`
and speaks with it when the book is Arabic on any Kokoro model, French on
`kokoro-local`, or French on a Kokoro server whose selected voice is not already
French. A French Kokoro voice such as `ff_siwis` still speaks on that server, so
existing French narration stays there. A French or Arabic book can choose one of
Supertonic's ten speakers (`supertonic_f1` … `supertonic_m5`), which Supertonic
speaks on any Kokoro provider; each speaker's style file (about 290 KB)
downloads on first use. A stored Kokoro voice stands for a speaker instead: a
male id (`am_`, `bm_`, …) uses M1, anything else uses F1. The playback timeline and the Kokoro voice setting stay as they are.
Supertonic returns one duration for the chunk, so those segments get their word
timing from Whisper.

### First run

A fresh install must have a voice without a key, and must not make reading wait
on a 317 MB download.

- **Seed.** The desktop shell passes `RUNTIME_SEED_JSON` with one provider,
  `kokoro` (`kokoro-local`). As the only enabled provider it is the implicit
  default. The seed inserts a provider only when its slug is absent, so a
  deleted `kokoro` returns on the next launch; the owner disables it instead.
  A checkout run seeds `default-openai` from `API_BASE`/`API_KEY`/
  `API_MODEL_NAME` in `.env` instead (`.env.example`).
- **Onboarding step.** `VoicesSetupModal`, the `voices` step of
  `OnboardingFlowContext` (before `setup` and the changelog). It blocks until
  the owner chooses *Download voices* or *Set up a service* (Settings →
  Providers); there is no skip. A download shows live progress with **Cancel
  download** and **Continue while it downloads**, and *Start reading* once it
  finishes. Closing the step never cancels the download; playback joins it.
- **When it shows.** No usable voice: Kokoro not downloaded, no download
  running, and no enabled provider other than `kokoro-local`. It is derived from
  that state, not a stored flag, so an interrupted download or an unconfigured
  service brings it back on the next launch, and it never shows again once
  either is in place. It shares `useLocalVoices` with the card, so both follow
  one operation.

Voice choice stays in the reader's existing voice menu; the card has no picker.

## Leftovers kept on purpose

- The `user` table keeps its multi-user columns (`isAnonymous`, `accessStatus`,
  `deletionRequestedAt`, …) and the v1 `/me` response keeps `isAnonymous`;
  dropping unused columns needs an explicit migration.
- An old database may hold other accounts; only the owner can sign in, and
  their data stays where it is.
