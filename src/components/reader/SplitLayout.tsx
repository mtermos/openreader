'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { SplitPane } from '@/components/reader/SplitPane';
import { cn } from '@/components/ui';
import { useSplitReading } from '@/contexts/SplitReadingContext';
import { useTTS } from '@/contexts/TTSContext';
import { readerLanguageIsArabic } from '@/lib/shared/reader-languages';

/**
 * The book, and its translation beside it while the split reading view is
 * open. The book keeps its place in the tree, so opening and closing the split
 * lays it out again but never mounts it again. Arabic is always the right-hand
 * side; a narrow screen puts the translation below.
 */
export function SplitLayout({ documentId, children }: { documentId: string; children: ReactNode }) {
  const { open, bridge } = useSplitReading();
  const { resolvedLanguage } = useTTS();
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    // The EPUB renderer lays a section out again only when the window changes size.
    window.dispatchEvent(new Event('resize'));
    bridge.restorePlace();
  }, [bridge, open]);

  return (
    <div
      dir={open ? 'ltr' : undefined}
      className={cn('h-full w-full', open && 'flex flex-col md:flex-row', open && readerLanguageIsArabic(resolvedLanguage) && 'md:flex-row-reverse')}
    >
      <div className={open ? 'min-h-0 min-w-0 flex-1 basis-0' : 'h-full w-full'}>{children}</div>
      {open ? (
        <div className={cn('min-h-0 min-w-0 flex-1 basis-0 border-t border-line-soft md:border-t-0', readerLanguageIsArabic(resolvedLanguage) ? 'md:border-r' : 'md:border-l')}>
          <SplitPane documentId={documentId} />
        </div>
      ) : null}
    </div>
  );
}
