# refactor/local-only: remaining work before merge

OpenReader is now a single-user app on the owner's computer (desktop app, or a
browser on `127.0.0.1:3003`) with no sign-in. What it is now is described in
`AGENTS.md`, `README.md` and `knowledge-docs/` (`LOCAL_OWNER.md` and
`AUTHENTICATION.md` first). This file lists only what is still open. Delete it
when the PR merges.

## Must do before merge

- **Rebuild the Playwright setup around the local session.** The suite still
  seeds a bootstrap admin and signs in through the deleted form
  (`tests/e2e/bootstrap-admin.setup.ts`, `tests/e2e/support/onboarding.ts`,
  `tests/e2e/support/admin.ts`, and the `bootstrap` project in
  `playwright.config.ts`). Replace that with a navigation through
  `/api/auth/local/session`, which requires a loopback `Host` and a top-level
  navigation. Tests can no longer each own a separate user, so decide how specs
  isolate their data under the one owner. Then check every spec that covered
  accounts, guests or sign-in (`signed-out-visit.spec.ts`, `oauth-clients.spec.ts`,
  `study-playback.spec.ts`, `browser-extension-*`). Update `knowledge-docs/BROWSER_TESTING.md` (its status
  note and isolation rule) and the AGENTS.md checkpoint with the new
  Playwright count. Run the complete matrix.

## Found during the refactor, still open

- **Dead account-deletion code from phase 1.** The worker's `delete-users`
  maintenance task (`packages/compute-worker/src/jobs/maintenance.ts`,
  `operations/contracts.ts`, `api/schemas.ts`) and its broker steps
  (`claim-users`, `finalize-user` in `src/lib/server/tasks/maintenance-control.ts`,
  with `src/lib/server/admin/users.ts` and `src/lib/server/user/data-cleanup.ts`)
  are no longer queued by anything in `src/`. Remove them together with their
  tests and the generated worker client types.
- **Extension default origin.** `DEFAULT_ORIGIN` in
  `packages/browser-extension/src/api.js` still names the former hosted
  instance. It should probably default to `http://127.0.0.1:3003`, which may
  also change the manifest's host permissions.
- **Which repository publishes releases.** `GITHUB_REPOSITORY` in
  `src/lib/shared/repository.ts` (changelog, extension offers), the desktop
  Help menu link (`desktop/src/menu.mjs`), the desktop updater feed
  (`publish` in `desktop/scripts/package.mjs`) and the README's release links
  all point at upstream `richardr1126/openreader`. This fork's remote is
  `mtermos/openreader`. The owner decides whether to switch them. All of them
  must change together.
- **Audiobook downloads are buffered.** `sendStorageArtifact`
  (`src/lib/server/storage/artifact-download.ts`) reads the whole file with
  `transformToByteArray()`. With presigned redirects gone, it is the only
  download path. It should stream the object body to stay bounded.
- **Contract leftovers.** The v1 `Me` schema keeps an optional `storageLimit`
  that is never sent, and also keeps `isAnonymous` and `userType`. The compute
  limit defaults still ship `audience: 'anonymous'` rows. Removing them breaks
  the public contract, so leave them unless the owner decides otherwise.

## Not in scope

- A phone app (later; it will use `/api/v1` with the device grant).
- Replacing Next.js, NATS or SeaweedFS with something lighter.
- Dropping now-unused DB columns and tables. That needs an explicit migration
  and the owner's approval.
