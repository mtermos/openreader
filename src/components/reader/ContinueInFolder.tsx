'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTTS } from '@/contexts/TTSContext';
import { listSiblingDocuments } from '@/lib/client/api/documents';
import { nextDocumentAfter } from '@/lib/client/library/next-document';

/**
 * When narration runs past the last sentence, open the next document in the
 * same folder. The library root counts as that folder. Stopping or seeking
 * does not.
 */
export function ContinueInFolder({ documentId, folderId }: { documentId: string; folderId?: string | null }) {
  const { playbackCompleted } = useTTS();
  const router = useRouter();
  const seen = useRef<number | null>(null);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = playbackCompleted;
      return;
    }
    if (playbackCompleted === seen.current) return;
    seen.current = playbackCompleted;
    const controller = new AbortController();
    void listSiblingDocuments(folderId ?? null, controller.signal)
      .then((documents) => {
        const next = nextDocumentAfter(documents, documentId);
        if (next) router.push(`/${next.type}/${encodeURIComponent(next.id)}`);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [documentId, folderId, playbackCompleted, router]);

  return null;
}
