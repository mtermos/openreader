'use client';

import { useEffect, type RefObject } from 'react';
import { useLatestRef } from '@/hooks/useLatestRef';
import {
  clearHiddenArabicVowels,
  paintHiddenArabicVowels,
  vowelParagraphAt,
  vowelWordAtPoint,
  type RevealedVowelWord,
} from '@/lib/client/arabic-vowel-marks';

export type ArabicVowelReveal = {
  paragraphIds: ReadonlySet<string>;
  paragraphs: ReadonlySet<HTMLElement>;
};

/** Hide vowel marks on one rendered document. Narration still reads the original text. */
export function attachArabicVowelMarks(
  root: HTMLElement,
  getReveal: () => ArabicVowelReveal,
  onParagraph?: (paragraph: HTMLElement | null) => void,
): () => void {
  let hover: RevealedVowelWord | null = null;
  let frame = 0;
  const paint = () => {
    const reveal = getReveal();
    paintHiddenArabicVowels(root, {
      paragraphIds: reveal.paragraphIds,
      paragraphs: reveal.paragraphs,
      words: hover ? [hover] : [],
    });
  };
  const schedule = () => {
    if (frame) return;
    frame = root.ownerDocument.defaultView?.requestAnimationFrame(() => {
      frame = 0;
      paint();
    }) ?? 0;
  };
  const onMove = (event: PointerEvent) => {
    const word = vowelWordAtPoint(root.ownerDocument, event.clientX, event.clientY, root);
    const same = hover?.node === word?.node && hover?.start === word?.start && hover?.end === word?.end;
    if (!same) {
      hover = word;
      schedule();
    }
    onParagraph?.(vowelParagraphAt(event.target as Node | null, root));
  };
  const onLeave = () => {
    if (hover) {
      hover = null;
      schedule();
    }
    onParagraph?.(null);
  };
  paint();
  const observer = new MutationObserver(schedule);
  observer.observe(root, { subtree: true, childList: true, characterData: true });
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  return () => {
    if (frame) root.ownerDocument.defaultView?.cancelAnimationFrame(frame);
    observer.disconnect();
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    clearHiddenArabicVowels(root);
  };
}

/**
 * Hide Arabic vowel marks on a rendered surface. Hovering a word shows that
 * word. A paragraph in the reveal set shows every mark inside it. The text
 * nodes stay intact, so narration still speaks the vowels.
 */
export function useArabicVowelMarks(
  active: boolean,
  rootRef: RefObject<HTMLElement | null>,
  reveal: ArabicVowelReveal,
  onParagraph?: (paragraph: HTMLElement | null) => void,
) {
  const revealRef = useLatestRef(reveal);
  const onParagraphRef = useLatestRef(onParagraph);

  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root) return;
    return attachArabicVowelMarks(root, () => revealRef.current, (paragraph) => onParagraphRef.current?.(paragraph));
  }, [active, rootRef, reveal, revealRef, onParagraphRef]);
}
