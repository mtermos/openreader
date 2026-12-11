'use client';

import { wordSpanAt } from '@/lib/shared/false-friends';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { glossaryGloss, type WordBankEntry } from '@/lib/shared/word-bank';
import { bookTextAtPoint, createReaderTip, readerTipLine, showReaderTip } from '@/lib/client/reader-tip';

export type GlossaryHoverState = {
  language: string;
  entries: readonly WordBankEntry[];
};

function languageLabel(language: string): string {
  return READER_LANGUAGES.find((entry) => entry.value === language)?.label ?? language;
}

/**
 * Hover or tap shows the translation saved in the account word bank.
 * The page text is unchanged, and the tip ignores the pointer so a click still seeks.
 */
export function attachGlossaryHover(root: HTMLElement, getState: () => GlossaryHoverState): () => void {
  const doc = root.ownerDocument;
  // One step above the false-friend and cognate notes, so a saved word wins.
  const tip = createReaderTip(doc, 18, 31);

  let shown = '';
  let pinned = false;
  const hide = () => {
    shown = '';
    tip.hidden = true;
    tip.replaceChildren();
  };
  const show = (event: PointerEvent) => {
    const at = bookTextAtPoint(root, event);
    const span = at ? wordSpanAt(at.text.data, at.offset) : null;
    const state = getState();
    const gloss = span ? glossaryGloss(state.entries, span.text, state.language) : null;
    if (!at || !span || !gloss) {
      if (!pinned) hide();
      return;
    }
    const key = `${gloss.word}:${span.start}:${at.text.data}`;
    if (key === shown && !tip.hidden) return;
    shown = key;
    const wordRange = doc.createRange();
    wordRange.setStart(at.text, span.start);
    wordRange.setEnd(at.text, span.end);
    const word = doc.createElement('strong');
    word.textContent = gloss.word;
    const lines = gloss.translations.map((entry) => readerTipLine(doc, gloss.translations.length > 1
      ? `${languageLabel(entry.language)}: ${entry.translation}`
      : entry.translation));
    tip.replaceChildren(word, ...lines, ...(gloss.sentence ? [readerTipLine(doc, gloss.sentence, true)] : []));
    showReaderTip(tip, wordRange.getBoundingClientRect(), 288, true);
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
