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
- Each piece is synthesized with the engine that already speaks that language, then joined in order. Kokoro keeps its own word times. A Supertonic piece spreads its words evenly across that piece. The canonical session and segment ordinal do not change.
- The model's speed is the book's speed. The player rate is still the rate for the book language.

`quotationSpeechRuns` returns null when the sentence never leaves the book language, so those segments use the ordinary synthesis path.

## Words

Saved words, phrases, scores, and review dates are account preferences (`wordBank`). A phrase is a few words around the spoken word, editable before it is stored, in the same bank. The bank downloads as text. A cloze sheet blanks each saved word in its sentence and lists the answers after the prompts.

Hovering a French false friend shows the real sense. Hovering an English or French cognate shows the shared sense, and a false friend is never also a cognate.

## Listening streak

`listeningStreak` counts days the player was running. The same day does not add another day. A gap starts the count at one. The library shows it beside the item count when it is at least one.
