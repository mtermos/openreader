# Language study

English, French, and Arabic are the languages the reader offers. A book's narration language and the interface language are separate. French narration on a French Kokoro voice is unchanged: a Kokoro server still speaks it, and local Kokoro plus every other Kokoro voice speaks French and Arabic with Supertonic 3.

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

The player has one **Study** button (`StudyMenu`). Its menu has four groups: Listen (hear the word, pause to repeat, replay the paragraph, side by side), Practice (dictate, rebuild, quiz), Words (save the word or the phrase), and Editions (pair, open, unpair). The menu is hidden, never unmounted, while closed, because several tools follow playback or hold a draft after their row is chosen.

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
- **Daily review** asks the due words either typed or as cards. A card shows the word, then the answer, and "I knew it" or "Not yet" scores it like a typed answer. The panel shows how many words are new, learning, and mastered.

Hovering a French false friend shows the real sense. Hovering an English or French cognate shows the shared sense, and a false friend is never also a cognate. Hover notes share one tooltip (`src/lib/client/reader-tip.ts`) styled from the app theme.

## Sentence translations

**Translate**, beside Highlight on a selection, opens a form with one box per target language. A saved translation or known words fill it in, and a translation model suggests the rest without replacing anything already written. The form keeps the passage it was opened for (`SentenceTranslationForm`): writing in it clears the page's selection, which neither closes it nor changes what is saved. A refused suggestion, such as a limit, shows its reason in the form.

Saved translations (`sentenceTranslations`) are what Side by side, the paragraph replay, and the bilingual audiobook speak.

All study data is account preferences in one row. `PUT /api/user/state/preferences` merges each change into the row as stored and writes only if nothing wrote it in between, so two tabs or devices each keep what they saved.

## Translation model

`/api/translate` translates one passage with the account's translation model.

- A model **on this machine** is a loopback address of the server. Only an administrator may use it, or is offered it in Settings, because on a shared install any other account could have the server call services beside the app. Desktop's single owner is an administrator.
- A model **with a provider** spends the shared provider key. It needs a full account, not a guest, and its characters count against the `tts_synthesis` character limit.
- The upstream status is logged and never returned.

A bilingual audiobook's translation clips are new speech too, so their characters are charged to the same limit once per file before the export is queued.

## Listening streak and daily goal

`listeningStreak` counts days the player was running. The same day does not add another day. A gap starts the count at one. The library shows it beside the item count when it is at least one.

`listeningGoal` is an optional daily goal of 10, 20, 30, or 60 minutes, chosen under Settings → Word bank. While audio is actually playing, the reader adds the seconds once a minute and when playback stops. The count starts again each day. The library shows "12 of 20 min today" beside the streak while a goal is set. With no goal nothing is recorded.
