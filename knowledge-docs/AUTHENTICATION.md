# Authentication and Credential Broker

## Decision

The Next.js application owns the owner's session, SQL (SQLite), admin
configuration and encrypted TTS provider credentials. The compute worker has no
database access. When it needs a provider or one of a few bounded SQL steps, it
calls authenticated app-owned broker routes under `/api/internal/compute/`.

- one app-owned provider resolver;
- one worker-to-app broker contract;
- no worker database resolver or fallback;
- no provider credentials in NATS jobs, operation state, events, logs or
  artifacts;
- no `SQLITE_DB_PATH`, `AUTH_SECRET` or `DESKTOP_LAUNCH_TOKEN` in the worker
  environment (`embeddedServiceEnv` in `packages/bootstrap/src/runtime-secrets.mjs`);
- no `@openreader/database` or `drizzle-orm` dependency in the compute-worker
  package (`pnpm check:compute-boundary`).

Provider credentials are encrypted at rest with `AUTH_SECRET`. A second at-rest
key would need a migration of existing rows and is not planned.

## Constraints

- Never send provider credentials in a NATS job, even as an encrypted blob.
- Never give the worker a database connection, even read-only.
- The worker calls TTS providers directly; synthesis is not proxied through
  Next.js.
- No application-layer encryption on top of the transport: everything runs on
  loopback, and authenticated endpoints own access.

---

## Authentication Boundaries

There are six request boundaries. A credential valid at one must never be
accepted at another.

| # | Boundary | Authentication | Purpose |
| --- | --- | --- | --- |
| 1 | Browser to Next.js | Better Auth session cookie for the local owner | Identity, document ownership, admin access |
| 2 | Next.js to compute worker | `COMPUTE_WORKER_TOKEN` bearer token | Create, inspect, update and clean up worker operations |
| 3 | Client to worker audio, operation events and reader stream | Short-lived HMAC tickets signed with `TTS_PLAYBACK_TOKEN_SECRET`, over a different message per purpose | Audio: one playback session for one user and document. Operation events: one operation. Reader stream (one minute): one reader tab's command stream, issued only while a connected app can see the reader; the worker ends each stream after five minutes so the session is checked again |
| 4 | Compute worker to Next.js broker | `COMPUTE_CREDENTIAL_BROKER_TOKEN` bearer token | Resolve one enabled provider, and run the bounded SQL steps the worker needs |
| 5 | Desktop shell to Next.js | Per-launch `DESKTOP_LAUNCH_TOKEN` bearer token | Obtain one boundary-1 session for the owner; absent outside the desktop app |
| 6 | Connected apps to Next.js v1 | Scoped OAuth access token for this instance's `/api/v1` | Approved library, audio and reader operations only |

The worker token and the broker token are deliberately separate: direction,
receiving service and permitted actions differ. Neither is ever returned to a
browser. Bootstrap generates both per start when unset.

### 1. Browser to Next.js: the local owner

There is no sign-in form. A browser on this computer gets the owner's session
by opening the app: `GET /api/auth/local/session` checks that `Host` names this
app on a loopback address (DNS-rebinding defence) and that Fetch Metadata, when
sent, shows a same-origin or typed top-level navigation (CSRF defence), then
creates an ordinary Better Auth session. The server listens on `127.0.0.1`
only. Details, and the accepted trade-off that any local process reaching the
port can act as the owner, are in `LOCAL_OWNER.md`.

Before creating a worker operation, Next.js still:

- resolves the session;
- authorizes access to the requested document and storage user;
- validates playback settings and provider selection;
- applies feature and compute-limit policy;
- constructs canonical operation and playback identities.

The broker does not replace this. It is reachable only after a job has already
been accepted through an app-authorized path.

Better Auth accepts `BASE_URL`'s origin plus each origin in
`AUTH_TRUSTED_ORIGINS` (for example `localhost` beside `127.0.0.1`).
`trustedOriginsFromEnv` in `src/lib/shared/urls.ts` owns that list; Better Auth
and the Maintenance address check both read it. Links the app hands out
(audiobook links, connected-app addresses, `webUrl`) use `BASE_URL`.

### 2. Next.js to compute worker

`COMPUTE_WORKER_TOKEN` protects every worker control route except health checks
and the browser-reachable routes (playback audio, operation events, the reader
command stream), which take their own signed tickets. The app sends it only in
the `Authorization` header. It must never appear in browser responses, playback
URLs, operation bodies, NATS payloads or logs.

### 3. Client to worker: signed tickets

Direct client-to-worker audio and SSE are intentional. Next.js signs a
short-lived HMAC ticket naming the canonical playback session, user,
storage user, document or operation, and expiry. The worker verifies signature,
expiry and scope before serving. A ticket is not a worker-control credential and
cannot create, resolve, cancel or clean up operations. With the embedded worker,
`TTS_PLAYBACK_TOKEN_SECRET` is derived from `AUTH_SECRET` when unset; an explicit
value wins. Rotating it breaks open players and reader streams until they
reconnect, never cached audio. Ticket rules are in
`OPERATION_EVENT_STREAMS.md`.

### 4. Compute worker to the broker

The broker token proves the caller is the trusted worker. It grants no admin UI,
session or general API access. Per-operation signed grants are intentionally
not used: the worker must hold the provider credential during synthesis anyway,
and grants would add expiry and replay state without removing that need.

### 5. Desktop shell to Next.js

`POST /api/auth/desktop/session` with the per-launch token, registered only when
`DESKTOP_LAUNCH_TOKEN` is set (otherwise 404). Constant-time comparison; any
request carrying `Origin` or `Sec-Fetch-Site` is refused; every failure is a
bare 401 logged with a reason code, never the token. It yields the same owner
session as boundary 1. See `LOCAL_OWNER.md`.

### 6. Connected apps (OAuth)

Below, under Delegated API Access.

---

## Credential Flow

```text
Browser
  |
  | owner session + playback request
  v
Next.js application
  |-- authorize user and document
  |-- resolve provider configuration in SQLite
  |-- queue providerRef only
  v
NATS operation/job
  |  contains no provider credential
  v
Compute worker begins generation
  |
  | POST broker request with providerRef
  | Authorization: Bearer COMPUTE_CREDENTIAL_BROKER_TOKEN
  v
Next.js credential broker
  |-- authenticate worker
  |-- resolve enabled provider through the canonical app resolver
  |-- decrypt the stored ciphertext with AUTH_SECRET
  |-- return execution configuration with Cache-Control: no-store
  v
Compute worker memory
  |-- use configuration for the current generation job only
  |-- call upstream TTS provider
  `-- release references when the job ends
```

---

## Broker Contract

### Routes

Every worker-to-app call is under `/api/internal/compute/` and uses the one
broker token (`authenticateCredentialBrokerRequest`):

| Route | Purpose |
| --- | --- |
| `POST tts-credentials` | Resolve one enabled provider for execution |
| `GET limits/policy`, `POST limits/consume`, `POST limits/complete` | Compute limits (`COMPUTE_LIMITS.md`) |
| `POST storage` | Begin and report per-document audio usage measurement |
| `POST maintenance` | One named SQL step of a maintenance task (`executeMaintenanceStep` in `src/lib/server/tasks/maintenance-control.ts`): storage cleanup queue, orphaned-blob leases, storage usage repair |

Each route accepts a fixed action vocabulary, never arbitrary SQL, identifiers
or filters, and reads its body through `readBrokerJson`
(`src/lib/server/api/body.ts`, 64 KiB). Bootstrap points the worker at the app
on loopback (`http://127.0.0.1:<PORT>/api/internal/compute/tts-credentials`).

### Provider request and response

```json
{ "providerRef": "kokoro" }
```

- reject a missing or malformed bearer token before reading provider data;
- require one normalized provider reference;
- never accept SQL identifiers, filters, encrypted values or API keys from the
  worker;
- never use provider defaults that were not already captured in the authorized
  operation settings.

```json
{
  "providerRef": "kokoro",
  "providerType": "custom-openai",
  "apiKey": "...",
  "baseUrl": "http://127.0.0.1:8880/v1",
  "defaultModel": "kokoro",
  "defaultInstructions": null
}
```

The response carries only the execution configuration and sets
`Cache-Control: no-store, private` and `Pragma: no-cache`. No response value may
appear in an error message or log.

| Condition | Status | Code |
| --- | ---: | --- |
| Missing or invalid broker token | `401` | `BROKER_UNAUTHORIZED` |
| Malformed provider reference | `400` | `PROVIDER_REF_INVALID` |
| Unknown or disabled provider | `404` | `PROVIDER_UNAVAILABLE` |
| Provider ciphertext cannot be decrypted | `500` | `PROVIDER_DECRYPT_FAILED` |
| Database or application dependency unavailable | `503` | `BROKER_UNAVAILABLE` |

Worker logs may record the code, a provider-reference hash, the operation ID and
the retry decision; never response bodies, authorization headers, base URLs
with credentials or keys.

### Runtime rules

- **Resolve once per generation job**, when it reaches synthesis; reuse the
  object for that job's segments and release it when the handler ends. No
  process-global provider cache, so edits and disabling apply to the next job.
- **Fail closed.** On broker failure the worker never falls back to its
  environment, opens SQLite, picks another provider, reuses an earlier job's
  credentials or persists one. Transient network and `503` errors follow the
  bounded job retry policy; authentication, malformed request, missing
  provider and decryption errors are terminal until configuration changes.
- **Identity.** Credentials are not part of audio cache identity, operation keys
  or serialized settings.
- **No secret observability.** Redaction covers app and worker logs, worker HTTP
  errors, NATS jobs and operation state, SSE events, playback sidecars and plans,
  OpenAPI examples, and browser responses other than the signed audio URL.

There is no in-process shortcut: the embedded worker uses the same broker client
and contract as any worker would.

## Secret Rotation

| Secret | Rotation effect |
| --- | --- |
| `AUTH_SECRET` | Sessions end (the next visit starts a new owner session) and stored provider keys can no longer be decrypted; keep it stable |
| `COMPUTE_WORKER_TOKEN` | Generated per start when unset; app and worker agree after restart |
| `COMPUTE_CREDENTIAL_BROKER_TOKEN` | Generated per start when unset; same |
| `TTS_PLAYBACK_TOKEN_SECRET` | Open playback URLs and reader streams reconnect with new tickets; cached audio is unaffected |
| `DESKTOP_LAUNCH_TOKEN` | New on every desktop launch |

Rotation is configuration replacement followed by a restart. Dual-key
acceptance is not added preemptively.

---

## Delegated API Access (OAuth)

Boundary 6 is implemented entirely in Next.js with Better Auth and
`@better-auth/oauth-provider` (`src/lib/server/auth/oauth.ts`). It exists for
the browser extension now and a phone app later. The contract is in
`PUBLIC_API.md`.

- **Flows.** Authorization code with S256 PKCE, and device authorization
  (`/oauth/device`). Both issue scoped JWT access tokens with one audience,
  `BASE_URL/api/v1`, valid 15 minutes. Refresh tokens rotate with no reuse
  window and last 30 days.
- **Registration.** Dynamic client registration is always open and
  unauthenticated (the extension and paired devices register themselves), with
  PKCE required and field length limits (`assertRegistrationLimits`). Every
  client is unverified; there is no client-ID metadata document or logo.
- **Scopes.** `documents:read`, `documents:write`, `audio:generate`,
  `reader:read`, `reader:control`, plus `offline_access`
  (`src/lib/shared/api-scopes.ts`).
- **Checks on every request.** JWT signature, type, issuer, audience and expiry
  are verified locally; then current consent ID, approved audience and scopes,
  account state and client state. Tokens bind to the consent's ID, so
  Disconnect is immediate and reconnecting cannot revive old grants. Device
  approval persists consent before the code becomes redeemable, and exchange
  binds that consent before consuming the code, so a racing disconnect cannot
  recreate consent. `oauthGrantPolicy` refuses any token for another resource,
  including a stale `/api/mcp` row an old database may still hold.
- **Never a session.** `getSession()` does not accept these JWTs, so private,
  admin, broker and worker routes stay closed to tokens.
- **Consent** (`/oauth/consent`) shows the app's name, its real redirect
  destination (scheme included) or the device code, the requested scopes and an
  **Unverified app** warning. If the browser has no session, the authorization
  goes through the local session endpoint first and resumes (`LOCAL_OWNER.md`).
- **Revocation.** Offline grants outlive the approving session. The owner
  revokes an app in Settings → Connected apps; disconnecting deletes consent,
  refresh and access rows and approved unexchanged device codes for that
  client.
- **Storage.** OAuth, device-code and JWKS tables come from migration
  `0027_public_api`; signing keys are encrypted with `AUTH_SECRET`. No new
  environment secret, and the worker never sees any of it.
