'use client';

import { cognate } from '@/lib/shared/cognates';
import { wordSpanAt } from '@/lib/shared/false-friends';

type CaretView = Window & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

function caretRange(doc: Document, position: { offsetNode: Node; offset: number } | null): Range | null {
  if (!position || position.offsetNode.nodeType !== Node.TEXT_NODE) return null;
  const text = position.offsetNode as Text;
  const offset = Math.min(position.offset, text.data.length);
  const range = doc.createRange();
  range.setStart(text, offset);
  range.setEnd(text, offset);
  return range;
}

/**
 * Hover note for a word that means the same in English and French.
 * The page text is unchanged, and the note ignores the pointer so a click still seeks.
 */
export function attachCognates(root: HTMLElement, sameSense = 'Same sense'): () => void {
  const doc = root.ownerDocument;
  const tip = doc.createElement('div');
  tip.dataset.openreaderUi = '';
  tip.setAttribute('role', 'status');
  tip.style.cssText = [
    'position:fixed',
    'z-index:30',
    'max-width:16rem',
    'pointer-events:none',
    'padding:8px 10px',
    'border-radius:6px',
    'background:Canvas',
    'color:CanvasText',
    'border:1px solid GrayText',
    'box-shadow:0 8px 24px rgb(0 0 0 / 18%)',
    'font:14px/1.35 system-ui, sans-serif',
  ].join(';');
  tip.hidden = true;
  doc.documentElement.appendChild(tip);

  let shown = '';
  const hide = () => {
    shown = '';
    tip.hidden = true;
    tip.replaceChildren();
  };
  const onMove = (event: PointerEvent) => {
    const view = doc.defaultView as CaretView | null;
    const range = view?.caretRangeFromPoint?.(event.clientX, event.clientY)
      ?? caretRange(doc, view?.caretPositionFromPoint?.(event.clientX, event.clientY) ?? null);
    const node = range?.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) {
      hide();
      return;
    }
    const text = node as Text;
    if (text.parentElement?.closest('[data-openreader-ui], script, style')) {
      hide();
      return;
    }
    const span = wordSpanAt(text.data, range.startOffset);
    const match = span ? cognate(span.text) : null;
    if (!span || !match) {
      hide();
      return;
    }
    const key = `${match.word}:${span.start}:${text.data}`;
    if (key === shown) return;
    shown = key;
    const wordRange = doc.createRange();
    wordRange.setStart(text, span.start);
    wordRange.setEnd(text, span.end);
    const rect = wordRange.getBoundingClientRect();
    const word = doc.createElement('strong');
    word.textContent = match.word;
    const sense = doc.createElement('div');
    sense.textContent = `${sameSense}: ${match.sense}.`;
    tip.replaceChildren(word, sense);
    tip.hidden = false;
    const width = 256;
    const viewWidth = view?.innerWidth ?? rect.left + width;
    const viewHeight = view?.innerHeight ?? rect.bottom + 48;
    tip.style.left = `${Math.max(8, Math.min(rect.left, viewWidth - width - 8))}px`;
    if (rect.bottom + 8 > viewHeight - 64) {
      tip.style.top = 'auto';
      tip.style.bottom = `${Math.max(8, viewHeight - rect.top + 6)}px`;
    } else {
      tip.style.bottom = 'auto';
      tip.style.top = `${rect.bottom + 6}px`;
    }
  };
  const onLeave = () => hide();
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    tip.remove();
  };
}
