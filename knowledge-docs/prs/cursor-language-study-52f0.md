# Language study

Branch `cursor/language-study-52f0`.

## Done

- French and Arabic menus, with Arabic chrome right to left and book direction left on the book.
- Quotations spoken in their own language on the existing segment timeline. Off by default so stored audio keeps its key.
- Cognate hover, phrase save, cloze sheet, listening streak.

## Still true in the parent docs

`knowledge-docs/LANGUAGE_STUDY.md` describes the current behavior. Fold any correction there before merge, then delete this file.

## Checks

Unit tests cover quotation splitting, the cache key, cognates, the cloze sheet, the listening streak, and one worker synthesis of a mixed sentence. The full Vitest suite and Playwright are the completion check.
