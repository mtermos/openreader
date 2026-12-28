'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { OutlineEntry } from '@openreader/tts/chapters';
import { StudyNote, StudyRow, StudyTray } from '@/components/player/StudyMenu';
import { useEditionPlace } from '@/components/reader/LanguageSwitch';
import { useConfig } from '@/contexts/ConfigContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useLanguageEditions } from '@/hooks/useLanguageEditions';
import { listDocuments } from '@/lib/client/api/documents';
import { createClientId } from '@/lib/client/id';
import {
  EDITION_LANGUAGE_NAMES,
  editionGroupOf,
  forgetEdition,
  isEditionLanguage,
  rememberEditionPair,
} from '@/lib/shared/language-editions';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';
import type { BaseDocument } from '@/types/documents';

/**
 * The Study menu's Editions rows: open this place in each other edition,
 * add a book you already have as another edition, or leave the group.
 * Translated copies are made from the language switch in the top bar.
 */
export function EditionPairControl({ documentId, outline, title }: {
  documentId: string | null;
  outline: readonly OutlineEntry[];
  title: string;
}) {
  const { languageEditions, updateConfigKey } = useConfig();
  const { status, refresh } = useLanguageEditions(documentId);
  const { hrefFor } = useEditionPlace(outline, title);
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<BaseDocument[] | null>(null);
  const [message, setMessage] = useState('');
  const router = useRouter();
  const { text } = useInterfaceLanguage();
  if (!documentId) return null;
  const group = editionGroupOf(languageEditions, documentId);
  const full = (group?.members.length ?? 0) >= 3;
  const editions = [
    ...(status?.slots ?? [])
      .filter((slot) => slot.document && slot.document.id !== documentId)
      .map((slot) => ({ document: slot.document!, aligned: slot.aligned, name: EDITION_LANGUAGE_NAMES[slot.language] })),
    ...(status?.others ?? []).map((document) => ({ document, aligned: false, name: document.name })),
  ];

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

  const save = (next: typeof languageEditions, failure: string) => {
    void updateConfigKey('languageEditions', next).then(() => {
      setMessage('');
      setOpen(false);
      refresh();
    }).catch(() => setMessage(failure));
  };

  const pair = (document: BaseDocument) => {
    const language = offerReaderLanguage(document.language);
    save(rememberEditionPair(languageEditions, {
      documentId,
      pairedId: document.id,
      pairedLanguage: isEditionLanguage(language) ? language : null,
      newGroupId: createClientId(),
    }), 'Could not save this edition.');
  };

  const options = documents ?? [];
  return (
    <>
      {editions.map(({ document, aligned, name }) => {
        const href = hrefFor(document, aligned);
        return href ? (
          <StudyRow
            key={document.id}
            label={`${aligned ? text('openSameParagraph') : text('openSameChapter')} ${name}`}
            hint={document.name}
            onClick={() => router.push(href)}
          />
        ) : null;
      })}
      {!full ? <StudyRow label={text('pairEdition')} onClick={() => void choose()} /> : null}
      {group ? (
        <StudyRow
          label={text('unpairEdition')}
          onClick={() => save(forgetEdition(languageEditions, documentId), 'Could not remove this edition.')}
        />
      ) : null}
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
                    onClick={() => pair(document)}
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
