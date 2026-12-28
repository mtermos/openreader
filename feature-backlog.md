# Feature backlog

Personal list for OpenReader work. Add a checkbox line anywhere below, or say so in chat and it will be appended here.

French narration for a French book stays as it is.

The canvas did not keep which ideas had already been added, so every idea from that list is included below. Delete any line you do not want.

## Doing

- [x] Keep English, French, and Arabic. Leave the current French narration as it is. Reader Settings already lists French and Arabic among many other languages. The language menu, Gutenberg catalog, and automatic detection should offer English, French, and Arabic.

## Language learning

One source language (the book) and one or more target languages (what you are learning).

- [x] One source language, one or more target languages. Hover, saved words, quizzes, and paragraph replay follow that pair.
- [x] Hover or tap a word to translate it, with the sentence it came from. The gloss can come from a glossary you keep or a translation source you host.
- [x] Selecting a sentence offers to translate the whole sentence into the target languages. The offer sits on the selection, beside saving a highlight, and the translation can be saved with that sentence.
- [x] Save the word, the translation, the sentence, and the place in the book. Later review can replay that spot from the cached audio.
- [x] Quiz a chapter, a highlight, or a passage you select: pick the translation, fill the blank, or type it. The quiz shows its score while it runs, and every answer counts on the Progress page.
- [x] Keep the word bank in the app's database. Saved words, scores, and review dates stay with the library. OpenReader already stores the library in SQLite, with a data export. The word bank fits there. Firebase would be a login and a second database beside it.
- [x] Study from text files, and export the word bank. TXT and Markdown already open as books. A learning file can be a word list, or a parallel text with one line in the source language and the next in a target language. The saved bank downloads as a text file: word, translation, and sentence.
- [x] Read a paragraph, then hear it in another language. The player speaks the current paragraph in the source language, then the same paragraph in a target language, and stays on that paragraph.
- [x] A speed for each language. French can stay slow while you are learning it, and Arabic and English stay fast. The speed follows the language being spoken, including when a paragraph is read in one language and then another. The player currently has one speed for the whole book.
- [x] Every voice and translation model, local or with an API key. Each voice model and each translation model can run on this machine, or through an API key. Kokoro already runs locally on the worker. OpenAI, Google, Fish Audio, OpenRouter, Replicate, and a custom server already run remotely. The same model should be available both ways, and translation models should get that same choice.
- [x] Color words by how well you know them. New words stay marked, learning words use a second mark, and words you have mastered fade. Narration highlighting still follows the audio.
- [x] Bring saved words back on a schedule. A short daily review asks for words that are about to slip, using the sentence they came from. The review is on the Progress page, and one answer makes the day count.
- [x] Hear the word, then the whole sentence. A tap plays that word in the target voice, then the sentence it lives in.
- [x] Leave a pause so you can say the sentence. The sentence plays, the player holds for you to repeat it aloud, then the next sentence starts.
- [x] Type the section you just heard. Dictation hides the text and you type what you heard. French accents and Arabic script are part of the check.
- [x] Show the source and the translation side by side. Highlighting follows whichever column is speaking, and a click swaps the spoken side.
- [x] Pair two editions of the same book. Gutenberg has many books in more than one language. Linking an English copy to a French or Arabic copy lets you step through matching chapters.
- [x] Hide Arabic vowel marks until you ask. Reveal them on the word or the paragraph. The spoken audio can keep the vowels either way.
- [x] Flag false friends as you hover. Words like the French actuellement get a warning and the real sense.
- [x] Slow down on words you have not saved. Familiar words keep your speed. Saved and mastered words stay at full speed.
- [x] Export a bilingual audiobook. The existing M4B and MP3 export can speak each paragraph in the source voice and then in a target voice.
- [x] Rebuild the sentence you just heard. The words of the last sentence become tiles and you put them back in order.

## Reading and library

- [x] Arabic speech and right-to-left reading. Local Kokoro has no Arabic voice and no French phonemizer, so Arabic, local French, and French read with any other Kokoro voice are spoken by Supertonic 3. A Kokoro server still speaks French when the selected voice is already French. Word highlight, the text column, and seek should follow Arabic script. Flowing text and EPUB still read left to right. Gutenberg’s language filter has no Arabic.
- [x] Menus in French and Arabic. Narration stays on the book. Buttons, settings, and the library follow Settings → Account → Menus. Arabic chrome runs right to left, and a book keeps its own direction.
- [x] Pronunciation list for names and set phrases. A short per-book list could fix a name, an acronym, or a word the voice says wrong. Skipping citations already regenerates audio from your position.
- [x] Repeat the current sentence, reusing the same playback timeline.
- [x] Books that mix English, French, and Arabic. Quotations can be spoken in their own language inside the same timeline. Arabic script switches even without quotation marks. Turn it on under Skip when reading aloud → Quotations. Existing audio stays until that switch is on.
- [x] Search inside a book and jump the audio there. Library search matches the document name.
- [x] Sleep timer, or stop at the end of the chapter. Chapters already come from the book outline.
- [x] Play the next book in the folder when one finishes.
- [x] Listening time left on each library card, from the cached segment durations.
- [x] One study streak. A day counts after a minute of listening or one answer in a review, quiz, or exercise. Every seventh day that counts earns a rest day, which covers a missed day by itself.
- [x] Flag cognates on hover. A word that looks the same in English and French and means the same thing gets a note. False friends stay warnings.
- [x] Save the phrase around the current word, and edit it before it is stored.
- [x] Download a cloze sheet from the word bank: each saved sentence with the word blanked, then the answers.
- [x] One Study menu in the player. Every study tool is a row in one menu, and a tool that needs room opens in one panel above the controls instead of adding buttons to the bar.
- [x] Practise one sentence at a time. Dictation and the rebuild board use the sentence being spoken, even when a paragraph is one long segment.
- [x] Review saved words as flashcards. See the word, show the answer, and mark it known or not yet. Typed review is still there.
- [x] Search and filter the word bank, and step a word from new to learning to mastered with a click.
- [x] Import a word list from a text file. Words already saved keep their review history.
- [x] Download the word bank as an Anki deck.
- [x] A daily listening goal. Choose 5 to 60 minutes, or no goal, on the Progress page. The library shows today's minutes beside the streak.
- [x] A Progress page: the goal, the daily review, the streak, a six-month calendar, time and answers per language, and milestones.
- [x] Add five minutes to a running sleep timer.
