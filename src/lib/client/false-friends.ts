'use client';

import { falseFriend, wordSpanAt } from '@/lib/shared/false-friends';
import { bookTextAtPoint, createReaderTip, readerTipLine, showReaderTip } from '@/lib/client/reader-tip';

/**
 * Hover warning for a French word that looks like an English word.
 * The page text is unchanged, and the warning ignores the pointer so a click
 * still seeks.
 */
export function attachFalseFriends(root: HTMLElement): () => void {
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
    const friend = span ? falseFriend(span.text) : null;
    if (!at || !span || !friend) {
      hide();
      return;
    }
    const key = `${friend.word}:${span.start}:${at.text.data}`;
    if (key === shown) return;
    shown = key;
    const wordRange = doc.createRange();
    wordRange.setStart(at.text, span.start);
    wordRange.setEnd(at.text, span.end);
    const word = doc.createElement('strong');
    word.textContent = friend.word;
    tip.replaceChildren(word, readerTipLine(doc, `${friend.sense}. Not “${friend.not}”.`));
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
