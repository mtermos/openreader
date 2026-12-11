'use client';

import { useEffect, type RefObject } from 'react';
import { useLatestRef } from '@/hooks/useLatestRef';
import { attachGlossaryHover } from '@/lib/client/glossary-hover';
import type { WordBankEntry } from '@/lib/shared/word-bank';

/** Show saved translations for the book language while the pointer is on the page. */
export function useGlossaryHover(
  rootRef: RefObject<HTMLElement | null>,
  language: string,
  entries: readonly WordBankEntry[],
) {
  const stateRef = useLatestRef({ language, entries });
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return attachGlossaryHover(root, () => stateRef.current);
  }, [rootRef, stateRef]);
}
