import { describe, expect, test } from 'vitest';
import { practiceSentence } from '@/lib/client/tts/practice-sentence';

const SEGMENT = 'La vieille maison se trouvait au bout du chemin. C’est là qu’elle avait passé son enfance. Quand elle est revenue, les pièces étaient plus petites.';

describe('practice sentence', () => {
  test('a segment of several sentences practises the one around the spoken word', () => {
    expect(practiceSentence(SEGMENT, 'fr', null)).toBe('La vieille maison se trouvait au bout du chemin.');
    expect(practiceSentence(SEGMENT, 'fr', SEGMENT.indexOf('enfance'))).toBe('C’est là qu’elle avait passé son enfance.');
    expect(practiceSentence(SEGMENT, 'fr', SEGMENT.indexOf('pièces'))).toBe('Quand elle est revenue, les pièces étaient plus petites.');
  });

  test('one sentence, an offset past the end, and Arabic all stay whole', () => {
    expect(practiceSentence('  Une seule   phrase.  ', 'fr', 4)).toBe('Une seule phrase.');
    expect(practiceSentence(SEGMENT, 'fr', 10_000)).toBe('Quand elle est revenue, les pièces étaient plus petites.');
    expect(practiceSentence('ذهب الولد إلى المدرسة. ثم عاد إلى البيت.', 'ar', 0)).toBe('ذهب الولد إلى المدرسة.');
    expect(practiceSentence('', 'en', 0)).toBe('');
  });

  test('an unknown language tag still splits', () => {
    expect(practiceSentence('One. Two.', 'not a tag', 5)).toBe('Two.');
  });
});
