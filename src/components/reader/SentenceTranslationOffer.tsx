'use client';

import { useRef, useState } from 'react';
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

/**
 * Beside Highlight, a selected sentence can be saved with a translation into
 * each target language. Known words are filled in; the rest is written here.
 */
export function SentenceTranslationOffer({ documentId, selection }: { documentId: string; selection: ReaderSelection }) {
  const { playbackSegments, resolvedLanguage } = useTTS();
  const { sentenceTranslations, studyLanguages, translationModel, updateConfigKey, wordBank } = useConfig();
  const requestRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const source = bankLanguage(offerReaderLanguage(resolvedLanguage));
  const targets: WordBankLanguage[] = source === null ? [] : source === studyLanguages.source
    ? studyLanguages.targets
    : READER_LANGUAGES.map((language) => language.value).filter((language) => language !== source);
  if (!source || targets.length === 0 || !/^[a-f0-9]{64}$/i.test(documentId)) return null;
  const text = highlightText(playbackSegments, selection).slice(0, 400);
  if (!text) return null;

  const show = () => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    const next: Record<string, string> = {};
    const missing: string[] = [];
    for (const target of targets) {
      const saved = sentenceTranslationFor(sentenceTranslations, documentId, target, text)?.translation;
      next[target] = saved || glossSentence(text, wordBank, source, target);
      if (!saved) missing.push(target);
    }
    setDrafts(next);
    setMessage('');
    setOpen(true);
    if (!translationModel.model.trim() || missing.length === 0) return;
    for (const target of missing) {
      void fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, source, target }),
      }).then(async (response) => {
        if (!response.ok || requestRef.current !== request) return;
        const body = await response.json().catch(() => null) as { translation?: unknown } | null;
        if (requestRef.current !== request || typeof body?.translation !== 'string' || !body.translation.trim()) return;
        setDrafts((current) => ({ ...current, [target]: body.translation as string }));
      }).catch(() => undefined);
    }
  };

  const save = () => {
    const segmentKey = (playbackSegments.find((segment) => segment.ordinal === selection.start)?.key || 'selection').slice(0, 512);
    const additions = targets.flatMap((target) => {
      const translation = (drafts[target] ?? '').trim();
      if (!translation) return [];
      const existing = sentenceTranslationFor(sentenceTranslations, documentId, target, text);
      return [{
        id: existing?.id ?? crypto.randomUUID(),
        documentId,
        segmentKey,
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
    void updateConfigKey('sentenceTranslations', normalizeSentenceTranslations([...additions, ...kept])).then(() => {
      setMessage('Saved with this sentence.');
      setOpen(false);
    }).catch(() => setMessage('Could not save this translation.'));
  };

  // The form is its own layer: above the selection buttons when there is room,
  // otherwise below the selection, and never off the edge of the window.
  const { rect } = selection;
  const formHeight = 96 + targets.length * 84;
  const fitsAbove = rect.top - 48 >= formHeight;
  const formPlace = {
    left: Math.min(Math.max((rect.left + rect.right) / 2 - 144, 8), Math.max(8, window.innerWidth - 296)),
    top: fitsAbove ? rect.top - 48 : Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - formHeight - 8)),
    transform: fitsAbove ? 'translateY(-100%)' : undefined,
  };
  return (
    <div className="flex flex-col items-stretch gap-1">
      <Button
        size="sm"
        variant="secondary"
        className="gap-1.5 shadow-md"
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => open ? setOpen(false) : show()}
      >
        Translate
      </Button>
      {open ? createPortal(
        <form
          className="fixed z-40 w-72 rounded-lg border border-line bg-surface-solid p-3 shadow-elev-2"
          style={formPlace}
          onPointerDown={(event) => {
            event.preventDefault();
            if (event.target instanceof HTMLTextAreaElement) event.target.focus();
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
            {message ? <p role="status" className="text-xs text-soft">{message}</p> : null}
          </div>
        </form>,
        document.body,
      ) : null}
    </div>
  );
}
