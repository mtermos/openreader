import { describe, expect, test } from 'vitest';
import {
  sentenceRebuildDirection,
  sentenceTiles,
  shuffledTiles,
  tilesMatchSentence,
} from '@/lib/client/tts/sentence-rebuild';

describe('rebuild a sentence', () => {
  test('keeps each word, including French and Arabic', () => {
    expect(sentenceTiles('The cat sat.').map((tile) => tile.text)).toEqual(['The', 'cat', 'sat']);
    expect(sentenceTiles('l’été arrive.').map((tile) => tile.text)).toEqual(['l’été', 'arrive']);
    expect(sentenceTiles('قال كَتَبَ.').map((tile) => tile.text)).toEqual(['قال', 'كَتَبَ']);
  });

  test('shuffles into a different visible order and still uses the same words', () => {
    const tiles = sentenceTiles('The cat sat');
    const shuffled = shuffledTiles(tiles, () => 0.999);
    expect(shuffled.map((tile) => tile.text)).not.toEqual(['The', 'cat', 'sat']);
    expect(shuffled.map((tile) => tile.text).sort()).toEqual(['The', 'cat', 'sat'].sort());
    expect(tilesMatchSentence(tiles, tiles)).toBe(true);
    expect(tilesMatchSentence(tiles, shuffled)).toBe(false);
  });

  test('an Arabic sentence reads right to left', () => {
    expect(sentenceRebuildDirection('قال كَتَبَ.')).toBe('rtl');
    expect(sentenceRebuildDirection('The cat sat.')).toBe('ltr');
  });
});
