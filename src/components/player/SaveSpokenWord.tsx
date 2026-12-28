'use client';

import { useEffect, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { fetchTranslation, translatorDownloadNote } from '@/lib/client/api/translate';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import {
  normalizeWordBank,
  savedWordMatch,
  phraseAroundSpeech,
  wordFromSpeech,
  type WordBankLanguage,
} from '@/lib/shared/word-bank';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { Button, Input, SegmentedControl } from '@/components/ui';
import { StudyNote, StudyRow, StudyTray } from '@/components/player/StudyMenu';

function bankLanguage(value: string | null): WordBankLanguage | null {
  return value === 'en' || value === 'fr' || value === 'ar' ? value : null;
}

/**
 * Saves the current word with its sentence and the sentence's place, so a
 * later review can open that spot and play the cached audio.
 */
export function SaveSpokenWord({ documentId }: { documentId?: string }) {
  const { activeReaderType, currentSentenceOrdinal, playbackSegments, resolvedLanguage } = useTTS();
  const { currentSentenceAlignment, currentWordIndex } = useTTSHighlight();
  const { studyLanguages, wordBank, updateConfigKey } = useConfig();
  const { text } = useInterfaceLanguage();
  const [draft, setDraft] = useState<{ word: string; sentence: string; segmentKey: string } | null>(null);
  const [translation, setTranslation] = useState('');
  // Once the reader types a translation, a suggestion never replaces it.
  const [translationEdited, setTranslationEdited] = useState(false);
  const [suggesting, setSuggesting] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<WordBankLanguage>('en');
  const [message, setMessage] = useState('');

  const source = bankLanguage(offerReaderLanguage(resolvedLanguage));
  const targetOptions = READER_LANGUAGES.filter((language) => (
    language.value !== source && (source !== studyLanguages.source || studyLanguages.targets.includes(language.value))
  ));
  const shownTarget = targetOptions.some((language) => language.value === targetLanguage)
    ? targetLanguage : targetOptions[0]?.value ?? targetLanguage;
  const draftWord = draft?.word.trim() ?? '';

  // The translation fills in as the panel opens, and again for another target
  // language or an edited word, until the reader writes their own.
  useEffect(() => {
    if (!draftWord || !source || source === shownTarget || translationEdited) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSuggesting('Translating…');
      void fetchTranslation({ text: draftWord, source, target: shownTarget }, controller.signal).then((answer) => {
        if (controller.signal.aborted) return;
        setSuggesting(answer.kind === 'downloading' ? translatorDownloadNote(answer) : '');
        if (answer.kind === 'translated') setTranslation(answer.translation.slice(0, 120));
      }).catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draftWord, shownTarget, source, translationEdited]);

  if (!documentId) return null;
  const segment = playbackSegments.find((entry) => entry.ordinal === currentSentenceOrdinal);
  const spoken = currentWordIndex == null ? segment?.text ?? '' : currentSentenceAlignment?.words[currentWordIndex]?.text ?? '';
  const segmentKey = segment?.key && !/^plan:\d+$/.test(segment.key) ? segment.key : '';
  const canOpen = Boolean(source && segmentKey && wordFromSpeech(spoken));

  const open = (phrase: boolean) => {
    if (!source || !segmentKey || !segment) return;
    const spokenWord = wordFromSpeech(currentWordIndex == null ? segment.text : currentSentenceAlignment?.words[currentWordIndex]?.text ?? '');
    const word = phrase ? phraseAroundSpeech(segment.text, spokenWord) : spokenWord;
    if (!word) return;
    setDraft({ word, sentence: segment.text.slice(0, 400), segmentKey });
    setTargetLanguage(source === studyLanguages.source ? studyLanguages.targets[0] ?? 'en' : source === 'en' ? 'fr' : 'en');
    setTranslation('');
    setTranslationEdited(false);
    setMessage('');
  };

  const save = () => {
    if (!draft?.word.trim()) {
      setMessage('Enter a word or phrase.');
      return;
    }
    if (!source || source === shownTarget) {
      setMessage('The two languages have to differ.');
      return;
    }
    const existing = savedWordMatch(wordBank, source, shownTarget, draft.word);
    const id = existing?.id ?? crypto.randomUUID();
    const next = normalizeWordBank([{
      id,
      sourceLanguage: source,
      targetLanguage: shownTarget,
      word: draft.word,
      translation,
      sentence: draft.sentence,
      score: existing?.score ?? 0,
      reviewOn: existing?.reviewOn ?? null,
      knowledge: existing?.knowledge ?? 'new',
      place: { documentId, readerType: activeReaderType, segmentKey: draft.segmentKey },
    }, ...wordBank.filter((entry) => entry.id !== id)]);
    if (!next.some((entry) => entry.id === id)) {
      setMessage('Enter a translation.');
      return;
    }
    void updateConfigKey('wordBank', next).then(() => {
      setMessage('Saved.');
      setDraft(null);
    }).catch(() => setMessage('Could not save this word.'));
  };

  const close = () => {
    setDraft(null);
    setSuggesting('');
    setMessage('');
  };
  return (
    <>
      <StudyRow label={text('saveWord')} disabled={!canOpen} onClick={() => open(false)} />
      <StudyRow label={text('savePhrase')} disabled={!canOpen} onClick={() => open(true)} />
      {draft ? (
        <StudyTray label={text('saveWord')} closeLabel={`${text('close')}: ${text('saveWord')}`} onClose={close}>
          <form
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <p className="line-clamp-2 text-sm italic text-soft sm:col-span-3">{draft.sentence}</p>
            <label className="block text-xs text-soft">
              <span className="mb-1 block">{text('wordOrPhrase')}</span>
              <Input value={draft.word} maxLength={80} onChange={(event) => setDraft({ ...draft, word: event.target.value })} required />
            </label>
            <label className="block text-xs text-soft">
              <span className="mb-1 block">Translation</span>
              <Input
                value={translation}
                autoFocus
                maxLength={120}
                placeholder={suggesting || undefined}
                aria-busy={suggesting === 'Translating…' || undefined}
                onChange={(event) => {
                  setTranslationEdited(true);
                  setSuggesting('');
                  setTranslation(event.target.value);
                }}
                required
              />
            </label>
            <div className="text-xs text-soft">
              <span className="mb-1 block">Target language</span>
              <SegmentedControl
                ariaLabel="Target language"
                className="grid-flow-col"
                value={shownTarget}
                options={targetOptions.map((language) => ({ value: language.value, label: language.label }))}
                onChange={setTargetLanguage}
              />
            </div>
            <div className="flex items-center gap-3 sm:col-span-3">
              <Button type="submit" variant="primary">{text('save')}</Button>
              {message ? <p role="status" className="text-sm text-soft">{message}</p> : null}
            </div>
          </form>
        </StudyTray>
      ) : <StudyNote>{message}</StudyNote>}
    </>
  );
}
