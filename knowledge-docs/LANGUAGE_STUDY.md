# Language study

English, French, and Arabic are the languages the reader offers. A book's narration language and the interface language are separate. French narration on a French Kokoro voice is unchanged: a Kokoro server still speaks it, and local Kokoro plus every other Kokoro voice speaks French and Arabic with Supertonic 3. For such a book the voice list offers Supertonic's ten speakers (Female 1–5, Male 1–5; `SUPERTONIC_VOICES`) in place of the Kokoro voices that cannot be heard in it (`voicesForBook`), and a chosen speaker is spoken by Supertonic with any Kokoro provider.

## Menus

`interfaceLanguage` on the account is `en`, `fr`, or `ar`. It translates the library, settings navigation, player controls, and the study controls. `document.documentElement` receives that language and direction, so Arabic chrome runs right to left. Book text keeps the book's own direction.

Strings live in `src/lib/shared/interface-language.ts`. English labels that browser tests address stay the English text.

## Quotations on one timeline

**Skip when reading aloud → Quotations** is off unless chosen. While it is off, the playback settings hash does not change and existing audio is reused.

While it is on, a sentence can contain more than one language and still be one segment:

- A quotation in `« »`, `“ ”`, `‘ ’`, or straight double quotes is classified as English or French from its words. A short quotation with no signal stays in the book language.
- Arabic script switches even outside quotation marks.
- A spelling English shares with French (`pour`, `ma`, `pas`) does not switch a quotation on its own. It counts only beside a word or accent that cannot be English, or in a French book.
- Each piece is synthesized with the engine that already speaks that language, then joined in order. Kokoro keeps its own word times. In a mixed sentence a Supertonic piece spreads its words evenly across that piece. A sentence that is one quotation has one voice, so without word times of its own it is aligned by Whisper like any other segment. The canonical session and segment ordinal do not change.
- The model's speed is the book's speed. The player rate is still the rate for the book language.

`quotationSpeechRuns` returns null when the sentence never leaves the book language, so those segments use the ordinary synthesis path.

## Speech language

With the language on **Automatic**, a Kokoro voice normally decides the language. A French or Arabic book is the exception: it keeps its own language under a voice of another language, so Supertonic speaks it (`resolveTtsLanguage`, then `kokoroSupertonicLanguage`). The Supertonic download is shared and is not cancelled by a pause or a seek.

A pronunciation written with a capital letter (`WHO`, `US`) matches only as written. A lowercase phrase ignores case.

## Study tools in the player

The player has one **Study** button (`StudyMenu`). Its menu has four groups: Listen (hear the word, pause to repeat, replay the paragraph, side by side), Practice (dictate, rebuild, quiz), Words (save the word or the phrase), and Editions (open this paragraph or chapter in each other edition, pair a book you already have, leave the group). The menu is hidden, never unmounted, while closed, because several tools follow playback or hold a draft after their row is chosen.

A tool that needs room opens in the tray above the transport controls (`StudyTray`). The tray holds one panel: opening another closes the one before it. Short results ("Saved.") show as a status line there for five seconds (`StudyNote`). The sleep timer sits beside the Study button and can add five minutes to a running timer.

Dictation and the rebuild board practise one sentence, not the whole segment. A segment can hold several sentences, so `practiceSentence` picks the one containing the spoken word.

## Words

Saved words, phrases, scores, and review dates are account preferences (`wordBank`). A phrase is a few words around the spoken word, editable before it is stored, in the same bank.

**Settings → Word bank** owns the bank:

- The study languages and the hover notes save as they are changed.
- A word is added with its translation and an optional sentence. Score, review date, and knowledge are never typed in: reviews set them.
- **Import a list** reads a text file with one `word<tab>translation` (or `word - translation`) per line. A word already in the bank keeps its saved copy and its review history (`importWordList`).
- The list can be searched, ignoring case and accents, and filtered by knowledge. Clicking a word's knowledge badge steps it from new to learning to mastered and back.
- **Download** offers the plain text, the cloze sheet (each saved word blanked in its sentence, answers after the prompts), and an Anki deck: tab-separated text Anki imports as it is, the word in front, the translation and the sentence behind (`ankiDeckText`).
- A line at the top says how many words are due and links to the **Daily review** on the Progress page (below).

Hovering a French false friend shows the real sense. Hovering an English or French cognate shows the shared sense, and a false friend is never also a cognate. Hover notes share one tooltip (`src/lib/client/reader-tip.ts`) styled from the app theme.

## Sentence translations

Resting the pointer on a sentence underlines it and shows a small toolbar beside it (`PassageToolbar`) in the text, EPUB and PDF readers: **Read from here**, and Translate with one button per target language. Selecting text shows the same toolbar at once, with the highlight colors. A selection that cuts a word, or misses only a word or two of a sentence, is completed before it is translated (`translationRange`), because a model translates a cut sentence badly.

A language button opens the translation panel (`SentenceTranslation`) next to the passage (`placeBeside`, never over it when there is room). It shows the passage, the language it is read as, the target, and one editable translation that grows with its text; English, العربية and Français switch in one click on either side. **Save translation** and **Copy** act on what the box holds. A saved translation wins over a suggestion, and a suggestion never replaces what was written. The panel keeps the passage it was opened for: writing in it clears the page's selection, which neither closes it nor changes what is saved. A refused suggestion, such as a limit, shows its reason in the panel. A passage can have up to 1,000 characters (`src/lib/shared/sentence-translation.ts`), the same as a bilingual audiobook's clip.

Saved translations (`sentenceTranslations`) are what Side by side, the paragraph replay, and the bilingual audiobook speak. The last two take one saved for the whole paragraph, else one for each segment, else one for each of its sentences (`savedParagraphTranslation`).

Saved words, translations, language editions, study languages and the daily goal are the owner's preferences in one row; the days studied are not (see Study progress). Every write goes through `changePreferences` (`src/lib/server/user/preferences-store.ts`): the preferences route and the registration of a translated copy each merge their change into the row as stored and write only if nothing wrote it in between, so two tabs, devices or a finishing copy never undo each other.

## Split reading view

**Side by side** in the Study menu opens the translation next to the book, for every format. The book keeps its own renderer and place; the other side is a plain-text pane (`SplitPane`, `SplitText`). Arabic is always the right-hand side, and a narrow screen puts the translation below.

- **Pairs.** `SplitModel` (`src/lib/shared/split-reading.ts`) turns the plan into paragraphs of sentence pairs, one or more sentences of the book and their translation. Sentences come from `sentenceSpans` (`@openreader/tts/sentences`), which the built-in translator also uses. An aligned translated copy with the same number of paragraphs supplies the text when there is one; its sentences are paired by order and length, and a paragraph with no clear match is one pair.
- **Languages.** `readingTargets` offers every other reader language whatever is being studied, the study target first. The paragraph replay and the bilingual audiobook still use `replayTargets`.
- **Joining the sides.** `SplitBridge` (`SplitReadingContext`) connects a surface (the book) and the pane without state, so neither renders again when the other moves. One side leads scrolling at a time, the one last moved by hand. Text that scrolls is kept level on a reading line; books in pages follow by the segments on screen.
- **Controls** sit in the reader's top bar (`SplitControls`), never above the pane, so both texts start at the same height. Notes and failures show over the pane's lower edge for the same reason.
- **Saved highlights** are shown on both sides and edited on the book's side.

A plan segment is one recording and often holds several sentences. `spokenSentence` (`src/lib/shared/spoken-sentence.ts`) names the one being spoken, from the spoken word's place, or from the share of the recording heard until words are timed. `TTSHighlightContext` carries it, and every renderer and the pane paint only that sentence. Choosing a sentence on either side starts there, inside its recording (`PLAYBACK_ARCHITECTURE.md`).

## Translation model

`/api/translate` translates one passage (at most 2,000 characters) with the owner's translation model (`translationModel.placement`):

- **Built-in (offline)**, the default and what a missing or empty setting means (`builtin`). The compute worker translates with one of two model sets, chosen by `translationModel.offline`, both quantized ONNX conversions by Xenova (`translationSteps`):
  - **Quick** (`opus-mt`, the default): Opus-MT (Helsinki-NLP, Apache-2.0), one MarianMT model per direction: `en-fr`, `fr-en`, `en-ar` and `ar-en`, about 110 MB each. French and Arabic have no model between them, so they go through English. The English to Arabic model is told its target with a sentence-initial `>>ara<<` token.
  - **Better Arabic** (`nllb-200`): NLLB-200 distilled 600M (Meta, CC-BY-NC-4.0, non-commercial use only), one model of about 910 MB, for French to Arabic, Arabic to French and English to Arabic; the other directions still use Opus-MT (`NLLB_DIRECTIONS`). The input starts with the source language's token and the answer is forced to start with the target's (`languageTokens`). On 16 everyday sentences with reference translations (chrF, Opus-MT then NLLB-200) it scored fr→ar 74 and 78, ar→fr 81 and 84, en→ar 78 and 81, but ar→en 82 and 82, fr→en 88 and 87, en→fr 91 and 90, at about 3 seconds a sentence instead of 0.5 to 1 (so hours for a long book's copy). On literary prose both still make plain mistakes. A full 1,000-character passage takes about a minute, which `/api/translate` allows for. Its published file unpacks the whole vocabulary table at every token, which is most of that time and why it holds about 3 GB while it works.
  - Translated copies of a book use the same choice; a checkpoint made with the other model set is not continued.
  - A model downloads on first use into `DOCSTORE_DIR/model/<name>`: encoder, merged decoder, tokenizer and configs, every file pinned to a revision, size and SHA-256 like the other models (`translation/model-files.ts`, through `ensurePinnedModelFiles`). Concurrent requests share one download, and a request that stops waiting does not cancel it.
  - The app calls the worker's `POST /v1/translations` (boundary 2, `COMPUTE_WORKER_TOKEN`). No provider, key or account is involved and nothing is stored. If the model is still downloading after 30 seconds, the worker answers 503 `TRANSLATOR_DOWNLOADING` with the download's bytes, and the app passes that on; the screens say "Downloading the translator… 40 of 113 MB" instead of retrying.
  - The text is cut into sentences per line (long ones at a clause or a space, under 400 characters) and each piece is decoded with a four-beam search (`translation/beam-search.ts`), up to 1.5 times its length plus ten tokens. Typographic punctuation is normalized first (`translation/text.ts`). The models run on their own thread (`translation-thread-worker.mjs`), one piece per call, so a closed request stops between pieces and playback never waits on the event loop. Two models stay loaded, and all are released after ten minutes without a translation (`translation/seq2seq.ts`). Recent pieces are kept in memory.
  - It is local, so it needs no administrator and is not charged.
- A model **on this machine** is a loopback OpenAI-compatible server. Only an administrator may use it, so the server never calls services beside the app for anyone else; the local owner is always an administrator.
- A model **with a provider** spends the shared provider key, and its characters count against the `tts_synthesis` character limit.
- The upstream status is logged and never returned.

Translations fill in by themselves, always editable and never over what the reader typed (`src/lib/client/api/translate.ts` keeps recent answers for the page):

- **Save the word or phrase** fills its translation as the panel opens, and again for another target language or an edited word.
- **Translate** on a hovered or selected passage fills the panel, starting from the word-bank gloss, and again when either language changes.
- **Settings → Word bank** suggests the translation once a word is typed. **Import a list** also takes a word or short phrase alone on a line; those are translated two at a time with a count, and a word already saved is not translated again. Short lines without separators are a word list; a parallel text needs its line pairs separated by blank lines (`wordListImport`).
- **Side by side** translates the sentences on screen that have no saved translation, then about 4,000 characters ahead, one request at a time. It never cancels a running request and stops after three failures in a row until the reader retries. A saved translation always wins.

A bilingual audiobook still speaks only saved translations: its clips and their identity are fixed before the export is queued. Its translation clips are new speech too, so their characters are charged to the same limit once per file before the export is queued.

## Translated copies and language editions

A book can exist in English, French and Arabic at once. `languageEditions` (an account preference, `src/lib/shared/language-editions.ts`) is the one owner of which books are the same book: groups of at most three documents, each document in one group, each language at most once. A member records its language and, for a translated copy, the document it was translated from (`translatedFrom`). A member paired by hand has no recorded language; its document's language decides, and one whose language is unknown or already taken is listed only in the Study menu, by name. The older `editionPairs` preference is read once as groups of two such members and is not written again (`languageEditionsFromPairs`, applied by the preferences route).

**The language switch** (`LanguageSwitch`) sits in the reader's top bar for a book in one of the three languages: `FR | EN | AR`, the current document highlighted and the original's language underlined. A language that has a document opens it at the same place, and keeps narration going when it was playing (`?paragraph=<n>&hear=1`; a paused reader stays paused). A missing language opens a short offer, "Translate into English", which starts a copy; the switch then shows its percentage ("Translating… 34%", or "Getting the translator ready…" while a first use downloads the model), with a Stop button, and an error with Try again when it failed. When the copy is registered the switch reads its status again and the language can be opened. Copies are always made from the group's original, so the switch works the same from any member.

**Same place.** Copies of one original (and the original itself) line up paragraph by paragraph: paragraph N of each is the same passage (`editionsAlignByParagraph`). A paragraph is a run of plan segments read from one source block, its HTML block anchor or its PDF page and layout block; an EPUB plan records no block ends, so each segment is a paragraph there (`@openreader/tts/paragraphs`). Nothing is stored for the mapping: both readers derive it from their own plans, and a position past the copy's end opens its last paragraph. Books paired by hand open at the same chapter instead.

**Making a copy** is the worker's `document_translation` operation (`POST /v1/translations/documents`, with `/status` and `/cancel`). The app's `/api/documents/{id}/translations` route reads the source's plan (admitted like search and contents), resolves the source language from the group or the document, and creates the operation; `GET` reports the group and any copy in progress, `DELETE ?language=` stops one, and `/event-ticket` signs the operation's event stream for the switch, which follows it with the ordinary operation SSE (no polling).

- One operation per owner, original and target language (`document_translation|v1|<owner>|<document>|<language>`): a second request joins it. A succeeded operation is not reused, so a deleted copy can be made again.
- One copy is translated at a time, on the translator's own thread, one sentence piece per call. Narration never waits on it, and the operation is outside the compute limits because it is local and charges no provider.
- Each paragraph's text goes to the translator in pieces of at most 2,000 characters. A paragraph without letters (a scene break, a number) is kept as written, and an empty answer keeps the source text, so no paragraph is lost.
- Progress (`phase`, paragraphs done and total, download bytes) is published about once a second. Every 15 seconds the translated paragraphs are checkpointed beside the operation's working files, so a redelivered job after a worker restart continues from there (three deliveries at most). A cancel fails the operation with `TRANSLATION_CANCELLED`; the heartbeat aborts the job between pieces and the working files are removed.
- The copy is plain text, or Markdown when the original's outline names chapters: a paragraph that opens a chapter and names it becomes a heading of the same depth, so chapters line up too. Every paragraph is one block; a line that Markdown would read as a list, quote, rule or table starts with an invisible word joiner. The worker checks that the reader will parse exactly one block per paragraph, else writes plain text.
- The worker writes the file under `document_translations_v1/` and hands it to the app over the broker (`POST /api/internal/compute/translations`, boundary 4). The app copies it into the library as an ordinary document named `<title> (English)`, `(Français)` or `(العربية)`, in the original's folder, with its document language set, so playback picks the engine, voice and Arabic right-to-left direction as for any book. It then records the copy in the original's group. The same text registered again is the same document and keeps its reading position and audio.

## Study progress

The **Progress** page (`/app/progress`, `src/components/progress/`) shows the daily goal, the daily review, the streak, a calendar, time and answers per language, and milestones. The library toolbar button (`StudyProgressButton`) shows today's goal and the streak and opens the page, as does **Progress** in the library sidebar. Its words, in the three interface languages, are in `src/lib/shared/progress-text.ts`.

**What is stored.** `study_days` has one row per owner, calendar day and language (`en`, `fr`, `ar` or `other`): seconds listened, answers, and correct answers. Nothing else is kept. The streak, rest days, totals, calendar and milestones are computed from those rows by `studySummary` (`src/lib/shared/study-progress.ts`), so they cannot disagree with the history. The account export includes the rows (`studyDays`).

**The rules.**

- A day counts after 60 seconds of listening, or one answer, right or wrong. Listening adds up across languages.
- Every seventh day that counts earns a rest day, and at most two wait at once (days stop counting toward the next while two wait). A missed day uses one by itself: the streak continues but does not grow. A gap longer than the waiting rest days ends the streak and drops them. Today is still open, so it is never a missed day.
- The daily goal is a preference, `listeningGoalMinutes`: 5, 10, 15 (the default), 20, 30, 45 or 60 minutes, or 0 for no goal, chosen on the page. Listening is recorded without a goal too, and the goal does not decide whether a day counts.
- Milestones are hours listened, right answers, and the best streak, each with the day it was reached.
- The calendar shows 26 weeks, this one included, Monday first.

**Recording.** `StudyProgressProvider` is the one owner on a page; `StudyRecorder` holds what is waiting to be sent.

- Listening counts only while audio is really playing (`playbackPhase === 'playing'`), under the book's narration language (`RecordListening` in `ReaderShell`). It counts passed time, so the playback speed does not change it, and a computer that slept adds about a minute at most. A browser lock lets one tab count at a time (`listening-clock.ts`).
- Answers come from the daily review, the quiz, dictation and the rebuild board. A dictated or rebuilt sentence counts once, on its first check.
- Each addition belongs to the day it happened in the reader's own time zone, so an evening past midnight fills both days. It is sent every 30 seconds while playing, when playback stops, after each answer, and as the page closes. What could not be sent stays in the open page and goes with the next send, for up to seven days back.
- `POST /api/user/study` adds to the stored days and never replaces them, so two tabs or devices both count. It reads the history before and after in one transaction and returns the goal or milestones this addition reached, so each is announced once. `GET /api/user/study?today=YYYY-MM-DD` returns the summary. The date must be the server's own or one day either side.

**Daily review** asks the due words either typed or as cards. A card shows the word, then the answer, and "I knew it" or "Not yet" scores it like a typed answer. The card shows how many words are new, learning, and mastered. The word's next review date is saved in `wordBank`; the answer is study progress.

**Older data.** Migration `0033_study_days` replaced the `listeningStreak`, `listeningGoal`, `wordReview` and `sectionQuizzes` preferences. The listening and review streaks became the days they stood for, marked `carried_over`: they count without minutes and appear under "Other or earlier". The latest goal day's seconds and the chosen goal were kept. Scores per quizzed section were dropped; a quiz shows only its own score while it runs.
