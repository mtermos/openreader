'use client';

import { clearRangeHighlight, paintRangeHighlights } from '@/lib/client/highlight-range-painter';
import {
  arabicVowelWordBounds,
  hiddenArabicVowelSpans,
} from '@/lib/shared/arabic-vowel-marks';

export const ARABIC_VOWEL_HIGHLIGHT = 'openreader-arabic-vowels';

export type RevealedVowelWord = { node: Text; start: number; end: number };

type RevealState = {
  paragraphIds: ReadonlySet<string>;
  paragraphs: ReadonlySet<HTMLElement>;
  words: readonly RevealedVowelWord[];
};

function paragraphRevealed(node: Text, reveal: RevealState): boolean {
  let current = node.parentElement;
  while (current) {
    if (reveal.paragraphs.has(current)) return true;
    if (current.id && reveal.paragraphIds.has(current.id)) return true;
    current = current.parentElement;
  }
  return false;
}

/** Paint hidden vowel marks without changing text nodes, so speech and highlighting keep the vowels. */
export function paintHiddenArabicVowels(root: HTMLElement, reveal: RevealState): void {
  const doc = root.ownerDocument;
  const ranges: Range[] = [];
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
    const revealedWords = reveal.words
      .filter((word) => word.node === text)
      .map((word) => [word.start, word.end] as [number, number]);
    for (const [start, end] of hiddenArabicVowelSpans(text.data, revealedWords, paragraphRevealed(text, reveal))) {
      const range = doc.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      ranges.push(range);
    }
    current = walker.nextNode();
  }
  if (ranges.length === 0) clearRangeHighlight(doc, ARABIC_VOWEL_HIGHLIGHT);
  else paintRangeHighlights(doc, ARABIC_VOWEL_HIGHLIGHT, ranges, 'color: transparent', 1);
}

export function clearHiddenArabicVowels(root: HTMLElement): void {
  clearRangeHighlight(root.ownerDocument, ARABIC_VOWEL_HIGHLIGHT);
}

type CaretView = Window & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

export function vowelWordAtPoint(doc: Document, x: number, y: number, root: HTMLElement): RevealedVowelWord | null {
  const view = doc.defaultView as CaretView | null;
  const range = view?.caretRangeFromPoint?.(x, y)
    ?? caretRange(doc, view?.caretPositionFromPoint?.(x, y) ?? null);
  const node = range?.startContainer;
  if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null;
  const text = node as Text;
  const bounds = arabicVowelWordBounds(text.data, range.startOffset);
  return bounds ? { node: text, start: bounds[0], end: bounds[1] } : null;
}

function caretRange(doc: Document, position: { offsetNode: Node; offset: number } | null): Range | null {
  if (!position) return null;
  const range = doc.createRange();
  range.setStart(position.offsetNode, position.offset);
  range.collapse(true);
  return range;
}

export function vowelParagraphAt(node: Node | null, root: HTMLElement): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement ?? null;
  const paragraph = element?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, .openreader-html-block');
  return paragraph instanceof HTMLElement && root.contains(paragraph) ? paragraph : null;
}
