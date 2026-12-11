'use client';

import { cognate } from '@/lib/shared/cognates';
import { wordSpanAt } from '@/lib/shared/false-friends';
import { bookTextAtPoint, createReaderTip, readerTipLine, showReaderTip } from '@/lib/client/reader-tip';

/**
 * Hover note for a word that means the same in English and French.
 * The page text is unchanged, and the note ignores the pointer so a click still seeks.
 */
export function attachCognates(root: HTMLElement, sameSense = 'Same sense'): () => void {
  const doc = root.ownerDocument;
  const tip = createReaderTip(doc, 16);

  let shown = '';
  const hide = () => {
    shown = '';
    tip.hidden = true;
    tip.replaceChildren();
  };
  const onMove = (event: PointerEvent) => {
    const at = bookTextAtPoint(root, event);
    const span = at ? wordSpanAt(at.text.data, at.offset) : null;
    const match = span ? cognate(span.text) : null;
    if (!at || !span || !match) {
      hide();
      return;
    }
    const key = `${match.word}:${span.start}:${at.text.data}`;
    if (key === shown) return;
    shown = key;
    const wordRange = doc.createRange();
    wordRange.setStart(at.text, span.start);
    wordRange.setEnd(at.text, span.end);
    const word = doc.createElement('strong');
    word.textContent = match.word;
    tip.replaceChildren(word, readerTipLine(doc, `${sameSense}: ${match.sense}.`));
    showReaderTip(tip, wordRange.getBoundingClientRect(), 256);
  };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', hide);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', hide);
    tip.remove();
  };
}
