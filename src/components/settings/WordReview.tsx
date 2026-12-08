'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { normalizeWordBank, wordPlacePath } from '@/lib/shared/word-bank';
import { pairEntries } from '@/lib/shared/study-languages';
import {
  applyWordReview,
  calendarDay,
  dueWordEntries,
  recordReviewDay,
  reviewTranslationMatches,
} from '@/lib/shared/word-review';

/** Daily review of saved words that are due, using the sentence they came from. */
export function WordReview() {
  const { studyLanguages, wordBank, wordReview, updateConfig } = useConfig();
  const today = calendarDay(new Date());
  const due = dueWordEntries(pairEntries(wordBank, studyLanguages), today);
  const [queue, setQueue] = useState<string[] | null>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<'correct' | 'miss' | null>(null);
  const [score, setScore] = useState({ asked: 0, correct: 0 });
  const current = queue === null ? null : wordBank.find((entry) => entry.id === queue[0]) ?? null;

  const check = () => {
    if (!current || result) return;
    const correct = reviewTranslationMatches(current.translation, typed);
    const nextBank = wordBank.map((entry) => entry.id === current.id ? applyWordReview(entry, correct, today) : entry);
    void updateConfig({
      wordBank: normalizeWordBank(nextBank),
      wordReview: recordReviewDay(wordReview, today),
    });
    setResult(correct ? 'correct' : 'miss');
    setScore((value) => ({ asked: value.asked + 1, correct: value.correct + (correct ? 1 : 0) }));
  };

  return (
    <section className="rounded-lg border border-line bg-background p-3" aria-label="Word review">
      <p className="text-sm text-foreground">
        {wordReview.streak > 0 ? `${wordReview.streak} day streak.` : 'No review streak yet.'}
        {score.asked > 0 ? ` Score ${score.correct} of ${score.asked}.` : ''}
      </p>
      {queue === null ? (
        <div className="mt-2 flex items-center gap-3">
          <p className="text-sm text-soft">{due.length === 0 ? 'Nothing is due today.' : `${due.length} words are due.`}</p>
          {due.length > 0 ? (
            <button type="button" className="rounded-md bg-accent px-3 py-1.5 text-sm text-background" onClick={() => setQueue(due.map((entry) => entry.id))}>
              Review
            </button>
          ) : null}
        </div>
      ) : current ? (
        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (result) {
              setQueue((ids) => ids?.slice(1) ?? []);
              setTyped('');
              setResult(null);
            } else {
              check();
            }
          }}
        >
          <p className="text-sm text-foreground">{current.sentence || current.word}</p>
          {current.place ? (
            <Link href={wordPlacePath(current.place)} className="mt-1 inline-block text-sm text-accent">Play this sentence</Link>
          ) : null}
          <label className="mt-2 block text-sm">
            <span className="mb-1 block text-soft">Translation</span>
            <input
              className="w-full rounded-md border border-line-soft bg-surface px-2 py-1.5 text-sm text-foreground"
              value={typed}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
          <div className="mt-2 flex items-center gap-3">
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm text-background disabled:opacity-40" disabled={!result && typed.trim().length === 0}>
              {result ? 'Next' : 'Check'}
            </button>
            <p role="status" className="text-sm text-soft">
              {result === 'correct' ? 'Correct.' : result === 'miss' ? `Not yet. ${current.translation}` : ''}
            </p>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm text-soft">Review finished. Score {score.correct} of {score.asked}.</p>
      )}
    </section>
  );
}
