import { describe, expect, test } from 'vitest';
import { supertonicSpeakerForVoice } from '@openreader/tts/provider-catalog';
import { supertonicLatentPlan } from '../../src/inference/supertonic/engine';
import {
  chunkSupertonicText,
  encodeSupertonicText,
  preprocessSupertonicText,
} from '../../src/inference/supertonic/text';

describe('Supertonic text', () => {
  test('wraps French in language tags and decomposes accents', () => {
    expect(preprocessSupertonicText('Café', 'fr')).toBe('<fr>Cafe\u0301.</fr>');
    expect(preprocessSupertonicText('Bonjour.', 'fr')).toBe('<fr>Bonjour.</fr>');
  });

  test('keeps Arabic letters and vowel marks inside the language tags', () => {
    expect(preprocessSupertonicText('مرحبا', 'ar')).toBe('<ar>مرحبا.</ar>');
    const marked = preprocessSupertonicText('كِتاب', 'ar');
    expect(marked.startsWith('<ar>')).toBe(true);
    expect(marked).toContain('\u0650');
  });

  test('maps code points through the indexer and replaces the ones it rejects', () => {
    const indexer = Array.from({ length: 128 }, (_, code) => (code === 63 ? -1 : code));
    const prepared = Array.from(preprocessSupertonicText('Hi?', 'fr'));
    const encoded = encodeSupertonicText('Hi?', 'fr', indexer);
    expect(encoded.ids.length).toBe(prepared.length);
    expect(Number(encoded.ids[0])).toBe('<'.charCodeAt(0));
    expect(Number(encoded.ids[prepared.indexOf('?')])).toBe(' '.charCodeAt(0));
    expect(encoded.mask.every((value) => value === 1)).toBe(true);
  });

  test('splits a long passage under the chunk limit', () => {
    const text = `${'Bonjour le monde. '.repeat(40)}`;
    const chunks = chunkSupertonicText(text, 80);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 80)).toBe(true);
  });

  test('speaks with the named Supertonic voice, or one of the same gender as the Kokoro voice', () => {
    expect(supertonicSpeakerForVoice('supertonic_f3')).toBe('F3');
    expect(supertonicSpeakerForVoice('supertonic_m5')).toBe('M5');
    expect(supertonicSpeakerForVoice('af_heart')).toBe('F1');
    expect(supertonicSpeakerForVoice('am_adam(0.7)+bf_emma(0.3)')).toBe('M1');
    expect(supertonicLatentPlan(1, 44_100, 512, 6)).toEqual({ wavLength: 44_100, latentLength: 15 });
  });
});
