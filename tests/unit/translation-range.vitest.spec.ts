import { describe, expect, test } from 'vitest';
import { passageLanguage } from '@openreader/tts/quotation-languages';
import { translationTargets } from '@/components/reader/SentenceTranslation';
import { highlightText, translationRange } from '@/lib/client/reader/bookmarks';

const text = "Je m'appelle Claire et j'habite à Lyon. Mon voisin, M. Dupont, est très gentil. Il a deux petits-fils : Hugo et Yann.";
const plan = [{ ordinal: 0, key: 'first', text, ownerLocator: null }] as unknown as Parameters<typeof highlightText>[0];

function translated(selected: string): string {
  const startOffset = text.indexOf(selected);
  return highlightText(plan, translationRange(plan, { start: 0, end: 0, startOffset, endOffset: startOffset + selected.length }));
}

describe('the passage a selection is translated as', () => {
  test('completes a word the drag cut', () => {
    expect(translated('oisi')).toBe('voisin');
    expect(translated('très gent')).toBe('très gentil');
  });

  test('completes a sentence that misses a word or two', () => {
    expect(translated("ppelle Claire et j'habite à")).toBe("Je m'appelle Claire et j'habite à Lyon.");
    expect(translated('a deux petits-fils : Hugo et')).toBe('Il a deux petits-fils : Hugo et Yann.');
  });

  test('leaves a word, an expression and a whole sentence as selected', () => {
    expect(translated('Claire')).toBe('Claire');
    expect(translated('deux petits-fils')).toBe('deux petits-fils');
    expect(translated("Je m'appelle Claire et j'habite à Lyon. ")).toBe("Je m'appelle Claire et j'habite à Lyon.");
  });
});

describe('translation languages', () => {
  test('reads the passage, not only the book, and falls back to the book', () => {
    expect(passageLanguage('كانت المكتبة مغلقة منذ سنوات API.', 'fr')).toBe('ar');
    expect(passageLanguage('The library was closed for years.', 'fr')).toBe('en');
    expect(passageLanguage('Il est dans la maison avec elle.', null)).toBe('fr');
    expect(passageLanguage('Hugo', 'fr')).toBe('fr');
    expect(passageLanguage('Hugo', null)).toBe('en');
  });

  test('always offers both other languages, the studied one first', () => {
    expect(translationTargets('fr', { source: 'fr', targets: ['ar'] })).toEqual(['ar', 'en']);
    expect(translationTargets('en', { source: 'fr', targets: ['ar'] })).toEqual(['ar', 'fr']);
  });
});
