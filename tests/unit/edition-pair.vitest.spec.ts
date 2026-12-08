import { describe, expect, test } from 'vitest';
import {
  chapterIndexAt,
  chapterStartPosition,
  editionChapterPath,
  forgetEditionPair,
  normalizeEditionPairs,
  pairedDocumentId,
  rememberEditionPair,
} from '@/lib/shared/edition-pair';

const left = 'a'.repeat(64);
const right = 'b'.repeat(64);
const third = 'c'.repeat(64);

describe('paired editions', () => {
  test('a book has one partner, from either side', () => {
    const pairs = rememberEditionPair([], left, right, 'pair-english-french');
    expect(pairedDocumentId(pairs, left)).toBe(right);
    expect(pairedDocumentId(pairs, right)).toBe(left);
    const replaced = rememberEditionPair(pairs, left, third, 'pair-english-arabic');
    expect(replaced).toHaveLength(1);
    expect(pairedDocumentId(replaced, left)).toBe(third);
    expect(forgetEditionPair(replaced, third)).toEqual([]);
    expect(normalizeEditionPairs([{ id: 'pair-same', documentId: left, pairedId: left }])).toEqual([]);
  });

  test('the same chapter index opens the first sentence of that chapter', () => {
    const segments = [
      { ordinal: 0, segmentKey: 'page-1', text: 'One', locator: { readerType: 'pdf' as const, page: 1 } },
      { ordinal: 4, segmentKey: 'page-2', text: 'Two', locator: { readerType: 'pdf' as const, page: 2 } },
    ];
    expect(chapterIndexAt([{ startOrdinal: 0, endOrdinal: 3 }, { startOrdinal: 4, endOrdinal: 8 }], 5)).toBe(1);
    expect(chapterStartPosition(segments, [], 'Book', 1)).toEqual({ segmentKey: 'page-2', segmentOrdinal: 4 });
    expect(chapterStartPosition(segments, [], 'Book', 3)).toBeNull();
    expect(editionChapterPath({ id: right, type: 'epub' }, 1)).toBe(`/epub/${right}?chapter=2`);
  });
});
