import type { WordKnowledge } from '@/lib/shared/word-bank';

const WORD = /[\p{L}\p{M}]+/gu;

export type KnowledgeSpan = {
  start: number;
  end: number;
  mark: WordKnowledge;
};

/** Word spans whose saved knowledge should be marked. The source text is unchanged. */
export function knowledgeMarkSpans(text: string, markFor: (word: string) => WordKnowledge | null): KnowledgeSpan[] {
  const spans: KnowledgeSpan[] = [];
  for (const match of text.matchAll(WORD)) {
    const mark = markFor(match[0]);
    if (!mark || match.index === undefined) continue;
    spans.push({ start: match.index, end: match.index + match[0].length, mark });
  }
  return spans;
}
