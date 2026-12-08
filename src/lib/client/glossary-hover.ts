'use client';

import { wordSpanAt } from '@/lib/shared/false-friends';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { glossaryGloss, type WordBankEntry } from '@/lib/shared/word-bank';

type CaretView = Window & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

export type GlossaryHoverState = {
  language: string;
  entries: readonly WordBankEntry[];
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

function languageLabel(language: string): string {
  return READER_LANGUAGES.find((entry) => entry.value === language)?.label ?? language;
}

/**
 * Hover or tap shows the translation saved in the account word bank.
 * The page text is unchanged, and the tip ignores the pointer so a click still seeks.
 */
export function attachGlossaryHover(root: HTMLElement, getState: () => GlossaryHoverState): () => void {
  const doc = root.ownerDocument;
  const tip = doc.createElement('div');
  tip.dataset.openreaderUi = '';
  tip.setAttribute('role', 'status');
  tip.style.cssText = [
    'position:fixed',
    'z-index:31',
    'max-width:18rem',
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
  let pinned = false;
  const hide = () => {
    shown = '';
    tip.hidden = true;
    tip.replaceChildren();
  };
  const show = (event: PointerEvent) => {
    const view = doc.defaultView as CaretView | null;
    const range = view?.caretRangeFromPoint?.(event.clientX, event.clientY)
      ?? caretRange(doc, view?.caretPositionFromPoint?.(event.clientX, event.clientY) ?? null);
    const node = range?.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) {
      if (!pinned) hide();
      return;
    }
    const text = node as Text;
    if (text.parentElement?.closest('[data-openreader-ui], script, style')) {
      if (!pinned) hide();
      return;
    }
    const span = wordSpanAt(text.data, range.startOffset);
    const state = getState();
    const gloss = span ? glossaryGloss(state.entries, span.text, state.language) : null;
    if (!span || !gloss) {
      if (!pinned) hide();
      return;
    }
    const key = `${gloss.word}:${span.start}:${text.data}`;
    if (key === shown && !tip.hidden) return;
    shown = key;
    const wordRange = doc.createRange();
    wordRange.setStart(text, span.start);
    wordRange.setEnd(text, span.end);
    const rect = wordRange.getBoundingClientRect();
    const word = doc.createElement('strong');
    word.textContent = gloss.word;
    const lines = gloss.translations.map((entry) => {
      const line = doc.createElement('div');
      line.textContent = gloss.translations.length > 1
        ? `${languageLabel(entry.language)}: ${entry.translation}`
        : entry.translation;
      return line;
    });
    const sentence = doc.createElement('div');
    sentence.textContent = gloss.sentence;
    tip.replaceChildren(word, ...lines, ...(gloss.sentence ? [sentence] : []));
    tip.hidden = false;
    const width = 288;
    const viewWidth = view?.innerWidth ?? rect.left + width;
    const viewHeight = view?.innerHeight ?? rect.bottom + 48;
    tip.style.left = `${Math.max(8, Math.min(rect.left, viewWidth - width - 8))}px`;
    tip.style.top = 'auto';
    tip.style.bottom = `${Math.max(8, viewHeight - rect.top + 6)}px`;
  };
  const onLeave = () => {
    if (!pinned) hide();
  };
  const onDown = () => {
    pinned = false;
  };
  const onUp = (event: PointerEvent) => {
    pinned = true;
    show(event);
  };
  root.addEventListener('pointermove', show);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', onUp);
  return () => {
    root.removeEventListener('pointermove', show);
    root.removeEventListener('pointerleave', onLeave);
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointerup', onUp);
    tip.remove();
  };
}
