# Reader Settings

The contracts behind the reader's appearance, browsing, voice and speech-text
settings: where each setting lives, how app defaults and book overrides
inherit, and which settings change audio identity. Playback and caching are
owned by `PLAYBACK_ARCHITECTURE.md`; providers by `TTS_PROVIDERS.md`.

These features were built for parity with the Swift app. Platform parity does
not mean cross-service sync: web and Swift keep separate libraries and
settings.

## Storage and inheritance

- App defaults live in the synced user preference JSON; book overrides in the
  document-settings JSON. None of these settings has a SQL column, and none
  needed a migration.
- Each book field inherits from the app default independently and has a small
  reset icon right after its label when overridden; a section reset sits in its
  header. Showing an override never adds a row or changes a control's height.
  A highlight layer's reset clears its color and opacity together.
- Explicit Automatic (`null`) can override a numeric app default; an absent
  book field inherits.
- A book's voice, language, model and model speed apply as they are picked
  (below). Its other audio-affecting edits are saved through the regeneration
  confirmation. Presentation edits save without re-bootstrapping or rebuilding
  audio, and speech edits preserve presentation settings.
- A delayed bootstrap response must not overwrite appearance saves
  acknowledged after the request began; later appearance writes start from the
  latest acknowledged settings.

## Where settings live

- **Reading settings (global):** display defaults, independently for PDF and
  EPUB, and keyboard shortcuts, which apply to every reader.
- **Book presentation:** layout, PDF page mode, EPUB theme and the segment and
  word highlight switches each override the global default independently. The
  old global `readerShowsLayout` is normalized into the two format defaults.
- **Appearance:** theme, typography and highlight appearance save together
  through the shared Discard/Save bar. Theme and custom colors preview on the
  page; typography and highlights preview in their samples. Discarding, or
  leaving unsaved, restores the previous theme. Failed saves keep the draft.
  Book appearance uses the same bar.
- **Voice panel:** language, model, voices, cached voices and model speed, then
  Skip when reading aloud, with PDF block kinds expanding inside it. App
  defaults sit below the Default voice section of Model & Voice settings.
- **Voice panel choices have no Apply.** A pick shows at once and is handed over
  350 ms after the last change (`VoiceSidebar`), one save at a time; a pick made
  during a save waits for it. If the book was playing or loading, it resumes at
  the same sentence once the new plan is adopted (`resumeAfterAdoption` in
  `TTSContext`). Another model waits for that model's voice list first.
- **Language** (`BookLanguagePicker`) is Automatic, English, العربية or Français,
  in the Voice panel and in Document settings.
- **Model & Voice settings** save each choice by themselves after 500 ms, or at
  once when the page is left. A choice made during a save is saved after it. Typed
  fields (custom model name, instructions, OpenRouter options) keep the
  Discard/Save bar, and choices made while one is unsaved wait with it. The
  translation model saves on choice, or when its field loses focus.
- **Picking a voice switches to it.** Where the provider can mix Kokoro voices, a
  **Blend** button makes picks add to the mix instead; it starts on when the
  current voice is already a blend. Supertonic speakers never blend.
- **Advanced (one collapsed card):** local text grouping, added pauses and the
  per-book **Recording length** (`playback.maxSegmentLength`): the most text
  generated as one recording, up to **Whole paragraph** (1,200 characters, the
  maximum; a longer paragraph is split between sentences). A recording never
  crosses a paragraph. It does not change what is highlighted or clicked, which
  is always one sentence.
- **PDF Layout switch:** the per-document block overlay.

Rows use the shared settings rows with leading icons and ⓘ help popovers.
Explanations live in the popovers, not extra rows. Rows share one right-aligned
control column and wrap below their labels when the panel is narrow.
Collapsible sections animate measured height, respect reduced motion, keep
collapsed contents inert, and use `overflow: clip`: with `overflow: hidden`,
WebKit moved reset buttons between pointer-down and pointer-up and dropped
clicks.

## Typography

| Setting | Default | Values |
| --- | --- | --- |
| Font family | Default (publisher) | Default, serif, sans, rounded, mono; existing system fonts only |
| Text size | 100% | 75 to 160%, step 5% |
| Line spacing | 1.5 | 1.1 to 2.2, step 0.1 |
| Paragraph spacing | 1 em | 0.25 to 2 em, step 0.25 |
| Letter spacing | 0 em | 0 to 0.12 em, step 0.01 |
| Reading width | 100% of the current baseline | 40 to 100%, step 10% |
| Alignment | Default (publisher) | Default, left, justified |

Font family and size show first; More typography reveals the rest. Untouched
settings preserve the reader's current appearance and publisher styles. Layout
measurement and rendered typography must agree, so reflow keeps the logical
location and the active word and segment mappings. PDF page typography is not
affected.

## Highlight appearance

Segment and word highlighting are independent on EPUB, flowing text and PDF;
turning segment styling off keeps the mapping word-only mode needs. Each layer
has one color and one opacity control. Settings lead with a live preview and
four color samples. Global switch defaults stay independent for PDF, EPUB and
flowing text.

## Browsing and following narration

Follow state is local to the open reader. Page turns and scrolls never change
the narration cursor, saved progress, generation window or audio identity.
Turning Follow narration on, or choosing Return to narration, moves only the
view and works while paused. Text taps, player seeks, contents, search and
bookmarks are explicit playback seeks and turn following back on. Resuming
playback alone keeps manual browsing.

## Voice favorites

A favorite is the tuple of resolved provider configuration reference, model ID
and voice ID, serialized as a JSON tuple so IDs containing separators cannot
collide. Favorites are stored in the preference JSON independently of
the voice choice. Starring is independent of selection and preview, and
never starts audio work. Unavailable favorites are kept. Filtering composes
with search and language and always offers a way back to all voices.

## Skip when reading aloud

- **Citations** (off or on): numeric groups such as `[1, 3–5]` and author–year
  groups such as `(Smith, 2024)`. The whole balanced group must match; bare
  numbers and years are still spoken.
- **Bracketed text:** off, square brackets, parentheses, or both. Nesting and
  multi-sentence passages are handled; an unmatched opening bracket is kept.
  Bracket context resets at each section boundary, so malformed text cannot
  silence later EPUB chapters or PDF pages.
- Both default to off. PDFs show these rows with the block-kind controls. PDF
  skip kinds inherit the app default when absent; an explicit empty array skips
  nothing. With no saved app default either, the default depends on when the
  PDF was added (see `PDF_LAYOUT.md`).
- Settings → TTS Save writes only the fields the user changed. Untouched
  defaults stay unsaved, so a later change to a default still reaches them.

Plan text, segment keys, ordinals, anchors, bookmarks and saved locations are
unchanged. Filtering runs over the whole ordered plan before a generation
window is chosen, so seeking into a bracketed passage behaves like playing
through it. The result carries an exact spoken-to-source character map; provider
word timings and alignment are mapped back to the source before they are
published. A fully omitted segment becomes short silence with no provider
request.

With both controls off, cache hashes keep their released values. With
filtering on, keys include the filter version, the effective options and the
actual spoken text (a sentence inside a multi-segment bracket can be spoken
differently from the same sentence outside it). Unfiltered audio is reused
when the settings are turned back off.

## Added pauses and local text grouping

- **Between recordings:** silence after each narration segment, for every
  provider.
- **Between pieces** and **Text grouping** (worker-local Kokoro only): a
  piece-length target and silence between model passes inside a segment.
  External providers do their own splitting, so these are hidden and ignored
  for them.
- Pauses are 0 to 2,000 ms in 50 ms steps; piece length is a 50 to 450
  character target in 25-character steps, preferring sentence and word
  boundaries within Kokoro's 510-phoneme limit. These are piece and block
  boundaries, not guaranteed sentences or paragraphs, and they never change the
  reader plan or its maximum segment length.
- Automatic keeps each engine's released behavior, which on web adds no
  silence, so it shows 0 ms. Natural pauses in the voice are never trimmed.
- Stored as `voiceCustomization` with `pieceCharacterLimit`,
  `piecePauseMilliseconds` and `blockPauseMilliseconds`, each a number or null.
  Absent values normalize to Automatic. Controls are inline rows with Automatic
  and numeric presets; a slider appears only while editing a Custom value.

Non-default effective customization adds a versioned suffix to the audio
identity and to in-memory synthesis deduplication. Automatic and explicit zero
keep the released keys because they produce identical audio, and local-only
fields never affect an external provider's cache.

Kokoro inserts PCM silence between chunks and at the segment tail before the
single MP3 encode; source-token spans include every preceding gap. External
audio gets whole CBR silence frames at the tail, rounded to the nearest
26.1 ms MP3 frame. Exact sidecar durations include all silence and drive
streaming, seeks, highlighting and exports, and pending estimates and the
stream's advertised upper bound account for it too. Both timing readers decode
settings stored as JSON strings as well as objects, so bootstrap, resumed
sessions and worker streams agree. Browser playback rate scales pauses with the
speech, and voice previews use the effective customization without entering
the document cache.

## Not planned

As of the parity work (2026-10-26), these were explicitly out of scope:
additional local ONNX models beyond Kokoro, offline or chapter downloads, new
cache-retention workflows, export redesign or new formats, lookup,
translation and annotations, player layout changes and remappable shortcuts,
Zotero, WebDAV and cross-product sync.
