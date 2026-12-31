import { segmentWords } from '@openreader/tts/language';
import { locateAlignmentWordSpans } from '@/lib/client/highlight-token-alignment';
import { displayOffset } from '@/lib/client/reader/bookmarks';
import { withPunctuation } from '@/lib/client/reader/segment-hit';

/**
 * A sentence of a segment, found in the text a renderer shows for that
 * segment. Rendered text can differ in spacing, in its outer punctuation, or
 * in a rewritten word, so words are matched when characters do not.
 */
export function locateSentence(
  segmentText: string,
  sentence: { start: number; end: number },
  rendered: string,
  language?: string | null,
): { start: number; end: number } | null {
  const start = displayOffset(segmentText, rendered, sentence.start, false);
  const end = displayOffset(segmentText, rendered, sentence.end, true);
  if (start !== null && end !== null && end > start) return { start, end: Math.min(end, rendered.length) };
  const words = segmentWords(segmentText, language ?? undefined);
  const found = locateAlignmentWordSpans(words.map(({ text }) => ({ text, startSec: 0, endSec: 0 })), rendered, language)
    .filter((span, index) => span !== null && words[index].start >= sentence.start && words[index].end <= sentence.end);
  return found.length > 0 ? withPunctuation(rendered, found[0]!.start, found[found.length - 1]!.end) : null;
}
