'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { useStudyProgress } from '@/contexts/StudyProgressContext';
import { useProgressText } from '@/hooks/useProgressText';
import { Button, Input, SegmentedControl, cn } from '@/components/ui';
import { missedText, progressCount, reviewFinishedText, type ProgressTextKey } from '@/lib/shared/progress-text';
import { pairEntries } from '@/lib/shared/study-languages';
import { studyLanguage } from '@/lib/shared/study-progress';
import { normalizeWordBank, wordBankSummary, wordPlacePath, type WordKnowledge } from '@/lib/shared/word-bank';
import { applyWordReview, dueWordEntries, reviewTranslationMatches } from '@/lib/shared/word-review';

type ReviewMode = 'type' | 'cards';

const KNOWLEDGE_BAR: Array<{ knowledge: WordKnowledge; label: ProgressTextKey; className: string }> = [
  { knowledge: 'mastered', label: 'mastered', className: 'bg-accent' },
  { knowledge: 'learning', label: 'learning', className: 'bg-[color-mix(in_srgb,var(--accent)_45%,var(--surface-solid))]' },
  { knowledge: 'new', label: 'newWords', className: 'bg-[color-mix(in_srgb,var(--foreground)_18%,var(--surface-solid))]' },
];

/**
 * The words that are due today. A word is answered by typing its translation,
 * or by turning a card over and saying whether you knew it. Both move the
 * review date the same way, and either makes the day count.
 */
export function DailyReview() {
  const { studyLanguages, wordBank, updateConfigKey } = useConfig();
  const { recorder, today } = useStudyProgress();
  const { language, text } = useProgressText();
  const words = pairEntries(wordBank, studyLanguages);
  const summary = wordBankSummary(words, today);
  const due = dueWordEntries(words, today);
  const [queue, setQueue] = useState<string[] | null>(null);
  const [mode, setMode] = useState<ReviewMode>('type');
  const [typed, setTyped] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<'correct' | 'miss' | null>(null);
  const [score, setScore] = useState({ asked: 0, correct: 0 });
  const [notSaved, setNotSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const current = queue === null ? null : wordBank.find((entry) => entry.id === queue[0]) ?? null;
  const currentId = current?.id ?? null;

  // Each word is ready to answer from the keyboard as it appears.
  useEffect(() => {
    if (currentId === null) return;
    if (mode === 'type') inputRef.current?.focus();
    else primaryRef.current?.focus();
  }, [currentId, mode, revealed]);

  const start = () => {
    setScore({ asked: 0, correct: 0 });
    setNotSaved(false);
    setQueue(due.map((entry) => entry.id));
  };

  const record = (correct: boolean) => {
    if (!current) return;
    void updateConfigKey('wordBank', normalizeWordBank(
      wordBank.map((entry) => entry.id === current.id ? applyWordReview(entry, correct, today) : entry),
    )).catch(() => setNotSaved(true));
    recorder.answered(studyLanguage(current.sourceLanguage), correct);
    void recorder.flush();
    setScore((value) => ({ asked: value.asked + 1, correct: value.correct + (correct ? 1 : 0) }));
  };

  const advance = () => {
    setQueue((ids) => ids?.slice(1) ?? []);
    setTyped('');
    setRevealed(false);
    setResult(null);
  };

  return (
    <section className="rounded-lg border border-line-soft bg-surface-solid p-4" aria-label={text('review')}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-sm font-semibold text-foreground">{text('review')}</h2>
        {summary.total > 0 ? (
          <SegmentedControl
            ariaLabel={text('reviewMode')}
            className="grid-flow-col"
            value={mode}
            options={[{ value: 'type', label: text('typeMode') }, { value: 'cards', label: text('cardsMode') }]}
            onChange={(next) => {
              if (result) return;
              setMode(next);
              setRevealed(false);
            }}
          />
        ) : null}
      </div>

      {summary.total > 0 ? (
        <div className="mt-3">
          <div aria-hidden className="flex h-2 gap-[2px] overflow-hidden rounded-full">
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
                <dt>{text(part.label)}</dt>
                <dd className="tabular-nums text-foreground">{summary[part.knowledge]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className={cn('mt-3', summary.total > 0 && 'border-t border-line-soft pt-3')}>
        {queue === null ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-soft">
              {summary.total === 0 ? text('noWords') : due.length === 0 ? text('nothingDue') : progressCount(language, 'wordsDue', due.length)}
            </p>
            {due.length > 0
              ? <Button variant="primary" onClick={start}>{text('startReview')}</Button>
              : <Link href="/app/settings?section=words" className="text-xs text-accent hover:underline">{text('openWordBank')}</Link>}
          </div>
        ) : current ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (result) {
                advance();
              } else if (mode === 'type') {
                if (!typed.trim()) return;
                const correct = reviewTranslationMatches(current.translation, typed);
                record(correct);
                setResult(correct ? 'correct' : 'miss');
              } else {
                setRevealed(true);
              }
            }}
          >
            <p className="text-xs tabular-nums text-soft">{progressCount(language, 'left', queue.length)}</p>
            <p dir="auto" lang={current.sourceLanguage} className="mt-1 text-base text-foreground">{current.sentence || current.word}</p>
            {current.sentence ? <p dir="auto" lang={current.sourceLanguage} className="mt-0.5 text-sm font-medium text-accent">{current.word}</p> : null}
            {current.place ? (
              <Link href={wordPlacePath(current.place)} className="mt-1 inline-block text-xs text-accent hover:underline">{text('playSentence')}</Link>
            ) : null}
            {mode === 'type' ? (
              <label className="mt-3 block text-xs text-soft">
                <span className="mb-1 block">{text('translation')}</span>
                <Input
                  ref={inputRef}
                  className="max-w-md"
                  dir="auto"
                  lang={current.targetLanguage}
                  value={typed}
                  readOnly={result !== null}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  onChange={(event) => setTyped(event.target.value)}
                />
              </label>
            ) : revealed ? (
              <p dir="auto" lang={current.targetLanguage} className="mt-3 rounded-md bg-surface-sunken px-3 py-2 text-base text-foreground">{current.translation}</p>
            ) : null}
            <div className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
              {mode === 'cards' && revealed ? (
                <>
                  <Button ref={primaryRef} variant="primary" onClick={() => { record(true); advance(); }}>{text('knewIt')}</Button>
                  <Button onClick={() => { record(false); advance(); }}>{text('notYet')}</Button>
                </>
              ) : (
                <Button ref={primaryRef} type="submit" variant="primary" disabled={mode === 'type' && !result && typed.trim().length === 0}>
                  {text(result ? 'next' : mode === 'type' ? 'check' : 'showAnswer')}
                </Button>
              )}
              <p role="status" className={cn('text-sm', result === 'correct' ? 'text-accent' : 'text-foreground')}>
                {result === 'correct' ? text('correct') : result === 'miss' ? missedText(language, current.translation) : ''}
              </p>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-foreground">{reviewFinishedText(language, score.correct, score.asked)}</p>
            <Button onClick={() => setQueue(null)}>{text('done')}</Button>
          </div>
        )}
        {notSaved ? <p role="alert" className="mt-2 text-sm text-danger">{text('answerNotSaved')}</p> : null}
      </div>
    </section>
  );
}
