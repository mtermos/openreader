import { describe, expect, test } from 'vitest';
import { nextDocumentAfter } from '@/lib/client/library/next-document';
import { readerLanguageIsArabic } from '@/lib/shared/reader-languages';

const books = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Beta' },
  { id: 'c', name: 'Gamma' },
];

describe('next document in a folder', () => {
  test('returns the following book and stops after the last', () => {
    expect(nextDocumentAfter(books, 'a')?.id).toBe('b');
    expect(nextDocumentAfter(books, 'c')).toBeNull();
    expect(nextDocumentAfter(books, 'missing')).toBeNull();
  });
});

describe('Arabic reading direction', () => {
  test('treats an Arabic tag as right to left and leaves French and English left to right', () => {
    expect(readerLanguageIsArabic('ar')).toBe(true);
    expect(readerLanguageIsArabic('ar-EG')).toBe(true);
    expect(readerLanguageIsArabic('fr')).toBe(false);
    expect(readerLanguageIsArabic('en-US')).toBe(false);
    expect(readerLanguageIsArabic('auto')).toBe(false);
    expect(readerLanguageIsArabic(null)).toBe(false);
  });
});