'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { Badge, Button, Input, SegmentedControl, cn } from '@/components/ui';
import { normalizeWordBank, wordBankSummary, wordPlacePath, type WordKnowledge } from '@/lib/shared/word-bank';
import { pairEntries } from '@/lib/shared/study-languages';
import {
  applyWordReview,
  calendarDay,
  dueWordEntries,
  recordReviewDay,
  reviewTranslationMatches,
} from '@/lib/shared/word-review';

type ReviewMode = 'type' | 'cards';

const KNOWLEDGE_BAR: Array<{ knowledge: WordKnowledge; label: string; className: string }> = [
  { knowledge: 'mastered', label: 'Mastered', className: 'bg-accent' },
  { knowledge: 'learning', label: 'Learning', className: 'bg-[color-mix(in_srgb,var(--accent)_45%,transparent)]' },
  { knowledge: 'new', label: 'New', className: 'bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]' },
];

/**
 * Where the bank stands, and the daily review of the words that are due. A
 * word is answered by typing its translation, or by turning a card over and
 * saying whether you knew it. Both move the review date the same way.
 */
export function WordReview() {
  const { studyLanguages, wordBank, wordReview, updateConfig } = useConfig();
  const today = calendarDay(new Date());
  const words = pairEntries(wordBank, studyLanguages);
  const summary = wordBankSummary(words, today);
  const due = dueWordEntries(words, today);
  const [queue, setQueue] = useState<string[] | null>(null);
  const [mode, setMode] = useState<ReviewMode>('type');
  const [typed, setTyped] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<'correct' | 'miss' | null>(null);
  const [score, setScore] = useState({ asked: 0, correct: 0 });
  const current = queue === null ? null : wordBank.find((entry) => entry.id === queue[0]) ?? null;

  const record = (correct: boolean) => {
    if (!current) return;
    const nextBank = wordBank.map((entry) => entry.id === current.id ? applyWordReview(entry, correct, today) : entry);
    void updateConfig({
      wordBank: normalizeWordBank(nextBank),
      wordReview: recordReviewDay(wordReview, today),
    });
    setScore((value) => ({ asked: value.asked + 1, correct: value.correct + (correct ? 1 : 0) }));
  };

  const advance = () => {
    setQueue((ids) => ids?.slice(1) ?? []);
    setTyped('');
    setRevealed(false);
    setResult(null);
  };

  return (
    <section className="rounded-lg border border-line-soft bg-surface-solid p-4" aria-label="Word review">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="text-sm font-semibold text-foreground">Daily review</h3>
        <Badge tone={wordReview.streak > 0 ? 'accent' : 'muted'}>
          {wordReview.streak > 0 ? `${wordReview.streak} day streak` : 'No streak yet'}
        </Badge>
        {score.asked > 0 ? <span className="text-xs tabular-nums text-soft">{`Score ${score.correct} of ${score.asked}`}</span> : null}
        <div className="ms-auto">
          <SegmentedControl
            ariaLabel="How to review"
            className="grid-flow-col"
            value={mode}
            options={[{ value: 'type', label: 'Type' }, { value: 'cards', label: 'Cards' }]}
            onChange={(next) => {
              if (result) return;
              setMode(next);
              setRevealed(false);
            }}
          />
        </div>
      </div>

      {summary.total > 0 ? (
        <div className="mt-3">
          <div
            role="img"
            aria-label={`${summary.mastered} mastered, ${summary.learning} learning, ${summary.new} new`}
            className="flex h-1.5 overflow-hidden rounded-full bg-surface-sunken"
          >
            {KNOWLEDGE_BAR.map((part) => (
              summary[part.knowledge] > 0
                ? <span key={part.knowledge} className={part.className} style={{ width: `${(summary[part.knowledge] / summary.total) * 100}%` }} />
                : null
            ))}
          </div>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
            {KNOWLEDGE_BAR.map((part) => (
              <div key={part.knowledge} className="flex items-center gap-1.5">
                <span aria-hidden className={cn('h-2 w-2 rounded-full', part.className)} />
                <dt>{part.label}</dt>
                <dd className="tabular-nums text-foreground">{summary[part.knowledge]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className="mt-3 border-t border-line-soft pt-3">
        {queue === null ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-soft">
              {summary.total === 0
                ? 'Save a word from a book, or add one below, to start reviewing.'
                : due.length === 0 ? 'Nothing is due today.' : due.length === 1 ? '1 word is due.' : `${due.length} words are due.`}
            </p>
            {due.length > 0 ? (
              <Button variant="primary" onClick={() => setQueue(due.map((entry) => entry.id))}>Review</Button>
            ) : null}
          </div>
        ) : current ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (result) {
                advance();
              } else if (mode === 'type') {
                const correct = reviewTranslationMatches(current.translation, typed);
                record(correct);
                setResult(correct ? 'correct' : 'miss');
              } else {
                setRevealed(true);
              }
            }}
          >
            <p className="text-xs tabular-nums text-soft">{`${queue.length} left`}</p>
            <p className="mt-1 text-base text-foreground">{current.sentence || current.word}</p>
            {current.sentence ? <p className="mt-0.5 text-sm font-medium text-accent">{current.word}</p> : null}
            {current.place ? (
              <Link href={wordPlacePath(current.place)} className="mt-1 inline-block text-xs text-accent hover:underline">Play this sentence</Link>
            ) : null}
            {mode === 'type' ? (
              <label className="mt-3 block text-xs text-soft">
                <span className="mb-1 block">Translation</span>
                <Input
                  className="max-w-md"
                  value={typed}
                  readOnly={result !== null}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  onChange={(event) => setTyped(event.target.value)}
                />
              </label>
            ) : revealed ? (
              <p className="mt-3 rounded-md bg-surface-sunken px-3 py-2 text-base text-foreground">{current.translation}</p>
            ) : null}
            <div className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
              {mode === 'cards' && revealed && !result ? (
                <>
                  <Button variant="primary" onClick={() => { record(true); advance(); }}>I knew it</Button>
                  <Button onClick={() => { record(false); advance(); }}>Not yet</Button>
                </>
              ) : (
                <Button type="submit" variant="primary" disabled={mode === 'type' && !result && typed.trim().length === 0}>
                  {result ? 'Next' : mode === 'type' ? 'Check' : 'Show answer'}
                </Button>
              )}
              <p role="status" className={cn('text-sm', result === 'correct' ? 'text-accent' : 'text-foreground')}>
                {result === 'correct' ? 'Correct.' : result === 'miss' ? `Not yet. ${current.translation}` : ''}
              </p>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-soft">{`Review finished. Score ${score.correct} of ${score.asked}.`}</p>
            <Button onClick={() => setQueue(null)}>Done</Button>
          </div>
        )}
      </div>
    </section>
  );
}
