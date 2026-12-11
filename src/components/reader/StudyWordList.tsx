'use client';

import { useMemo, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { studyPairs } from '@/lib/shared/study-text';
import { importWordList, type WordBankLanguage } from '@/lib/shared/word-bank';
import { Button, SegmentedControl } from '@/components/ui';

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
    // Words already in the bank keep their score and review date.
    const result = importWordList(wordBank, pairs, sourceLanguage, targetLanguage, () => crypto.randomUUID());
    if (result.added === 0) {
      setMessage('Every word in this file is already saved.');
      return;
    }
    void updateConfigKey('wordBank', result.entries).then(() => {
      setSaved(result.added);
      setMessage(result.skipped > 0 ? `${result.skipped} were already saved.` : '');
    }).catch(() => setMessage('Could not save these words.'));
  };

  const languages = READER_LANGUAGES.map((language) => ({ value: language.value, label: language.label }));
  return (
    <form
      className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line-soft bg-surface-solid px-3 py-2.5"
      data-openreader-ui=""
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className="min-w-40 flex-1 text-sm text-foreground">
        {saved > 0 ? `Saved ${saved} ${saved === 1 ? 'word' : 'words'} to your bank.` : `This file has ${pairs.length} ${pairs.length === 1 ? 'word' : 'words'} you can save.`}
        {message ? <span role="status" className="ms-2 text-xs text-soft">{message}</span> : null}
      </p>
      <div className="flex items-center gap-2 text-xs text-soft">
        <span>From</span>
        <SegmentedControl ariaLabel="Source" className="grid-flow-col" value={sourceLanguage} options={languages} onChange={setSourceLanguage} />
        <span>to</span>
        <SegmentedControl ariaLabel="Target" className="grid-flow-col" value={targetLanguage} options={languages} onChange={setTargetLanguage} />
      </div>
      <Button type="submit" variant="primary" size="sm">Save to word bank</Button>
    </form>
  );
}
