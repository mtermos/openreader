# Public API

One API that the web app, the browser extension and other clients on the
owner's devices share. The spec is served at `/api/v1/openapi.json`
(`src/lib/server/api/openapi.ts`); `tests/unit/__snapshots__/openapi.json` is a
reviewed copy, so a contract change shows up in the diff. The tables come from
migration `0027_public_api`, and `0028` adds `audiobook_requests.cancelled_at`.


## Principles

- A third-party client signs in as a user and works with that user's library
  and audiobooks through a small, stable, documented API.
- One route per capability. The web app uses the same routes as outside
  clients, and a replaced route is deleted in the change that replaces it,
  together with its callers, tests and documentation. A capability v1 should not
  expose stays on a private route without duplicating a public one.
- "Make this audiobook" is a single request that runs through to the finished
  file, even after the client disconnects.
- No v1 request waits for compute, except `POST /speech`, which returns its
  audio and so waits for synthesis when the text is not cached. Requests return
  a status at once. Uploads and downloads stream through the app's own routes
  (`PUT /uploads/{id}/file`, `GET /documents/{id}/file`, the audiobook file
  route); there are no presigned storage URLs. For live progress obtain a
  short-lived ticket and connect directly to the worker. App routes never relay
  worker SSE. A status read reconciles a completed or disconnected job;
  the reader and extension do not poll for progress.
- Route handlers stay thin. Logic lives in shared server modules that take a
  resolved principal rather than a request.
  `resolveReaderBootstrapState` updates `recentlyOpenedAt`, so it runs only when
  the reader opens, never on API reads.

External clients can play an owned document with its canonical plan and direct
worker audio, or use `webUrl` to open the reader. Personal access tokens and
moving user, session, or authorization logic into the worker are out of scope.
The app listens on loopback, so today's clients run on the same computer; the
desktop app keeps its port, and so its `BASE_URL`, across launches
(`DESKTOP_SHELL.md`). Reaching it from a phone on the local network is planned
and will use the device grant; exposing it publicly through a tunnel is out of
scope.

## Ownership

| Piece | Owner |
|---|---|
| OAuth, token checks, scopes, consent, Connected apps | Next.js |
| `/api/v1` | Next.js: short requests that authorize, then create or read operations |
| Parsing, conversion, plans, TTS, assembly | Worker |
| Audiobook step progression | Next.js `advanceAudiobook`; the worker runs each step and reports completion |

The private reader bootstrap composes the web page's initial payload and
records an open. The web reader and extension share v1 for session start,
cursor, timeline, event tickets, document voice, and saved progress. Sentence
bookmarks use v1; the private annotations endpoint co-loads the reader's
bookmarks and highlights, and edits highlights. Admin, provider
configuration, private PDF actions, appearance, previews, and reader-tab
presence stay private. Saved progress is not a live reader control command.

Provider administration and the web provider picker carry configuration
defaults, unlike the connected-app catalogue of allowed providers and models.
The private voice preview auditions draft synthesis settings; public
`/speech` speaks caller-supplied text with documented options. Do not expose
the UI's policy settings, draft model options, or markup just to deduplicate
the endpoints. The stored voice and its playback execution are shared.

## Routes

All under `/api/v1`:

| Route | Purpose |
|---|---|
| `GET /me` | Current user, granted scopes and the binding TTS character limit |
| `GET /documents` | List or search, with `cursor`, `limit` (≤ 200), `q`, `folderId` and `ids` |
| `POST /documents` | Add from `url`, `text` or `uploadId`, with optional `name` and `folderId` |
| `PATCH /documents`, `DELETE /documents?ids=` | Move or delete up to 200 explicitly selected documents |
| `GET`, `PATCH`, `DELETE /documents/{id}` | Details and status, rename or move, delete |
| `GET /documents/{id}/file` | Download the original file |
| `GET`, `POST /documents/{id}/bookmarks` | List or create sentence bookmarks; highlights are not exposed |
| `PATCH`, `DELETE /documents/{id}/bookmarks/{bookmarkId}` | Rename or remove a sentence bookmark |
| `GET`, `PUT /documents/{id}/progress` | Read or save a resume position, independent of a live reader |
| `GET /documents/{id}/chapters` | Reader contents with titles, depth, ordinal ranges, segment keys and position links (`documents:read`) |
| `GET /documents/{id}/search?q=&limit=` | Full-text matches in the reading plan (`documents:read`) |
| `GET /documents/{id}/cached-voices` | Voices this document version already has segment audio for |
| `POST /uploads` | Prepare an upload and get its transfer URL |
| `PUT /uploads/{uploadId}/file` | Transfer the bytes |
| `GET /uploads/{uploadId}` | Conversion status; registers the canonical document when done |
| `GET /uploads/{uploadId}/event-ticket?opId=` | Authorize a direct worker stream for conversion |
| `GET /reader/event-ticket` | Authorize direct worker invalidations for the shared Now reading panel (`reader:read`); read `/reader?mode=shared-live` after a change |
| `GET /providers` | Enabled providers and their allowed models |
| `GET /voices` | Voices for a provider and model, with stable IDs |
| `POST /speech` | Speak up to 2,000 characters as `audio/mpeg` (`audio:generate`) |
| `GET /documents/{id}/playback/voice`, `PUT .../voice` | Read or save the effective document voice and synthesis speed. Include the last override to prevent stale writes; send `selection: null, modelSpeed: null` to reset both. No global settings change. |
| `POST /documents/{id}/playback/prepare` | Prepare the same saved-document plan as the web reader; pending results provide a direct worker ticket |
| `POST /documents/{id}/playback/sessions` | Prepare/attach the canonical playback session and get direct worker audio plus URLs for cursor, timeline and event tickets |
| `POST .../playback/sessions/{sessionId}/cursor` | Activate, pause or update the canonical playback cursor |
| `GET .../playback/sessions/{sessionId}/timeline`, `GET .../event-ticket` | Read the canonical grid or get a direct worker event ticket; refresh the grid on worker events |
| `POST`, `GET /documents/{id}/audiobooks` | Start an audiobook or return the matching one; list without advancing |
| `GET`, `DELETE /documents/{id}/audiobooks/{audiobookId}` | Status, progress and links; delete the request and file |
| `POST /documents/{id}/audiobooks/{audiobookId}/cancel` | Stop generation |
| `POST /documents/{id}/audiobooks/lookup` | State of given settings, creating nothing (web app) |
| `GET /documents/{id}/audiobooks/event-ticket?opId=` | Authorize a direct worker stream for one operation |
| `GET /documents/{id}/audiobooks/files/{artifactId}` | Download the finished file |
| `GET`, `POST`, `DELETE /folders` | List, create, or remove all folders (keeping documents) |
| `PATCH`, `DELETE /folders/{id}` | Rename or delete a folder |

Conventions:

- Lists return `{ data, nextCursor }` with stable ID cursors.
- Errors return `{ error: { code, message, retryAfterMs? } }`; a 429 also sets
  `Retry-After`.
- `webUrl` is absolute, from `BASE_URL`; `downloadUrl` is relative.
- JSON control bodies are capped at 3 MB for documents and 64 KB for folders,
  inline text at 2 MB, and files at `maxUploadMb`.
- The `/v1` prefix marks what outside clients may rely on. Private routes can
  change freely. OpenAPI is checked against real responses, and every
  implemented method must be documented.
- Bookmarks and saved progress use existing document scopes; they need
  no live reader sharing or reader-control grant. The consent screen names both.

### Documents and uploads

- **Listing.** The library fetches 24 metadata rows per page, applies search,
  type, reading status and folder filters in SQL, and continues with a cursor
  that matches the selected sort and filters. SQL summary counts drive the
  sidebar and toolbar, not loaded page length. Lists do not fetch document
  bodies from storage. Legacy callers retain ID ordering and filename search;
  library search and new sort options are opt-in. A folder move finishes
  before opening the destination and fetching its rows.

- **Creation.** Text and URL sources are created on the server. A URL that
  returns a PDF, EPUB, DOCX, Markdown or text response is stored as that file,
  up to `maxUploadMb`, named from `Content-Disposition` or the URL; the type
  comes from `Content-Type` (or the name when it is generic), and PDF, EPUB and
  DOCX bytes are checked for their signature. HTML becomes Markdown, up to
  2 MB. Fetches go through the shared SSRF-protected `fetchExternal`, with a
  30-second limit.
- **Uploads.** Preparation takes a filename, exact byte size and content type,
  stores the metadata in an owner-scoped receipt and returns an ID, transfer
  URL (`PUT /uploads/{id}/file`, excluded from the proxy so large bodies are
  not buffered), headers and expiry. Pending uploads expire after 24 hours.
  Transfers enforce the declared length, empty uploads are rejected, and the
  size is rechecked at every finalize.
- **DOCX conversion has an upload resource**, because document IDs are SHA-256
  addresses and a DOCX's ID is unknown until the worker produces its PDF.
  Creation returns `202` with the upload status URL and `eventTicketUrl`. Read
  the ticket to connect to the returned worker `url`; after streaming, read
  the upload status to register the PDF and get the canonical document.
  Existing conversions are reused without new admission, and conversion events
  require ownership of the upload, not of matching content. A missing worker
  returns 503.
- **Status** is `processing`, `ready` or `failed` for the document, with
  `unknown` when the worker cannot answer and `not_started` when no parse
  exists. Creating a PDF starts an admitted parse. A document stays registered
  when its first parse is refused or the worker is down, and status reads retry
  the parse. Reads never open the reader, change recency or create plans.
- **Bulk actions** take explicit IDs, at most 200; the app batches larger
  selections. There is no implicit delete-all. Renames and moves keep document
  versions and playback.
- Stored documents are served as downloads with a content type derived from
  the document type, so an upload cannot run script on the app origin.

### Voices and providers

`/voices` follows the caller's saved provider and model unless they are named,
using the same selection helper as saved-settings playback, so a catalogue from
the instance default is never paired with another saved provider. Names come
from the catalogue. One implementation lists catalogue voices and the caller's
clones for that provider and model; clone summaries come
from object metadata through HEAD requests, only providers that can speak a
clone look them up, and a storage failure still lists the catalogue.
`resolveVoices` reports `listed`, `defaults` or `unreachable`, which tells the
picker when the list is the provider's unconfirmed standard set.

`cached-voices` uses the worker's `POST /v1/tts-playback/cached-variants`, which
lists each settings hash with segment audio for the document version. A variant
is kept only when today's saved settings for its voice and model speed produce
the same hash, so the list never offers audio a request would not reuse. The
reader's voice panel and export sheet show the same list ("Cached for this
book").

### Audiobooks

`advanceAudiobook` is one idempotent function that checks the current state and
starts whichever step is due: plan, generation or assembly. Each step goes
through ordinary compute admission. It runs on audiobook `POST` and `GET`, and
in `after()` on the worker's existing `limits/complete` callback, because the
worker awaits that callback before acknowledging its job. A lost signal is
recovered by the next `GET`. A read-only worker `POST /v1/tts-playback/plans/resolve`
separates plan discovery from enqueueing, so status reads neither spend
admission again nor retry a failed plan. Keeping each step a separate worker
operation keeps admission and live settings resolution in the app.

Request body fields are all optional: `voice` (`provider/model/voice`),
`provider`, `model`, `modelSpeed`, `speed`, `format` and `chapter`. Saved voices,
options and instructions apply only to the saved provider and model; the saved
voice speed applies to every model that has one, and `modelSpeed` replaces it.
`showAllProviderModels` still limits the model. A voice the provider does not
list is a 400, and an unreachable provider is a 503. The web app instead sends
explicit `settings`, `planning` and `planObjectKey` so its cache identity
matches the reader; an explicit plan must match the document, version, reader
type and stored owner.

Behavior:

- A saved-settings request on an unparsed PDF starts the parse and returns
  `409 DOCUMENT_PREPARING` with a retry hint, because the settings hash needs
  the detected language. A requested voice joins language selection before the
  hash is derived.
- A chapter request never starts generation: it builds a chapter whose segments
  are settled, creating a row only while its file is building or waiting.
- A limit reached at the final compile reports `waiting` and retries on the next
  read or finished operation. Three segments failing in a row end generation
  with `PROVIDER_UNAVAILABLE` (no answer or 5xx) or `PROVIDER_REJECTED` (4xx),
  without retry.
- **Cancel** stops the shared generation and marks every whole-book request on
  that session `cancelled`; a new `POST` clears it and resumes. Chapter cancel
  is rejected.
- **Delete** (`documents:write`, `204`) removes the request and its file through
  the worker's `DELETE /v1/tts-playback/exports/{artifactId}`. Segment audio is
  the document's playback cache and stays, so asking again generates only what
  is missing. The run is stopped first only when no other uncancelled format or
  speed shares it, and a file being built returns `409 AUDIOBOOK_BUILDING`.
- Listings and summaries carry `provider`, `model`, `voice`, `modelSpeed` and
  `requestedAt`. A finished generation in another format or speed waits for an
  explicit build rather than assembling on a settings change.
- Commands are serialized per owner and document, including formats that share
  a generation session, by an in-process queue (`withAudiobookLock`; there is
  one app process). Worker calls have a default deadline, so a slow worker
  cannot hold the queue.
- Events require the admission to link the operation to the caller; document
  ownership alone is not enough, because document IDs identify shared content.
- A failed rebuild reports `failed` even when an older file exists, and needs an
  explicit retry.

`audiobook_requests` records intent only: owner, document, format, speed,
chapter and the resolved voice settings, plus the generation operation ID. It
never stores status or credentials; generation and artifact state stay in worker
operations. Identical requests deduplicate, a request in another format during a
running generation gets its own row, a changed document version ends the row,
and document deletion removes rows. Finished requests stay addressable for 7
days.

`webDownloadUrl` points to `/audiobooks/{documentId}/{artifactId}`, a page that
authorizes on the server and starts the download through the v1 file route,
because a link needing a bearer token cannot be followed from another app. A
visitor without a session goes through the local owner session first and
returns there; a document the owner does not have shows the same not-found card
as a reader link whose bootstrap returns 404. `src/lib/shared/sign-in-return.ts`
owns which paths the local session may return to.

## Authentication

OAuth is the sixth authentication boundary (`AUTHENTICATION.md`, which owns the
token rules). Browsers keep the Better Auth session cookie: it is unreadable by
scripts, `EventSource` cannot send an `Authorization` header, and consent depends
on it. One helper, `resolveApiPrincipal`, resolves a v1 request to
`{ userId, scopes, clientId? }` from a cookie (full access, same-origin
protection) or a bearer token. Only the `Bearer` scheme counts as a token
attempt, and a bearer header never falls back to the cookie. `desktopApp` takes
no part.

| Client | Flow |
|---|---|
| Chrome and Safari extensions | Device authorization by default; browser PKCE is gated (`BROWSER_EXTENSION.md`) |
| Local tools | Authorization code with S256 PKCE and a loopback redirect |
| CLI, headless scripts, a future phone app | Device flow, then a refresh token |

- Every client registers itself through dynamic client registration and is
  shown as **Unverified app**. Redirect URIs match exactly.
- Discovery: `/.well-known/oauth-protected-resource/api/v1` and
  `/.well-known/oauth-authorization-server/api/auth`. The issuer follows
  `BASE_URL`, so changing it affects existing tokens.
- A scheduled task (`prune-api-records`) purges expired OAuth rows.

**Scopes** are `documents:read`, `documents:write`, `audio:generate`,
`reader:read` and `reader:control`, plus `offline_access`, enforced in the
principal helper. `documents:read` never starts or advances compute. Tokens
never reach admin routes, provider settings, data export or token management.

**Consent** shows the app's name, its real redirect destination (or the device
code), the requested scopes, and the **Unverified app** warning; the owner can
narrow the scopes of a device approval.

**Settings → Connected apps** (`connected-apps`) lists the approved apps with
Disconnect, the reader sharing default, and the browser extension offer (hidden
in the desktop app). Disconnect removes one app, including approved but
unexchanged device codes.

**Limits.** Apps share the owner's compute limits, and the consent screen says so
when an app asks to generate audio. There is no per-app request limit.

## Reader context and control

Document search, titled chapters and position links under `documents:read`, and
the open reader's context and control under `reader:read` and `reader:control`.
The decisions and live channel are in `READER_AGENT_CONTEXT.md`. Audio never
streams through v1, and the playback invariants are unchanged: commands go
through the reader's existing seek and playback owners.

`GET /documents/{id}/chapters` returns the same contents as the reader:
`{ data: [{ title, depth, startOrdinal, endOrdinal, segmentKey, page, webUrl }] }`.
Ordinals are inclusive and the key names the first sentence. It uses saved
reading settings and the same admitted plan preparation as document search,
returning 409 `DOCUMENT_PREPARING` with a retry time while pending. The worker
extracts EPUB nav/NCX, PDF bookmarks and Markdown headings and stores an
owner-scoped outline beside the immutable plan. `deriveChapters` in
`packages/tts/src/chapters.ts` is the one owner of titles and contents.
Audiobook chapter titles use it while retaining their existing locator-group
boundaries.

## Browser extensions

[Browser extension](BROWSER_EXTENSION.md) owns capture, consent defaults,
installation and rollout. It uses the scoped Public API for imports, library
metadata and reader controls; no worker or private app endpoint is available to
the extension token.

## Decisions

1. **Storage measurement:** the worker measures per document when audio changes,
   rather than a live byte counter that would hook every write and still need a
   repair scan.
2. **New environment variables** only when a change proves them necessary;
   prefer runtime settings.
3. **Leftovers in the contract:** `Me` keeps an optional `storageLimit` that is
   never sent and `isAnonymous`, which is always false; removing them is a
   breaking change to clients.

## Before removing a route

Confirm nothing in use still calls it, including shipped desktop builds, the
browser extension and any native client. Audiobook and document changes share
code with the reader, such as plan preparation, and must not alter session
identity, cached audio reuse or any other playback invariant.

Public operation tickets and reconnects follow [Direct worker operation events](OPERATION_EVENT_STREAMS.md).
