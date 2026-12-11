'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { StudyNote, StudyRow, StudyTray } from '@/components/player/StudyMenu';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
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
  const [found, setFound] = useState<{ id: string; document: BaseDocument | null } | null>(null);
  const [message, setMessage] = useState('');
  const router = useRouter();
  const { text } = useInterfaceLanguage();
  const pairedId = documentId ? pairedDocumentId(editionPairs, documentId) : null;

  useEffect(() => {
    if (!pairedId) return undefined;
    const controller = new AbortController();
    listDocuments({ ids: [pairedId], signal: controller.signal })
      .then((documents) => setFound({ id: pairedId, document: documents[0] ?? null }))
      .catch(() => { if (!controller.signal.aborted) setFound({ id: pairedId, document: null }); });
    return () => controller.abort();
  }, [pairedId]);

  const partner = found && found.id === pairedId ? found.document : null;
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

  const options = documents ?? [];
  return (
    <>
      {href ? <StudyRow label={text('openOtherEdition')} hint={partner?.name} onClick={() => router.push(href)} /> : null}
      {pairedId ? (
        <StudyRow
          label={text('unpairEdition')}
          onClick={() => void updateConfigKey('editionPairs', forgetEditionPair(editionPairs, documentId)).catch(() => setMessage('Could not remove this pair.'))}
        />
      ) : <StudyRow label={text('pairEdition')} onClick={() => void choose()} />}
      {open ? (
        <StudyTray label={text('pairEdition')} closeLabel={`${text('close')}: ${text('pairEdition')}`} onClose={() => setOpen(false)}>
          <p className="mb-2 text-sm text-soft">Choose the same book in another language. Its own outline decides where each chapter starts.</p>
          {documents === null && !message ? <p className="text-sm text-soft">Loading the library…</p> : null}
          {documents !== null && options.length === 0 ? <p className="text-sm text-soft">No other book in the library yet.</p> : null}
          {options.length > 0 ? (
            <ul className="max-h-40 divide-y divide-line-soft overflow-y-auto rounded-lg border border-line-soft bg-surface-solid">
              {options.map((document) => (
                <li key={document.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm text-foreground hover:bg-accent-wash hover:text-accent"
                    onClick={() => save(document.id)}
                  >
                    <span className="min-w-0 truncate">{document.name}</span>
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-faint">{document.type === 'html' ? 'text' : document.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {message ? <p role="status" className="mt-2 text-sm text-soft">{message}</p> : null}
        </StudyTray>
      ) : <StudyNote>{message}</StudyNote>}
    </>
  );
}
