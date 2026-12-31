'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SplitText } from '@/components/reader/SplitText';
import { SplitControls, splitRowClass, type SplitHear } from '@/components/reader/SplitControls';
import { Button } from '@/components/ui';
import { useConfig } from '@/contexts/ConfigContext';
import { useSplitReading } from '@/contexts/SplitReadingContext';
import { useTTS } from '@/contexts/TTSContext';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useLanguageEditions } from '@/hooks/useLanguageEditions';
import { requestJson } from '@/lib/client/api/http';
import { queryKeys } from '@/lib/client/query-keys';
import { SplitTranslations } from '@/lib/client/reader/split-translations';
import { isEditionLanguage, translationPercent, type EditionSlot, type TranslatedCopyText } from '@/lib/shared/language-editions';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';
import { sentenceTranslationFor } from '@/lib/shared/sentence-translation';
import { SplitModel } from '@/lib/shared/split-reading';
import { readingTargets } from '@/lib/shared/study-languages';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** How often a copy still being prepared for reading is asked for again, and how far apart. */
const COPY_RETRIES = 5;
const COPY_RETRY_MS = 4_000;

/** The open book in pairs, with the translations the reader saved and, when there is one, the copy's text. */
function useSplitModel(documentId: string, target: TranslationLanguage | null, paragraphs: readonly string[] | null): SplitModel {
  const { playbackSegments } = useTTS();
  const { sentenceTranslations } = useConfig();
  return useMemo(() => {
    const entries = sentenceTranslations.filter((entry) => entry.documentId === documentId.toLowerCase() && entry.target === target);
    return new SplitModel(playbackSegments, paragraphs, (sentence) => (entries.length > 0 && target
      ? sentenceTranslationFor(entries, documentId, target, sentence)?.translation ?? null : null));
  }, [documentId, paragraphs, playbackSegments, sentenceTranslations, target]);
}

/** The translator's answers for this book, for as long as the split shows this language. */
function useSplitTranslations(source: TranslationLanguage | null, target: TranslationLanguage | null): SplitTranslations | null {
  const translations = useMemo(() => (source && target ? new SplitTranslations({ source, target }) : null), [source, target]);
  useEffect(() => () => translations?.stop(), [translations]);
  return translations;
}

/**
 * The translation half of the split reading view: which language, where its
 * text comes from (a translated copy when the book has one, else the
 * translator, sentence by sentence), and the text itself.
 */
export function SplitPane({ documentId }: { documentId: string }) {
  const { text, direction } = useInterfaceLanguage();
  const { setOpen, target: chosen, setTarget } = useSplitReading();
  const { resolvedLanguage } = useTTS();
  const { studyLanguages } = useConfig();
  const { data: session } = useAuthSession();
  const editions = useLanguageEditions(documentId);

  const offered = offerReaderLanguage(resolvedLanguage);
  const source = isEditionLanguage(offered) ? offered : null;
  const targets = readingTargets(studyLanguages, resolvedLanguage);
  const target = chosen && targets.includes(chosen) ? chosen : targets[0] ?? null;
  const slot = editions.status?.slots.find((item) => item.language === target) ?? null;
  const copyId = slot?.document && slot.aligned && slot.document.id !== documentId ? slot.document.id : null;
  const copy = useQuery({
    queryKey: queryKeys.translatedCopyText(session?.user?.id ?? 'no-session', documentId, copyId ?? ''),
    enabled: copyId !== null,
    staleTime: Number.POSITIVE_INFINITY,
    retry: COPY_RETRIES,
    retryDelay: COPY_RETRY_MS,
    queryFn: ({ signal }) => requestJson<TranslatedCopyText>(
      `/api/documents/${encodeURIComponent(documentId)}/translations/text?language=${target}`,
      { signal, cache: 'no-store' },
      'Could not read the translated copy',
    ),
  });
  const paragraphs = copyId ? copy.data?.paragraphs ?? null : null;
  // A copy that is not ready yet does not hold the page up: sentences are translated meanwhile.
  const waiting = (!editions.status && !editions.error) || (copyId !== null && copy.isPending && copy.failureCount === 0);

  const model = useSplitModel(documentId, target, paragraphs);
  const translations = useSplitTranslations(source, target);

  const controls = (hear: SplitHear | null) => (
    <SplitControls
      targets={targets}
      target={target}
      onTarget={setTarget}
      hear={hear}
      keep={slot && target && !slot.document && source ? (
        <KeepWholeBook slot={slot} onKeep={() => editions.translate(target)} onStop={() => editions.stopTranslation(target)} />
      ) : null}
      onClose={() => setOpen(false)}
    />
  );
  const ready = source && target && translations;
  return (
    <section aria-label={text('sideBySide')} className="relative flex h-full flex-col">
      {ready && !waiting ? (
        <SplitText key={`${target}:${model.copy ? copyId : ''}`} target={target} model={model} translations={translations} controls={controls} />
      ) : (
        <>
          {controls(null)}
          <p role="status" className="px-6 py-4 text-sm text-soft" dir={direction}>
            {text(ready ? 'loading' : source ? 'splitNoTarget' : 'splitLanguageUnknown')}
          </p>
        </>
      )}
    </section>
  );
}

/** Starts the translated copy the language switch also makes, and shows how far it is. */
function KeepWholeBook({ slot, onKeep, onStop }: {
  slot: EditionSlot & { language: TranslationLanguage };
  onKeep: () => Promise<void>;
  onStop: () => Promise<void>;
}) {
  const { text } = useInterfaceLanguage();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { translation } = slot;
  const active = translation?.status === 'queued' || translation?.status === 'running';
  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    void action()
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : String(error)))
      .finally(() => setBusy(false));
  };
  const problem = message || (translation?.status === 'failed' ? translation.error : null);
  return (
    <div className="p-1">
      {active ? (
        <div className="flex items-center gap-2 px-2 py-1">
          <p role="status" className="min-w-0 flex-1 text-xs tabular-nums text-soft">
            {translation.phase === 'downloading_model' ? text('translatorDownloading') : `${text('translating')} ${translationPercent(translation)}%`}
          </p>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => run(onStop)}>{text('stopTranslating')}</Button>
        </div>
      ) : (
        <button type="button" disabled={busy} className={splitRowClass} onClick={() => run(onKeep)}>
          <span className="min-w-0 flex-1">
            <span className="block">{text('keepTranslation')}</span>
            <span className="block text-[11px] leading-4 text-soft">{text('keepTranslationHint')}</span>
          </span>
        </button>
      )}
      {problem ? <p role="alert" className="px-2 pb-1 text-xs text-danger">{problem}</p> : null}
    </div>
  );
}
