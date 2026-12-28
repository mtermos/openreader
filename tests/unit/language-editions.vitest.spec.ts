import { describe, expect, test } from 'vitest';
import { paragraphIndexAt, paragraphStart, planParagraphs } from '@openreader/tts/paragraphs';
import { sanitizePreferencesPatch, type PreferenceNormalizationContext } from '@/lib/server/user/preferences-normalize';
import {
  chapterIndexAt,
  chapterStartPosition,
  editionGroupOf,
  editionPath,
  editionsAlignByParagraph,
  forgetEdition,
  languageEditionsFromPairs,
  normalizeLanguageEditions,
  paragraphStartPosition,
  rememberEditionPair,
  rememberTranslatedCopy,
  translationPercent,
} from '@/lib/shared/language-editions';
import { readerLinkFromParams } from '@/lib/shared/reading-position';

const french = 'a'.repeat(64);
const english = 'b'.repeat(64);
const arabic = 'c'.repeat(64);
const other = 'd'.repeat(64);
const context: PreferenceNormalizationContext = { showAllProviderModels: true, sharedProviders: [] };

const html = (ordinal: number, block: string) => ({
  ordinal,
  segmentKey: `s-${ordinal}`,
  text: `Sentence ${ordinal}.`,
  locator: { readerType: 'html' as const, location: block },
});

describe('paragraphs of a plan', () => {
  // Two sentences in the first block, one in the second, two in the third.
  const segments = [html(0, 'b-0001'), html(1, 'b-0001'), html(2, 'b-0002'), html(3, 'b-0003'), html(4, 'b-0003')];

  test('a paragraph is a run of sentences from one block, in plan order', () => {
    expect(planParagraphs([...segments].reverse()).map((paragraph) => paragraph.map((segment) => segment.ordinal)))
      .toEqual([[0, 1], [2], [3, 4]]);
    expect(paragraphIndexAt(segments, 1)).toBe(0);
    expect(paragraphIndexAt(segments, 4)).toBe(2);
    expect(paragraphIndexAt(segments, 9)).toBe(-1);
  });

  test('the same paragraph in a copy opens at its first sentence, and past the end at the last paragraph', () => {
    const copy = [html(0, 'b-0001'), html(1, 'b-0002'), html(2, 'b-0002'), html(3, 'b-0003')];
    expect(paragraphStartPosition(copy, paragraphIndexAt(segments, 2))).toEqual({ segmentKey: 's-1', segmentOrdinal: 1 });
    expect(paragraphStartPosition(copy, 7)).toEqual({ segmentKey: 's-3', segmentOrdinal: 3 });
    expect(paragraphStart([], 0)).toBeNull();
  });

  test('an EPUB sentence without a block anchor is its own paragraph', () => {
    const epub = [0, 1, 2].map((ordinal) => ({ ordinal, locator: { readerType: 'epub' as const, location: 'epubcfi(/6/2)' } }));
    expect(planParagraphs(epub)).toHaveLength(3);
  });

  test('a PDF paragraph is one layout block on one page', () => {
    const pdf = [
      { ordinal: 0, locator: { readerType: 'pdf' as const, page: 1, blockId: 'p1-b1' } },
      { ordinal: 1, locator: { readerType: 'pdf' as const, page: 1, blockId: 'p1-b1' } },
      { ordinal: 2, locator: { readerType: 'pdf' as const, page: 2, blockId: 'p1-b1' } },
    ];
    expect(planParagraphs(pdf).map((paragraph) => paragraph.length)).toEqual([2, 1]);
  });
});

describe('language editions', () => {
  test('a translated copy joins its source, replacing an older copy in that language', () => {
    let groups = rememberTranslatedCopy([], { sourceId: french, sourceLanguage: 'fr', copyId: english, copyLanguage: 'en', newGroupId: 'group-one' });
    groups = rememberTranslatedCopy(groups, { sourceId: french, sourceLanguage: 'fr', copyId: arabic, copyLanguage: 'ar', newGroupId: 'unused-id' });
    expect(groups).toEqual([{ id: 'group-one', members: [
      { documentId: french, language: 'fr', translatedFrom: null },
      { documentId: english, language: 'en', translatedFrom: french },
      { documentId: arabic, language: 'ar', translatedFrom: french },
    ] }]);
    const remade = rememberTranslatedCopy(groups, { sourceId: french, sourceLanguage: 'fr', copyId: other, copyLanguage: 'en', newGroupId: 'unused-id' });
    expect(remade[0].members.map((member) => member.documentId)).toEqual([french, arabic, other]);
  });

  test('copies of one source line up by paragraph; a book paired by hand by chapter', () => {
    let groups = rememberTranslatedCopy([], { sourceId: french, sourceLanguage: 'fr', copyId: english, copyLanguage: 'en', newGroupId: 'group-one' });
    groups = rememberEditionPair(groups, { documentId: english, pairedId: arabic, pairedLanguage: 'ar', newGroupId: 'unused-id' });
    const group = editionGroupOf(groups, arabic)!;
    expect(editionsAlignByParagraph(group, french, english)).toBe(true);
    expect(editionsAlignByParagraph(group, english, arabic)).toBe(false);
    groups = rememberTranslatedCopy(groups, { sourceId: french, sourceLanguage: 'fr', copyId: other, copyLanguage: 'ar', newGroupId: 'unused-id' });
    const copies = editionGroupOf(groups, other)!;
    expect(copies.members.map((member) => member.documentId)).toEqual([french, english, other]);
    expect(editionsAlignByParagraph(copies, english, other)).toBe(true);
    expect(editionGroupOf(groups, arabic)).toBeNull();
  });

  test('a full group takes no more books, and leaving keeps the rest together', () => {
    let groups = rememberEditionPair([], { documentId: french, pairedId: english, pairedLanguage: 'en', newGroupId: 'group-one' });
    groups = rememberEditionPair(groups, { documentId: french, pairedId: arabic, pairedLanguage: null, newGroupId: 'unused-id' });
    expect(rememberEditionPair(groups, { documentId: french, pairedId: other, pairedLanguage: null, newGroupId: 'unused-id' })).toEqual(groups);
    const left = forgetEdition(groups, french);
    expect(left[0].members.map((member) => member.documentId)).toEqual([english, arabic]);
    expect(forgetEdition(left, english)).toEqual([]);
  });

  test('stored groups are bounded: one group per book, one book per language, copies of members only', () => {
    expect(normalizeLanguageEditions([
      { id: 'group-one', members: [
        { documentId: french, language: 'fr', translatedFrom: null },
        { documentId: english, language: 'fr', translatedFrom: french },
        { documentId: arabic, language: 'ar', translatedFrom: other },
        { documentId: other, language: 'en', translatedFrom: null },
      ] },
      { id: 'group-two', members: [{ documentId: french }, { documentId: other }] },
      { id: 'bad', members: [{ documentId: french }, { documentId: english }] },
      { id: 'group-three', members: [{ documentId: 'not-an-id' }, { documentId: other }] },
    ])).toEqual([{ id: 'group-one', members: [
      { documentId: french, language: 'fr', translatedFrom: null },
      { documentId: english, language: null, translatedFrom: french },
      { documentId: arabic, language: 'ar', translatedFrom: null },
    ] }]);
  });

  test('old edition pairs become groups whose languages come from the books', () => {
    expect(languageEditionsFromPairs([
      { id: 'pair-english-french', documentId: english, pairedId: french },
      { id: 'pair-same-book', documentId: arabic, pairedId: arabic },
      { id: 'pair-reused', documentId: french, pairedId: other },
    ])).toEqual([{ id: 'pair-english-french', members: [
      { documentId: english, language: null, translatedFrom: null },
      { documentId: french, language: null, translatedFrom: null },
    ] }]);
  });

  test('saved preferences move editionPairs to languageEditions once', () => {
    const pairs = [{ id: 'pair-english-french', documentId: english, pairedId: french }];
    const migrated = sanitizePreferencesPatch({ editionPairs: pairs }, context, { fillMissingProvider: false });
    expect(migrated.migrated).toBe(true);
    expect(migrated.patch.languageEditions).toEqual(languageEditionsFromPairs(pairs));
    expect('editionPairs' in migrated.patch).toBe(false);
    const groups = rememberTranslatedCopy([], { sourceId: french, sourceLanguage: 'fr', copyId: arabic, copyLanguage: 'ar', newGroupId: 'group-one' });
    const kept = sanitizePreferencesPatch({ editionPairs: pairs, languageEditions: groups }, context, { fillMissingProvider: false });
    expect(kept.patch.languageEditions).toEqual(groups);
  });

  test('another edition opens at the same paragraph or chapter, playing when narration was', () => {
    expect(editionPath({ id: english.toUpperCase(), type: 'html' }, { paragraph: 4 }, true)).toBe(`/html/${english}?paragraph=5&hear=1`);
    expect(editionPath({ id: english, type: 'epub' }, { chapter: 1 })).toBe(`/epub/${english}?chapter=2`);
    expect(editionPath({ id: english, type: 'docx' }, { chapter: 1 })).toBeNull();
    expect(readerLinkFromParams(new URLSearchParams('paragraph=5&hear=1'))).toEqual({ segmentKey: null, page: null, paragraph: 4 });
    expect(readerLinkFromParams(new URLSearchParams('paragraph=0'))).toBeNull();
  });

  test('the same chapter index opens the first sentence of that chapter', () => {
    const segments = [
      { ordinal: 0, segmentKey: 'page-1', text: 'One', locator: { readerType: 'pdf' as const, page: 1 } },
      { ordinal: 4, segmentKey: 'page-2', text: 'Two', locator: { readerType: 'pdf' as const, page: 2 } },
    ];
    expect(chapterIndexAt([{ startOrdinal: 0, endOrdinal: 3 }, { startOrdinal: 4, endOrdinal: 8 }], 5)).toBe(1);
    expect(chapterStartPosition(segments, [], 'Book', 1)).toEqual({ segmentKey: 'page-2', segmentOrdinal: 4 });
    expect(chapterStartPosition(segments, [], 'Book', 3)).toBeNull();
  });

  test('progress reads as a whole percent', () => {
    expect(translationPercent({ completedParagraphs: 34, totalParagraphs: 100 })).toBe(34);
    expect(translationPercent({ completedParagraphs: 2, totalParagraphs: 3 })).toBe(66);
    expect(translationPercent({ completedParagraphs: 0, totalParagraphs: 0 })).toBe(0);
  });
});
