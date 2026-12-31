/**
 * The sentences of a passage, as the translator reads them. The built-in
 * translator and the split reading view share this, so a sentence shown beside
 * its translation is the sentence that was translated.
 */

// After the end mark and any closing quote (French sets « » off with spaces),
// before anything but another closing mark. A title or an initial ("M. Dupont",
// "J. K. Rowling") does not end one, and neither does an exclamation or a
// closing quote that a lowercase word carries on from (« Entrez ! » dit-il).
const SENTENCE_END = /(?<!(?<![\p{L}\p{N}])(?:MM?|Mmes?|Mlles?|Mr|Mrs|Ms|Dr|Prof|Pr|St|Ste|vs|cf|\p{Lu})\.)(?<=[.!?…؟。](?:\s?["'”’»)\]]+)?)\s+(?=[^\s"'”’»)\]])(?!(?<=["'”’»)\]!?…]\s+)\p{Ll})/gu;

export type SentenceSpan = { text: string; start: number; end: number };

/** Each sentence and where it stands in `text`, without the spaces around it. */
export function sentenceSpans(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const push = (from: number, to: number) => {
    const raw = text.slice(from, to);
    const sentence = raw.trim();
    if (!sentence) return;
    const start = from + raw.indexOf(sentence);
    spans.push({ text: sentence, start, end: start + sentence.length });
  };
  let from = 0;
  for (const gap of text.matchAll(SENTENCE_END)) {
    push(from, gap.index);
    from = gap.index + gap[0].length;
  }
  push(from, text.length);
  return spans;
}
