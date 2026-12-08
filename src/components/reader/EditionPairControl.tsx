'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { listDocuments } from '@/lib/client/api/documents';
import {
  editionChapterPath,
  forgetEditionPair,
  pairedDocumentId,
  rememberEditionPair,
} from '@/lib/shared/edition-pair';
import type { BaseDocument } from '@/types/documents';

/**
 * Links this book to another edition and opens the same chapter there.
 * The other book's own outline decides where that chapter starts.
 */
export function EditionPairControl({ documentId, chapterIndex }: { documentId: string | null; chapterIndex: number }) {
  const { editionPairs, updateConfigKey } = useConfig();
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<BaseDocument[] | null>(null);
  const [partner, setPartner] = useState<BaseDocument | null>(null);
  const [message, setMessage] = useState('');
  const pairedId = documentId ? pairedDocumentId(editionPairs, documentId) : null;

  useEffect(() => {
    if (!pairedId) {
      setPartner(null);
      return undefined;
    }
    const controller = new AbortController();
    listDocuments({ ids: [pairedId], signal: controller.signal })
      .then((found) => setPartner(found[0] ?? null))
      .catch(() => { if (!controller.signal.aborted) setPartner(null); });
    return () => controller.abort();
  }, [pairedId]);

  if (!documentId) return null;
  const href = partner ? editionChapterPath(partner, chapterIndex) : null;

  const choose = async () => {
    setOpen(true);
    if (documents) return;
    try {
      const found = await listDocuments();
      setDocuments(found.filter((document) => document.id !== documentId && (document.type === 'pdf' || document.type === 'epub' || document.type === 'html')));
    } catch {
      setMessage('Could not load the library.');
    }
  };

  const save = (paired: string) => {
    void updateConfigKey('editionPairs', rememberEditionPair(editionPairs, documentId, paired, crypto.randomUUID())).then(() => {
      setMessage('');
      setOpen(false);
    }).catch(() => setMessage('Could not save this pair.'));
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 px-3 pb-2">
      {href ? (
        <Link href={href} className="text-xs text-accent sm:text-sm">This chapter in the other edition</Link>
      ) : (
        <button type="button" className="text-xs text-soft sm:text-sm" onClick={() => void choose()}>Pair edition</button>
      )}
      {pairedId ? (
        <button
          type="button"
          className="text-xs text-soft sm:text-sm"
          onClick={() => void updateConfigKey('editionPairs', forgetEditionPair(editionPairs, documentId)).catch(() => setMessage('Could not remove this pair.'))}
        >
          Unpair
        </button>
      ) : null}
      {open ? (
        <label className="basis-full text-right text-xs text-soft">
          Other edition
          <select
            className="ml-2 rounded-md border border-line-soft bg-surface px-2 py-1 text-sm text-foreground"
            defaultValue=""
            onChange={(event) => { if (event.target.value) save(event.target.value); }}
          >
            <option value="">Choose a book</option>
            {(documents ?? []).map((document) => (
              <option key={document.id} value={document.id}>{document.name}</option>
            ))}
          </select>
        </label>
      ) : null}
      {message ? <p role="status" className="basis-full text-right text-xs text-soft">{message}</p> : null}
    </div>
  );
}
