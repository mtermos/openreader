'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { XIcon } from '@/components/icons/Icons';
import { Button, IconButton, SegmentedControl, Textarea } from '@/components/ui';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { fetchTranslation, TRANSLATION_TEXT_MAX_CHARS, translatorDownloadNote } from '@/lib/client/api/translate';
import { placeBeside } from '@/lib/client/place-beside';
import { EDITION_LANGUAGE_NAMES } from '@/lib/shared/language-editions';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import {
  glossSentence,
  normalizeSentenceTranslations,
  SENTENCE_TRANSLATION_MAX_CHARS,
  sentenceTranslationFor,
} from '@/lib/shared/sentence-translation';
import type { StudyLanguages } from '@/lib/shared/study-languages';
import { translationModelReady } from '@/lib/shared/translation-model';
import type { WordBankLanguage } from '@/lib/shared/word-bank';
import type { ReaderSelection } from '@/components/reader/ReaderHighlights';

/** How often an open panel asks again while the translator is still downloading. */
const DOWNLOAD_RETRY_MS = 3_000;

/** Every other offered language, the ones being studied from this language first. */
export function translationTargets(source: WordBankLanguage, study: StudyLanguages): WordBankLanguage[] {
  const others = READER_LANGUAGES.map((language) => language.value).filter((language) => language !== source);
  const studied = source === study.source ? study.targets : [];
  return [...others.filter((language) => studied.includes(language)), ...others.filter((language) => !studied.includes(language))];
}

export type PassageToTranslate = {
  text: string;
  segmentKey: string;
  source: WordBankLanguage;
  target: WordBankLanguage;
  selection: ReaderSelection;
};

const languageOptions = (languages: readonly WordBankLanguage[]) => languages.map((value) => ({
  value,
  label: <span lang={value}>{EDITION_LANGUAGE_NAMES[value]}</span>,
}));

const textDirection = (language: WordBankLanguage) => (language === 'ar' ? 'rtl' : 'ltr');

/**
 * Translates one passage between English, French and Arabic. A saved
 * translation or known words fill it in, the translation model suggests the
 * rest, and all of it can be edited, copied and saved.
 *
 * The panel keeps the passage it was opened for: writing in it clears the
 * page's selection, which must neither close it nor change what is saved.
 */
export function TranslationPanel({ documentId, passage, onClose }: {
  documentId: string;
  passage: PassageToTranslate;
  onClose: () => void;
}) {
  const { playbackSegments } = useTTS();
  const { sentenceTranslations, studyLanguages, translationModel, updateConfigKey, wordBank } = useConfig();
  const { direction, text: label } = useInterfaceLanguage();
  const text = passage.text.slice(0, TRANSLATION_TEXT_MAX_CHARS);
  const [source, setSource] = useState(passage.source);
  const [target, setTarget] = useState(passage.target);
  // What was written or suggested, and what went wrong, for each language pair.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const targets = translationTargets(source, studyLanguages);
  const pair = `${source}>${target}`;
  const saved = sentenceTranslationFor(sentenceTranslations, documentId, target, text);
  const draft = drafts[pair] ?? saved?.translation ?? glossSentence(text, wordBank, source, target);
  const translating = translationModelReady(translationModel) && !saved && drafts[pair] === undefined && failures[pair] === undefined;
  const unavailable = label('translationUnavailable');

  useEffect(() => {
    if (!translating) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const answer = await fetchTranslation({ text, source, target }, controller.signal);
      if (controller.signal.aborted) return;
      if (answer.kind === 'downloading') {
        setNote(translatorDownloadNote(answer));
        retry = setTimeout(() => void ask().catch(() => undefined), DOWNLOAD_RETRY_MS);
        return;
      }
      setNote('');
      // Such as a limit. Writing it by hand still works.
      if (answer.kind === 'failed') setFailures((current) => ({ ...current, [pair]: answer.reason ?? unavailable }));
      // A suggestion never replaces what the reader has already written.
      else setDrafts((current) => (pair in current ? current : { ...current, [pair]: answer.translation }));
    };
    void ask().catch(() => undefined);
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [pair, source, target, text, translating, unavailable]);

  const chooseSource = (next: WordBankLanguage) => {
    setSource(next);
    if (next === target) setTarget(translationTargets(next, studyLanguages)[0]);
    setNote('');
  };
  const write = (value: string) => {
    setDrafts((current) => ({ ...current, [pair]: value }));
    setCopied(false);
    setNote('');
  };
  const copy = () => {
    void navigator.clipboard.writeText(draft).then(() => setCopied(true), () => setCopied(false));
  };

  const savable = /^[a-f0-9]{64}$/i.test(documentId);
  const tooLong = text.length > SENTENCE_TRANSLATION_MAX_CHARS || draft.length > SENTENCE_TRANSLATION_MAX_CHARS;
  const save = () => {
    const translation = draft.trim();
    if (!translation) {
      setNote(label('writeTranslation'));
      return;
    }
    const entry = {
      id: saved?.id ?? crypto.randomUUID(),
      documentId,
      segmentKey: passage.segmentKey,
      source,
      target,
      text,
      translation,
    };
    const kept = sentenceTranslations.filter((item) => item.id !== entry.id);
    void updateConfigKey('sentenceTranslations', normalizeSentenceTranslations([entry, ...kept]))
      .then(() => {
        toast.success(label('translationSaved'));
        onClose();
      })
      .catch(() => setNote(label('translationNotSaved')));
  };

  const panelRef = useRef<HTMLFormElement>(null);
  const { rect } = passage.selection;
  // Beside the passage, never over it, and again whenever the text makes it taller.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const place = () => placeBeside(panel, rect, { x: (rect.left + rect.right) / 2, prefer: 'below', gap: 10 });
    place();
    panel.focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [rect]);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    // Wherever the focus is, and before anything else on the page takes the key.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
  // The book was planned again, so this passage's place in it is no longer known.
  const planned = passage.selection.plan === playbackSegments;

  const status = failures[pair] ?? (note || (translating ? label('translating') : ''));
  return createPortal(
    <form
      ref={panelRef}
      tabIndex={-1}
      dir={direction}
      aria-label={label('translate')}
      className="fixed z-40 flex max-h-[calc(100dvh-1rem)] w-[min(36rem,calc(100vw-1rem))] flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-surface-solid p-4 shadow-elev-2 outline-none! ring-0!"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-xs text-soft">{label('translateFrom')}</span>
        <SegmentedControl
          className="min-w-0 flex-1 grid-cols-3"
          ariaLabel={label('translateFrom')}
          value={source}
          options={languageOptions(READER_LANGUAGES.map((language) => language.value))}
          onChange={chooseSource}
        />
        <IconButton type="button" size="sm" aria-label={label('close')} onClick={onClose}>
          <XIcon className="h-4 w-4" />
        </IconButton>
      </div>
      <p dir={textDirection(source)} lang={source} className="max-h-[24vh] shrink-0 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-soft">
        {text}
      </p>
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-xs text-soft">{label('translateTo')}</span>
        <SegmentedControl
          className="min-w-0 flex-1 grid-cols-2"
          ariaLabel={label('translateTo')}
          value={target}
          options={languageOptions(targets)}
          onChange={(next) => {
            setTarget(next);
            setCopied(false);
            setNote('');
          }}
        />
      </div>
      <Textarea
        aria-label={`${label('yourTranslation')}: ${EDITION_LANGUAGE_NAMES[target]}`}
        dir={textDirection(target)}
        lang={target}
        controlSize="lg"
        rows={4}
        className="field-sizing-content max-h-[40vh] min-h-28 shrink-0 resize-y text-base leading-relaxed"
        value={draft}
        onChange={(event) => write(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        {savable && planned ? (
          <Button type="submit" size="sm" variant="primary" disabled={tooLong || !draft.trim()}>{label('saveTranslation')}</Button>
        ) : null}
        <Button size="sm" onClick={copy} disabled={!draft.trim()}>{label(copied ? 'copied' : 'copy')}</Button>
        {failures[pair] !== undefined ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setFailures((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== pair)))}
          >
            {label('retryTranslation')}
          </Button>
        ) : null}
        <p role="status" className="min-w-0 flex-1 text-xs text-soft">
          {status || (savable && tooLong ? label('translationTooLong') : '')}
        </p>
      </div>
    </form>,
    document.body,
  );
}
