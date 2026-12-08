'use client';

import { useRef, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { Button } from '@/components/ui';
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
      {open ? (
        <form
          className="w-72 rounded-lg border border-line bg-background p-2 shadow-md"
          onPointerDown={(event) => {
            event.preventDefault();
            if (event.target instanceof HTMLTextAreaElement) event.target.focus();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <p className="text-xs text-soft">{text}</p>
          {targets.map((target) => (
            <label key={target} className="mt-2 block text-xs text-soft">
              {READER_LANGUAGES.find((language) => language.value === target)?.label}
              <textarea
                className="mt-1 w-full rounded-md border border-line-soft bg-surface px-2 py-1 text-sm text-foreground"
                rows={2}
                value={drafts[target] ?? ''}
                onChange={(event) => setDrafts((current) => ({ ...current, [target]: event.target.value }))}
              />
            </label>
          ))}
          <div className="mt-2 flex items-center gap-2">
            <button type="submit" className="rounded-md bg-accent px-2 py-1 text-xs text-background">Save translation</button>
            {message ? <p role="status" className="text-xs text-soft">{message}</p> : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
