import { describe, expect, test } from 'vitest';
import { sentenceSpans } from '@openreader/tts/sentences';
import { markedPairs } from '@/lib/client/reader/split-marks';
import type { ResolvedHighlight } from '@/lib/client/reader/bookmarks';
import { alignSentences, needsTranslation, pairsAt, SplitModel } from '@/lib/shared/split-reading';

const block = (ordinal: number, location: string, text: string) => ({
  ordinal, text, ownerLocator: { readerType: 'html' as const, location },
});
const page = (ordinal: number, text: string) => ({
  ordinal, text, ownerLocator: { readerType: 'epub' as const, location: 'epubcfi(/6/2)' },
});

describe('sentences of a passage', () => {
  test('each sentence keeps its exact place in the text', () => {
    const text = '  M. Dupont arrive.  « Entrez ! » dit-il. Il est 8 h ?';
    const spans = sentenceSpans(text);
    expect(spans.map((span) => span.text)).toEqual(['M. Dupont arrive.', '« Entrez ! » dit-il.', 'Il est 8 h ?']);
    for (const span of spans) expect(text.slice(span.start, span.end)).toBe(span.text);
  });

  test('Arabic question marks end a sentence, and blank text has none', () => {
    expect(sentenceSpans('هل وصلت؟ نعم، وصلت.').map((span) => span.text)).toEqual(['هل وصلت؟', 'نعم، وصلت.']);
    expect(sentenceSpans(' \n ')).toEqual([]);
  });
});

describe('split model', () => {
  test('a sentence the plan cut in two is one pair, joined only inside its paragraph', () => {
    const model = new SplitModel([
      block(0, 'b1', 'It rained. The old man who lived'),
      block(1, 'b1', 'by the river stayed home.'),
      block(2, 'b2', 'Nobody came'),
      block(3, 'b3', 'that day.'),
    ], null);
    expect(model.paragraphs).toHaveLength(3);
    expect(model.pairs(0)).toEqual([
      { source: 'It rained.', translation: null, parts: [{ ordinal: 0, start: 0, end: 10 }] },
      {
        source: 'The old man who lived by the river stayed home.',
        translation: null,
        parts: [{ ordinal: 0, start: 11, end: 32 }, { ordinal: 1, start: 0, end: 25 }],
      },
    ]);
    expect(model.pairs(1).map((pair) => pair.source)).toEqual(['Nobody came']);
    expect(model.paragraphAt(1)).toBe(0);
    expect(model.paragraphAt(3)).toBe(2);
    expect(model.paragraphAt(99)).toBe(-1);
  });

  test('a saved translation wins for a sentence, a segment or the whole paragraph', () => {
    const segments = [block(0, 'b1', 'One came. Two left.'), block(1, 'b1', 'Three stayed.')];
    const translated = (saved: Record<string, string>) => new SplitModel(segments, null, (text) => saved[text] ?? null)
      .pairs(0).map((pair) => [pair.source, pair.translation]);
    expect(translated({ 'Two left.': 'Deux partirent.' }))
      .toEqual([['One came.', null], ['Two left.', 'Deux partirent.'], ['Three stayed.', null]]);
    expect(translated({ 'One came. Two left.': 'Un vint, deux partirent.' }))
      .toEqual([['One came. Two left.', 'Un vint, deux partirent.'], ['Three stayed.', null]]);
    expect(translated({ 'One came. Two left. Three stayed.': 'Tout.' }))
      .toEqual([['One came. Two left. Three stayed.', 'Tout.']]);
  });

  test('text without letters is shown as it is', () => {
    expect(needsTranslation('* * *')).toBe(false);
    expect(new SplitModel([block(0, 'b1', '* * *')], null).pairs(0)[0].translation).toBe('* * *');
  });

  test('a copy lines up by paragraph, and one with another paragraph count is not used', () => {
    const segments = [page(0, 'The door was open. Nobody was inside.'), page(1, 'He waited.')];
    const model = new SplitModel(segments, ['La porte était ouverte. Il n’y avait personne à l’intérieur.', 'Il attendit.']);
    expect(model.pairs(0).map((pair) => [pair.source, pair.translation])).toEqual([
      ['The door was open.', 'La porte était ouverte.'],
      ['Nobody was inside.', 'Il n’y avait personne à l’intérieur.'],
    ]);
    expect(model.pairs(1)[0].translation).toBe('Il attendit.');
    expect(new SplitModel(segments, ['Un seul paragraphe.']).copy).toBeNull();
  });

  test('a copy with no clear match lights the whole paragraph', () => {
    const [pair, ...rest] = new SplitModel([page(0, 'Yes. No. Yes. No. Yes. No. Yes. No.')], ['Il répondit longuement, sans jamais se décider.']).pairs(0);
    expect(rest).toEqual([]);
    expect(pair.parts).toEqual([{ ordinal: 0, start: 0, end: 35 }]);
  });
});

describe('sentence matching', () => {
  test('one sentence translated as two, and two as one, keep the rest in step', () => {
    const long = 'He walked along the river until the evening came, and then he turned back towards the town.';
    expect(alignSentences(
      ['It was late.', long, 'Who was there?'],
      ['Il était tard.', 'Il marcha le long de la rivière jusqu’au soir.', 'Puis il fit demi-tour vers la ville.', 'Qui était là ?'],
    )).toEqual([{ source: 1, target: 1 }, { source: 1, target: 2 }, { source: 1, target: 1 }]);
    expect(alignSentences(
      ['He stopped at the gate.', 'He listened for a while.', 'Who was there?'],
      ['Il s’arrêta au portail et écouta un moment.', 'Qui était là ?'],
    )).toEqual([{ source: 2, target: 1 }, { source: 1, target: 1 }]);
  });

  test('nothing to match gives no match', () => {
    expect(alignSentences([], ['Oui.'])).toBeNull();
    expect(alignSentences(['Yes.'], [])).toBeNull();
  });
});

describe('the pair at a place', () => {
  const pairs = new SplitModel([block(0, 'b1', 'One came. Two left. Three'), block(1, 'b1', 'stayed.')], null).pairs(0);

  test('a character belongs to its sentence, and the space after it too', () => {
    expect(pairsAt(pairs, 0, 0)).toEqual([0]);
    expect(pairsAt(pairs, 0, 9)).toEqual([0]);
    expect(pairsAt(pairs, 0, 10)).toEqual([1]);
    expect(pairsAt(pairs, 1, 3)).toEqual([2]);
  });

  test('without a character the whole segment answers', () => {
    expect(pairsAt(pairs, 0, null)).toEqual([0, 1, 2]);
    expect(pairsAt(pairs, 7, null)).toEqual([]);
  });

  const highlight = (range: Partial<ResolvedHighlight>) => ({ highlight: {}, start: 0, end: 0, ...range }) as ResolvedHighlight;

  test('a saved highlight marks every sentence it touches', () => {
    const textOf = (ordinal: number) => ['One came. Two left. Three', 'stayed.'][ordinal];
    expect(markedPairs(pairs, [highlight({ startOffset: 14, endOffset: 18 })], textOf)).toEqual([1]);
    expect(markedPairs(pairs, [highlight({ end: 1, startOffset: 5, endOffset: 2 })], textOf)).toEqual([0, 1, 2]);
    expect(markedPairs(pairs, [], textOf)).toEqual([]);
  });

  test('a highlight kept on the displayed text is moved to the spoken text', () => {
    // The page shows line breaks and wide gaps where the plan has single spaces.
    const shown = 'One   came.   Two left. Three';
    const entry = highlight({
      startOffset: shown.indexOf('Two'), endOffset: shown.indexOf('Two') + 3,
      sourceTexts: [{ key: 'k', ordinal: 0, text: shown }],
    });
    expect(markedPairs(pairs, [entry], () => 'One came. Two left. Three')).toEqual([1]);
  });
});
