'use client';

import { useEffect, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { createPortal } from 'react-dom';
import { Button, Textarea } from '@/components/ui';
import { highlightText } from '@/lib/client/reader/bookmarks';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import {
  glossSentence,
  normalizeSentenceTranslations,
  sentenceTranslationFor,
} from '@/lib/shared/sentence-translation';
import type { WordBankLanguage } from '@/lib/shared/word-bank';
import type { ReaderSelection } from '@/components/reader/ReaderHighlights';

function bankLanguage(value: string | null): WordBankLanguage | null {
  return value === 'en' || value === 'fr' || value === 'ar' ? value : null;
}

/** The languages a sentence of this book can be translated into, or null when it has none. */
function useTranslationLanguages(documentId: string): { source: WordBankLanguage; targets: WordBankLanguage[] } | null {
  const { resolvedLanguage } = useTTS();
  const { studyLanguages } = useConfig();
  const source = bankLanguage(offerReaderLanguage(resolvedLanguage));
  if (source === null || !/^[a-f0-9]{64}$/i.test(documentId)) return null;
  const targets: WordBankLanguage[] = source === studyLanguages.source
    ? studyLanguages.targets
    : READER_LANGUAGES.map((language) => language.value).filter((language) => language !== source);
  return targets.length > 0 ? { source, targets } : null;
}

/** Beside Highlight, opens or closes the translation form for the selection. */
export function TranslateSelectionButton({ documentId, onToggle }: { documentId: string; onToggle: () => void }) {
  if (!useTranslationLanguages(documentId)) return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      className="gap-1.5 shadow-md"
      // Keep the selection: a press here must not collapse it first.
      onPointerDown={(event) => event.preventDefault()}
      onClick={onToggle}
    >
      Translate
    </Button>
  );
}

/**
 * Saves a selected sentence with a translation into each target language.
 * Saved translations and known words are filled in, a translation model
 * suggests the rest, and all of it can be edited.
 *
 * The form keeps the passage it was opened for: typing in it clears the page's
 * selection, which must neither close it nor change what is saved.
 */
export function SentenceTranslationForm({ documentId, selection, onClose }: {
  documentId: string;
  selection: ReaderSelection;
  onClose: () => void;
}) {
  const languages = useTranslationLanguages(documentId);
  return languages ? <TranslationForm documentId={documentId} selection={selection} onClose={onClose} {...languages} /> : null;
}

function TranslationForm({ documentId, selection, onClose, source, targets }: {
  documentId: string;
  selection: ReaderSelection;
  onClose: () => void;
  source: WordBankLanguage;
  targets: WordBankLanguage[];
}) {
  const { playbackSegments } = useTTS();
  const { sentenceTranslations, translationModel, updateConfigKey, wordBank } = useConfig();
  const [passage] = useState(() => ({
    text: highlightText(playbackSegments, selection).slice(0, 400),
    segmentKey: (playbackSegments.find((segment) => segment.ordinal === selection.start)?.key || 'selection').slice(0, 512),
  }));
  const { text } = passage;
  const savedFor = (target: WordBankLanguage) => sentenceTranslationFor(sentenceTranslations, documentId, target, text);
  const [prefilled] = useState<Record<string, string>>(() => Object.fromEntries(
    targets.map((target) => [target, savedFor(target)?.translation || glossSentence(text, wordBank, source, target)]),
  ));
  const [drafts, setDrafts] = useState(prefilled);
  const [message, setMessage] = useState('');

  // Asked once, for the languages that had no saved translation when it opened.
  const [asked] = useState(() => (translationModel.model.trim() && text ? targets.filter((target) => !savedFor(target)) : []));
  useEffect(() => {
    const controller = new AbortController();
    for (const target of asked) {
      void fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, source, target }),
        signal: controller.signal,
      }).then(async (response) => {
        const body = await response.json().catch(() => null) as { translation?: unknown; error?: unknown } | null;
        if (controller.signal.aborted) return;
        if (!response.ok) {
          // Such as a limit, or a model this account may not use. Writing it by hand still works.
          setMessage(typeof body?.error === 'string' ? body.error : 'Translation is unavailable right now.');
          return;
        }
        const translation = body?.translation;
        if (typeof translation !== 'string' || !translation.trim()) return;
        // A suggestion never replaces what the reader has already written.
        setDrafts((current) => current[target] === prefilled[target] ? { ...current, [target]: translation } : current);
      }).catch(() => undefined);
    }
    return () => controller.abort();
  }, [asked, prefilled, source, text]);

  if (!text) return null;

  const save = () => {
    const additions = targets.flatMap((target) => {
      const translation = (drafts[target] ?? '').trim();
      if (!translation) return [];
      const existing = savedFor(target);
      return [{
        id: existing?.id ?? crypto.randomUUID(),
        documentId,
        segmentKey: passage.segmentKey,
        source,
        target,
        text,
        translation,
      }];
    });
    if (additions.length === 0) {
      setMessage('Write a translation.');
      return;
    }
    const kept = sentenceTranslations.filter((entry) => !additions.some((item) => item.id === entry.id));
    void updateConfigKey('sentenceTranslations', normalizeSentenceTranslations([...additions, ...kept]))
      .then(onClose)
      .catch(() => setMessage('Could not save this translation.'));
  };

  // Its own layer: above the selection buttons when there is room,
  // otherwise below the selection, and never off the edge of the window.
  const { rect } = selection;
  const formHeight = 96 + targets.length * 84;
  const fitsAbove = rect.top - 48 >= formHeight;
  const formPlace = {
    left: Math.min(Math.max((rect.left + rect.right) / 2 - 144, 8), Math.max(8, window.innerWidth - 296)),
    top: fitsAbove ? rect.top - 48 : Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - formHeight - 8)),
    transform: fitsAbove ? 'translateY(-100%)' : undefined,
  };
  return createPortal(
    <form
      className="fixed z-40 w-72 rounded-lg border border-line bg-surface-solid p-3 shadow-elev-2"
      style={formPlace}
      aria-label="Translate the selection"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className="line-clamp-3 text-xs italic text-soft">{text}</p>
      {targets.map((target) => (
        <label key={target} className="mt-2 block text-xs text-soft">
          {READER_LANGUAGES.find((language) => language.value === target)?.label}
          <Textarea
            className="mt-1 resize-none"
            rows={2}
            value={drafts[target] ?? ''}
            onChange={(event) => setDrafts((current) => ({ ...current, [target]: event.target.value }))}
          />
        </label>
      ))}
      <div className="mt-2 flex items-center gap-2">
        <Button type="submit" size="sm" variant="primary">Save translation</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
      {message ? <p role="status" className="mt-2 text-xs text-soft">{message}</p> : null}
    </form>,
    document.body,
  );
}
