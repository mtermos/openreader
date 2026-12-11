/**
 * A playback segment can hold several short sentences. Dictation and rebuild
 * practise one of them: the sentence around the spoken word, or the first.
 */
export function practiceSentence(
  segmentText: string,
  language: string | null | undefined,
  charOffset: number | null | undefined,
): string {
  const text = segmentText.replace(/\s+/gu, ' ').trim();
  if (!text) return '';
  const sentences = splitSentences(text, language);
  if (sentences.length <= 1) return text;
  // Offsets come from the original text; collapsing whitespace only moves them earlier.
  const offset = Math.min(Math.max(0, charOffset ?? 0), text.length - 1);
  const found = sentences.find((sentence) => offset >= sentence.start && offset < sentence.end);
  return (found ?? sentences[0]).text;
}

type Sentence = { text: string; start: number; end: number };

function splitSentences(text: string, language: string | null | undefined): Sentence[] {
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(language || undefined, { granularity: 'sentence' });
  } catch {
    segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  }
  const sentences: Sentence[] = [];
  for (const part of segmenter.segment(text)) {
    const trimmed = part.segment.trim();
    if (!trimmed) continue;
    // A piece with no letter, such as a closing quote, belongs to the sentence before it.
    const previous = sentences[sentences.length - 1];
    if (previous && !/\p{L}/u.test(trimmed)) {
      previous.text = `${previous.text} ${trimmed}`;
      previous.end = part.index + part.segment.length;
      continue;
    }
    sentences.push({ text: trimmed, start: part.index, end: part.index + part.segment.length });
  }
  return sentences;
}
