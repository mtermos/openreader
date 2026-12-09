'use client';

import { useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import {
  normalizeWordBank,
  savedWordMatch,
  phraseAroundSpeech,
  wordFromSpeech,
  type WordBankLanguage,
} from '@/lib/shared/word-bank';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
const fieldClass = 'w-full rounded-md border border-line-soft bg-surface px-2 py-1.5 text-sm text-foreground';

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
  const [targetLanguage, setTargetLanguage] = useState<WordBankLanguage>('en');
  const [message, setMessage] = useState('');

  if (!documentId) return null;
  const source = bankLanguage(offerReaderLanguage(resolvedLanguage));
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
    setMessage('');
  };

  const save = () => {
    if (!draft?.word.trim()) {
      setMessage('Enter a word or phrase.');
      return;
    }
    if (!source || source === targetLanguage) {
      setMessage('The two languages have to differ.');
      return;
    }
    const existing = savedWordMatch(wordBank, source, targetLanguage, draft.word);
    const id = existing?.id ?? crypto.randomUUID();
    const next = normalizeWordBank([{
      id,
      sourceLanguage: source,
      targetLanguage,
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

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 px-3 pb-2">
      <button
        type="button"
        className="text-xs text-soft disabled:opacity-40 sm:text-sm"
        disabled={!canOpen && draft === null}
        aria-pressed={draft !== null}
        onClick={() => draft ? setDraft(null) : open(false)}
      >
        {text('saveWord')}
      </button>
      <button
        type="button"
        className="text-xs text-soft disabled:opacity-40 sm:text-sm"
        disabled={!canOpen || draft !== null}
        onClick={() => open(true)}
      >
        {text('savePhrase')}
      </button>
      {draft ? (
        <form
          className="grid basis-full gap-2 rounded-lg border border-line bg-background p-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-soft">{text('wordOrPhrase')}</span>
            <input className={fieldClass} value={draft.word} maxLength={80} onChange={(event) => setDraft({ ...draft, word: event.target.value })} required />
          </label>
          <p className="text-xs text-soft sm:col-span-2">{draft.sentence}</p>
          <label className="block text-sm">
            <span className="mb-1 block text-soft">Translation</span>
            <input className={fieldClass} value={translation} onChange={(event) => setTranslation(event.target.value)} required />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-soft">Target language</span>
            <select className={fieldClass} value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value as WordBankLanguage)}>
              {READER_LANGUAGES.filter((language) => language.value !== source && (source !== studyLanguages.source || studyLanguages.targets.includes(language.value))).map((language) => (
                <option key={language.value} value={language.value}>{language.label}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm text-background">Save</button>
            {message ? <p role="status" className="text-sm text-soft">{message}</p> : null}
          </div>
        </form>
      ) : message ? <p role="status" className="text-xs text-soft">{message}</p> : null}
    </div>
  );
}
