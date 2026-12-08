import { describe, expect, test } from 'vitest';
import { falseFriend, wordSpanAt } from '@/lib/shared/false-friends';
import { readerLanguageIsFrench } from '@/lib/shared/reader-languages';

describe('French false friends', () => {
  test('warns that actuellement means currently', () => {
    expect(falseFriend('actuellement')).toMatchObject({ sense: 'Currently', not: 'actually' });
    expect(falseFriend('Actuellement')?.word).toBe('actuellement');
    expect(falseFriend('eventuellement')?.not).toBe('eventually');
    expect(falseFriend('déception')?.not).toBe('deception');
  });

  test('does not flag a longer word or an ordinary English word', () => {
    expect(falseFriend('carp')).toBeNull();
    expect(falseFriend('actually')).toBeNull();
    expect(falseFriend('library')).toBeNull();
  });

  test('takes the word under the pointer, not the punctuation around it', () => {
    expect(wordSpanAt('le pain.', 4)).toMatchObject({ text: 'pain' });
    expect(wordSpanAt('le pain.', 2)).toBeNull();
  });

  test('the warning is for a French book', () => {
    expect(readerLanguageIsFrench('fr')).toBe(true);
    expect(readerLanguageIsFrench('fr-FR')).toBe(true);
    expect(readerLanguageIsFrench('en')).toBe(false);
    expect(readerLanguageIsFrench('ar')).toBe(false);
  });
});
