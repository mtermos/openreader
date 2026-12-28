'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deriveChapters, type OutlineEntry } from '@openreader/tts/chapters';
import { paragraphIndexAt } from '@openreader/tts/paragraphs';
import { PopoverButton } from '@headlessui/react';
import { Button, PopoverRoot, PopoverSurface, cn } from '@/components/ui';
import { useTTS } from '@/contexts/TTSContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useLanguageEditions } from '@/hooks/useLanguageEditions';
import {
  EDITION_LANGUAGE_NAMES,
  chapterIndexAt,
  editionPath,
  translationPercent,
  type EditionLanguage,
  type EditionSlot,
} from '@/lib/shared/language-editions';

const SHORT: Record<EditionLanguage, string> = { fr: 'FR', en: 'EN', ar: 'AR' };

/**
 * Where the reader is, in a form another edition understands: the paragraph
 * for a translated copy, the chapter otherwise. Narration that is playing
 * keeps playing there.
 */
export function useEditionPlace(outline: readonly OutlineEntry[], title: string) {
  const { currentSentenceOrdinal, isPlaying, playbackSegments } = useTTS();
  const ordinal = currentSentenceOrdinal ?? playbackSegments[0]?.ordinal ?? 0;
  const chapters = useMemo(() => deriveChapters(playbackSegments, [...outline], title), [outline, playbackSegments, title]);
  return {
    isPlaying,
    hrefFor: (document: { id: string; type: string }, aligned: boolean) => {
      const paragraph = aligned
        ? paragraphIndexAt(playbackSegments.map((segment) => ({ ordinal: segment.ordinal, locator: segment.ownerLocator })), ordinal)
        : -1;
      return paragraph >= 0
        ? editionPath(document, { paragraph }, isPlaying)
        : editionPath(document, { chapter: chapterIndexAt(chapters, ordinal) }, isPlaying);
    },
  };
}

/**
 * FR | EN | AR in the reader's top bar. A language with a document opens it
 * at the same place; a missing one offers a translated copy, then shows its
 * progress until it can be opened.
 */
export function LanguageSwitch({ documentId, outline, title }: {
  documentId: string;
  outline: readonly OutlineEntry[];
  title: string;
}) {
  const { status, translate, stopTranslation } = useLanguageEditions(documentId);
  const { hrefFor } = useEditionPlace(outline, title);
  const router = useRouter();
  const { text } = useInterfaceLanguage();
  if (!status || (!status.language && status.slots.every((slot) => !slot.document && !slot.translation))) return null;

  return (
    <div role="group" aria-label={text('bookLanguages')} className="flex items-center overflow-hidden rounded-md border border-line bg-surface text-xs">
      {status.slots.map((slot, index) => {
        const current = slot.document?.id === documentId;
        const original = slot.language === status.originalLanguage;
        const label = `${EDITION_LANGUAGE_NAMES[slot.language]}${original ? ` (${text('originalLanguage')})` : ''}`;
        const cell = cn(
          'flex h-7 min-w-9 items-center justify-center gap-1 px-2 font-medium',
          index > 0 && 'border-s border-line',
          current ? 'bg-surface-sunken text-accent' : 'text-foreground hover:bg-accent-wash hover:text-accent',
          original && 'underline decoration-dotted underline-offset-4',
        );
        if (slot.document) {
          const href = current ? null : hrefFor(slot.document, slot.aligned);
          return (
            <button
              key={slot.language}
              type="button"
              lang={slot.language}
              aria-label={label}
              aria-current={current ? 'page' : undefined}
              title={label}
              className={cell}
              disabled={!href}
              onClick={() => { if (href) router.push(href); }}
            >
              {SHORT[slot.language]}
            </button>
          );
        }
        return (
          <MissingLanguage
            key={slot.language}
            slot={slot}
            className={cell}
            label={label}
            canTranslate={Boolean(status.language)}
            onTranslate={() => translate(slot.language)}
            onStop={() => stopTranslation(slot.language)}
          />
        );
      })}
    </div>
  );
}

function MissingLanguage({ slot, className, label, canTranslate, onTranslate, onStop }: {
  slot: EditionSlot;
  className: string;
  label: string;
  canTranslate: boolean;
  onTranslate: () => Promise<void>;
  onStop: () => Promise<void>;
}) {
  const { text } = useInterfaceLanguage();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const translation = slot.translation;
  const active = translation?.status === 'queued' || translation?.status === 'running';
  const downloading = active && translation.phase === 'downloading_model';
  const percent = translation ? translationPercent(translation) : 0;
  const progress = downloading ? text('translatorDownloading') : `${text('translating')} ${percent}%`;
  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    void action()
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : String(error)))
      .finally(() => setBusy(false));
  };

  return (
    <PopoverRoot className="relative">
      <PopoverButton
        aria-label={active ? `${label}: ${progress}` : `${text('translateInto')} ${EDITION_LANGUAGE_NAMES[slot.language]}`}
        title={active ? progress : undefined}
        className={cn(className, 'text-soft')}
      >
        <span lang={slot.language}>{SHORT[slot.language]}</span>
        {active ? <span className="tabular-nums text-[10px] text-accent">{downloading ? '…' : `${percent}%`}</span> : null}
        {translation?.status === 'failed' ? <span aria-hidden="true" className="text-danger">!</span> : null}
      </PopoverButton>
      <PopoverSurface anchor={{ to: 'bottom end', gap: 6 }} className="w-64 space-y-2 text-sm">
        {active ? (
          <>
            <p role="status" className="font-medium text-foreground">{progress}</p>
            {translation.totalParagraphs > 0 ? (
              <p className="text-soft tabular-nums">{translation.completedParagraphs} / {translation.totalParagraphs}</p>
            ) : null}
            <Button size="sm" disabled={busy} onClick={() => run(onStop)}>{text('stopTranslating')}</Button>
          </>
        ) : (
          <>
            <p className="text-soft">{text('translateIntoNote')}</p>
            {translation?.status === 'failed' && translation.error ? <p className="text-danger">{translation.error}</p> : null}
            <Button size="sm" variant="primary" disabled={busy || !canTranslate} onClick={() => run(onTranslate)}>
              {translation?.status === 'failed' ? text('retryTranslation') : `${text('translateInto')} ${EDITION_LANGUAGE_NAMES[slot.language]}`}
            </Button>
          </>
        )}
        {message ? <p role="alert" className="text-danger">{message}</p> : null}
      </PopoverSurface>
    </PopoverRoot>
  );
}
