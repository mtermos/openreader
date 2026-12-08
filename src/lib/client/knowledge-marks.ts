'use client';

import { clearRangeHighlight, paintRangeHighlights } from '@/lib/client/highlight-range-painter';
import { knowledgeMarkSpans } from '@/lib/shared/knowledge-marks';
import { knowledgeForWord, type WordBankEntry, type WordKnowledge } from '@/lib/shared/word-bank';

const NAMES: Record<WordKnowledge, string> = {
  new: 'openreader-knowledge-new',
  learning: 'openreader-knowledge-learning',
  mastered: 'openreader-knowledge-mastered',
};

const STYLES: Record<WordKnowledge, string> = {
  new: 'text-decoration: underline; text-underline-offset: 0.15em; text-decoration-color: Highlight',
  learning: 'text-decoration: underline dotted; text-underline-offset: 0.15em; text-decoration-color: Highlight',
  mastered: 'text-decoration: underline; text-underline-offset: 0.15em; text-decoration-color: GrayText',
};

/**
 * Underline saved words by knowledge. The ranges do not wrap text nodes, so
 * narration highlighting still follows the audio.
 */
export function attachKnowledgeMarks(
  root: HTMLElement,
  entries: readonly WordBankEntry[],
  language: string,
): () => void {
  const doc = root.ownerDocument;
  let frame = 0;
  const paint = () => {
    const ranges: Record<WordKnowledge, Range[]> = { new: [], learning: [], mastered: [] };
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = (node as Text).parentElement;
        if (parent?.closest('[data-openreader-ui], script, style')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let current = walker.nextNode();
    while (current) {
      const text = current as Text;
      for (const span of knowledgeMarkSpans(text.data, (word) => knowledgeForWord(entries, word, language))) {
        const range = doc.createRange();
        range.setStart(text, span.start);
        range.setEnd(text, span.end);
        ranges[span.mark].push(range);
      }
      current = walker.nextNode();
    }
    for (const mark of ['new', 'learning', 'mastered'] as const) {
      paintRangeHighlights(doc, NAMES[mark], ranges[mark], STYLES[mark], 0);
    }
  };
  const schedule = () => {
    if (frame) return;
    frame = doc.defaultView?.requestAnimationFrame(() => {
      frame = 0;
      paint();
    }) ?? 0;
  };
  paint();
  const observer = new MutationObserver(schedule);
  observer.observe(root, { subtree: true, childList: true });
  return () => {
    if (frame) doc.defaultView?.cancelAnimationFrame(frame);
    observer.disconnect();
    for (const name of Object.values(NAMES)) clearRangeHighlight(doc, name);
  };
}
