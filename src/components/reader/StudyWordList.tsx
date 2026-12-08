'use client';

import { useMemo, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { studyPairs } from '@/lib/shared/study-text';
import { normalizeWordBank, type WordBankLanguage } from '@/lib/shared/word-bank';
function studyLanguagesFromDocument(documentLanguage: string | null | undefined): { source: WordBankLanguage; target: WordBankLanguage } {
  const source = offerReaderLanguage(documentLanguage);
  if (source === 'en') return { source: 'en', target: 'fr' };
  if (source === 'ar') return { source: 'ar', target: 'en' };
  if (source === 'fr') return { source: 'fr', target: 'en' };
  return { source: 'fr', target: 'en' };
}

/** Saves a word list or parallel text into the account bank. Prose stays a book. */
export function StudyWordList({ source, documentLanguage }: { source: string; documentLanguage: string | null | undefined }) {
  const pairs = useMemo(() => studyPairs(source), [source]);
  const { studyLanguages, wordBank, updateConfigKey } = useConfig();
  const defaults = offerReaderLanguage(documentLanguage) === studyLanguages.source
    ? { source: studyLanguages.source, target: studyLanguages.targets[0] ?? 'en' as WordBankLanguage }
    : studyLanguagesFromDocument(documentLanguage);
  const [sourceLanguage, setSourceLanguage] = useState<WordBankLanguage>(defaults.source);
  const [targetLanguage, setTargetLanguage] = useState<WordBankLanguage>(defaults.target);
  const [saved, setSaved] = useState(0);
  const [message, setMessage] = useState('');
  if (!pairs) return null;

  const save = () => {
    if (sourceLanguage === targetLanguage) {
      setMessage('The two languages have to differ.');
      return;
    }
    const additions = pairs.map((pair) => ({
      id: crypto.randomUUID(),
      sourceLanguage,
      targetLanguage,
      word: pair.word,
      translation: pair.translation,
      sentence: pair.sentence,
      score: 0,
      reviewOn: null,
      knowledge: 'new' as const,
    }));
    const next = normalizeWordBank([...additions, ...wordBank]);
    void updateConfigKey('wordBank', next).then(() => {
      setSaved(additions.length);
      setMessage('');
    }).catch(() => setMessage('Could not save these words.'));
  };

  return (
    <form
      className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-line-soft bg-surface px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className="text-sm text-foreground">
        {saved > 0 ? `Saved ${saved} words to your bank.` : `This file has ${pairs.length} words you can save.`}
      </p>
      <label className="text-xs text-soft">
        Source
        <select className="ml-1 rounded-md border border-line-soft bg-background px-1 py-0.5 text-sm text-foreground" value={sourceLanguage} onChange={(event) => setSourceLanguage(event.target.value as WordBankLanguage)}>
          {READER_LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-soft">
        Target
        <select className="ml-1 rounded-md border border-line-soft bg-background px-1 py-0.5 text-sm text-foreground" value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value as WordBankLanguage)}>
          {READER_LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
        </select>
      </label>
      <button type="submit" className="rounded-md bg-accent px-2 py-1 text-sm text-background">Save to word bank</button>
      {message ? <p role="status" className="text-xs text-soft">{message}</p> : null}
    </form>
  );
}
