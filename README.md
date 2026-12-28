# OpenReader

OpenReader is a document reader with synchronized text-to-speech for one person
on their own computer. It runs as a desktop app or in your browser at
`http://127.0.0.1:3003`, with no sign-in and nothing hosted.

This is a local-only fork of
[richardr1126/openreader](https://github.com/richardr1126/openreader) by Richard
Roberson.

## What it does

- **Formats:** EPUB, PDF, TXT, Markdown and DOCX (converted to PDF with
  LibreOffice), with library previews.
- **Read-along playback:** generation starts at your position and keeps ahead
  of it. The audio is cached on one timeline per document, so seeks, reloads and
  exports reuse it.
- **Word highlighting** from Kokoro's own timings, or from Whisper alignment for
  other providers.
- **Layout-aware PDFs:** PP-DocLayoutV3 finds the reading order, joins text
  across pages and can leave out tables and charts.
- **Speech providers:**
  - *Built in:* Kokoro-82M runs inside the app, with no key. It downloads its
    voices on first use, and uses Supertonic 3 for Arabic and French.
  - *OpenAI-compatible servers* such as Kokoro-FastAPI, KittenTTS-FastAPI,
    Orpheus-FastAPI or Supertonic.
  - *Cloud:* OpenAI, Replicate, Google AI Studio, Fish Audio and OpenRouter.
    Fish Audio and OpenRouter can also clone your own voice from a sample.
- **Audiobook export** as M4B or MP3, built from the same audio cache.
- **Language study:** translation, a word bank and quizzes. A small built-in
  model (Opus-MT) translates between English, French and Arabic offline; each
  language pair downloads once on first use, about 110 MB. A larger one
  that is better with Arabic (NLLB-200, about 910 MB, non-commercial licence)
  can be chosen in Settings. It can also make a
  book's copies in the other two languages, and the reader switches between
  them at the same paragraph.
- **Study progress:** a page with a daily listening goal, a review of the words
  that are due, a streak that earns rest days, a six-month calendar, time per
  language and milestones.
- **Connected apps:** a browser extension and other local clients can use the
  library through an OAuth-protected API.

## Run it locally

You need:

- Node.js 26 and pnpm 12 (`packageManager` in `package.json`; with Corepack,
  run `corepack enable`).
- `weed` (SeaweedFS 4.48) and `nats-server` (2.11.17) on your `PATH`. These
  are the versions pinned in `desktop/runtime-binaries.json`, and the download
  URLs and SHA-256 checksums are listed there. If either is missing, startup
  stops and tells you.
- LibreOffice (`soffice` on `PATH`), only if you want to open DOCX files.

Then:

```bash
pnpm install
cp .env.example .env
# Set AUTH_SECRET in .env, for example to the output of: openssl rand -base64 32
pnpm dev
```

Open <http://127.0.0.1:3003>. The first visit signs your browser in as the
owner. There is no password. The app listens on loopback only, so other
computers can't reach it.

- `AUTH_SECRET` encrypts saved provider keys, so keep it the same between
  runs. `BASE_URL` stays `http://127.0.0.1:3003`.
- `API_BASE`, `API_KEY` and `API_MODEL_NAME` in `.env` set up a first
  OpenAI-compatible provider. After that, manage providers in
  **Settings → Providers**, where you can also download the built-in Kokoro.
- `pnpm dev` starts SeaweedFS, NATS and the compute worker next to Next.js, and
  stops them when it exits.
- For a production build, run `pnpm build`, then `pnpm start`.
- Your data is kept in `docstore/`: the SQLite database (`sqlite3.db`),
  documents and audio (`seaweedfs/`), the job store (`nats/`) and downloaded
  models (`model/`). Back up that folder to keep your library.

## Desktop app

The desktop app (`desktop/`, Electron) runs the same app with SeaweedFS,
NATS, ffmpeg and Node.js bundled. It also adds a native menu, file
associations and automatic updates. To build it:

```bash
OPENREADER_DESKTOP_BUILD_VERSION=<version from desktop/package.json> pnpm build
pnpm --dir desktop install
pnpm --dir desktop run stage
pnpm --dir desktop package
```

The desktop app signs in by itself with a secret that is new on every launch.

## Browser extension

`packages/browser-extension` builds a Chrome extension and a Safari companion
for macOS. It saves the page you're reading, or a selection, to your library.
It can also play a saved article on the page itself, with highlighting, and
control the open reader.

Builds are attached to [GitHub releases](https://github.com/richardr1126/openreader/releases).
To build one yourself, run `pnpm --filter @openreader/browser-extension build`,
then use **Load unpacked** on `dist/chrome`.

To pair it, open the extension and choose **Connect**; it already points at
`http://127.0.0.1:3003`. For the desktop app, choose **Use OpenReader Desktop**
and enter the app's address instead. Then approve it in OpenReader. The
extension registers itself as an OAuth client, so it shows as an unverified
app. It never sees your session or a password. You can disconnect it in
**Settings → Connected apps**.

## Connecting apps (public API)

Other clients use the versioned API under `/api/v1`. The specification is
served at `/api/v1/openapi.json`.

- Apps register themselves with OAuth dynamic client registration.
- They sign in with the authorization code flow and PKCE, or with the device
  flow for tools without a browser. You approve each app and its scopes on a
  consent screen.
- Scopes: `documents:read`, `documents:write`, `audio:generate`,
  `reader:read`, `reader:control` and `offline_access`.
- Access tokens last 15 minutes. Refresh tokens rotate and last 30 days.
- Discovery is at `/.well-known/oauth-protected-resource/api/v1` and
  `/.well-known/oauth-authorization-server/api/auth`.

## Development

| Command | What it does |
| --- | --- |
| `pnpm dev` | App and all services with hot reload |
| `pnpm test` | All Vitest projects, on temporary SQLite databases |
| `pnpm test:e2e` | Playwright (it starts and stops its own stack on port 3003) |
| `pnpm exec tsc --noEmit` | Type-check the app |
| `pnpm --dir packages/compute-worker exec tsc --noEmit` | Type-check the worker |
| `pnpm lint` | ESLint |
| `pnpm lint:route-errors`, `pnpm check:compute-boundary`, `pnpm check:desktop-app` | Architecture boundary checks |
| `pnpm --filter @openreader/browser-extension test` | Extension unit tests |
| `pnpm build` | Production build, including lint and types |

`AGENTS.md` and `knowledge-docs/` describe the architecture and the rules
for changing it.

## License

MIT. See [LICENSE](LICENSE). OpenReader was created by Richard Roberson
([richardr1126/openreader](https://github.com/richardr1126/openreader)), and
bundled third-party components keep their own licenses (Settings → About →
Acknowledgements).
