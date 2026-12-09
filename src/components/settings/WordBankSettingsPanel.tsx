'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { clozeWorksheet, normalizeWordBank, wordBankText, wordPlacePath, type WordBankEntry, type WordBankLanguage, type WordKnowledge } from '@/lib/shared/word-bank';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { normalizeStudyLanguages, pairEntries } from '@/lib/shared/study-languages';
import { WordReview } from './WordReview';

const fieldClass = 'w-full rounded-md border border-line-soft bg-surface px-2 py-1.5 text-sm text-foreground';

/**
 * Saved words live in the account preferences, so they follow the reader
 * between devices and are included in the account data export.
 */
export function WordBankSettingsPanel() {
  const { studyLanguages, wordBank, updateConfigKey } = useConfig();
  const { text } = useInterfaceLanguage();
  const visibleWords = pairEntries(wordBank, studyLanguages);
  const [word, setWord] = useState('');
  const [translation, setTranslation] = useState('');
  const [sentence, setSentence] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState(studyLanguages.source);
  const [targetLanguage, setTargetLanguage] = useState(studyLanguages.targets[0] ?? 'en');
  const [score, setScore] = useState('0');
  const [reviewOn, setReviewOn] = useState('');
  const [knowledge, setKnowledge] = useState<WordKnowledge>('new');
  const [message, setMessage] = useState('');

  const save = (entries: WordBankEntry[]) => {
    void updateConfigKey('wordBank', normalizeWordBank(entries)).catch(() => {
      setMessage('Could not save the word bank.');
    });
  };

  const addWord = () => {
    const entry = {
      id: crypto.randomUUID(),
      sourceLanguage,
      targetLanguage,
      word,
      translation,
      sentence,
      score: Number(score),
      reviewOn: reviewOn || null,
      knowledge,
    };
    const next = normalizeWordBank([entry, ...wordBank]);
    if (!next.some((item) => item.id === entry.id)) {
      setMessage('Enter the word and its translation. The two languages have to differ.');
      return;
    }
    setMessage('');
    setWord('');
    setTranslation('');
    setSentence('');
    save(next);
  };

  const download = (kind: 'bank' | 'cloze') => {
    const blob = new Blob([kind === 'cloze' ? clozeWorksheet(visibleWords) : wordBankText(wordBank)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = kind === 'cloze' ? 'cloze-sheet.txt' : 'word-bank.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <WordReview />
      <p className="text-sm text-soft">
        Saved words, scores, and review dates stay on this account. They are included when you export your data.
      </p>
      <form
        key={`${studyLanguages.source}:${studyLanguages.targets.join(',')}`}
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const selected = READER_LANGUAGES.map((language) => language.value).filter((language) => language !== studyLanguages.source && (event.currentTarget.elements.namedItem(language) as HTMLInputElement | null)?.checked);
          void updateConfigKey('studyLanguages', normalizeStudyLanguages({ source: studyLanguages.source, targets: selected })).catch(() => {
            setMessage('Could not save these languages.');
          });
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Source language</span>
          <select
            className={fieldClass}
            value={studyLanguages.source}
            onChange={(event) => {
              void updateConfigKey('studyLanguages', normalizeStudyLanguages({ source: event.target.value, targets: studyLanguages.targets })).catch(() => setMessage('Could not save these languages.'));
            }}
          >
            {READER_LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
          </select>
        </label>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-1 text-sm text-soft">Target languages</legend>
          {READER_LANGUAGES.filter((language) => language.value !== studyLanguages.source).map((language) => (
            <label key={language.value} className="flex items-center gap-1 text-sm">
              <input type="checkbox" name={language.value} defaultChecked={studyLanguages.targets.includes(language.value)} />
              {language.label}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="rounded-md border border-line px-3 py-1.5 text-sm">Save languages</button>
      </form>
      <form
        className="grid gap-3 rounded-lg border border-line bg-background p-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          addWord();
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Word</span>
          <input className={fieldClass} value={word} onChange={(event) => setWord(event.target.value)} required />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Translation</span>
          <input className={fieldClass} value={translation} onChange={(event) => setTranslation(event.target.value)} required />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block text-soft">Sentence</span>
          <input className={fieldClass} value={sentence} onChange={(event) => setSentence(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Source language</span>
          <select className={fieldClass} value={sourceLanguage} onChange={(event) => setSourceLanguage(event.target.value as WordBankLanguage)}>
            {READER_LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Target language</span>
          <select className={fieldClass} value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value as WordBankLanguage)}>
            {READER_LANGUAGES.map((language) => <option key={language.value} value={language.value}>{language.label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Score</span>
          <input className={fieldClass} type="number" min={0} max={100} value={score} onChange={(event) => setScore(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Review date</span>
          <input className={fieldClass} type="date" value={reviewOn} onChange={(event) => setReviewOn(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-soft">Knowledge</span>
          <select className={fieldClass} value={knowledge} onChange={(event) => setKnowledge(event.target.value as WordKnowledge)}>
            <option value="new">New</option>
            <option value="learning">Learning</option>
            <option value="mastered">Mastered</option>
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm text-background">Save word</button>
        </div>
        {message ? <p role="status" className="text-sm text-soft sm:col-span-2">{message}</p> : null}
      </form>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground">Saved words</h3>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="text-sm text-accent disabled:opacity-40" disabled={visibleWords.length === 0} onClick={() => download('cloze')}>
            {text('clozeSheet')}
          </button>
          <button type="button" className="text-sm text-accent disabled:opacity-40" disabled={wordBank.length === 0} onClick={() => download('bank')}>
            Download word, translation, and sentence
          </button>
        </div>
      </div>
      {visibleWords.length === 0 ? <p className="text-sm text-soft">No saved words for this source and these targets.</p> : (
        <ul className="divide-y divide-line-soft rounded-lg border border-line bg-background">
          {visibleWords.map((entry) => (
            <li key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-foreground">{entry.word} · {entry.translation}</p>
                <p className="text-xs text-soft">
                  {entry.sourceLanguage} to {entry.targetLanguage}
                  {entry.sentence ? ` · ${entry.sentence}` : ''}
                  {` · score ${entry.score}`}
                  {entry.reviewOn ? ` · review ${entry.reviewOn}` : ''}
                  {` · ${entry.knowledge}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {entry.place ? (
                  <Link href={wordPlacePath(entry.place)} className="text-xs text-accent">Play</Link>
                ) : null}
                <button
                  type="button"
                  className="text-xs text-soft hover:text-foreground"
                  onClick={() => save(wordBank.filter((item) => item.id !== entry.id))}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
