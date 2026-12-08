'use client';

import { useEffect, type RefObject } from 'react';
import { attachKnowledgeMarks } from '@/lib/client/knowledge-marks';
import type { WordBankEntry } from '@/lib/shared/word-bank';

/** Mark saved words on a rendered book. A bank change repaints the marks. */
export function useKnowledgeMarks(
  rootRef: RefObject<HTMLElement | null>,
  language: string,
  entries: readonly WordBankEntry[],
) {
  const key = `${language}:${entries.map((entry) => `${entry.id}:${entry.knowledge}:${entry.sourceLanguage}:${entry.word}`).join('|')}`;
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return attachKnowledgeMarks(root, entries, language);
  }, [entries, key, language, rootRef]);
}
