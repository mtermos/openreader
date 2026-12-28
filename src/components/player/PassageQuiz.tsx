'use client';

import { useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { dictationMatches } from '@/lib/client/tts/dictation';
import { highlightText } from '@/lib/client/reader/bookmarks';
import { useDocumentBookmarks } from '@/hooks/useDocumentBookmarks';
import {
  quizItems,
  textBetweenOrdinals,
  type QuizItem,
  type QuizMode,
} from '@/lib/shared/passage-quiz';
import type { ReaderChapter } from '@openreader/tts/chapters';
import { entriesForBook } from '@/lib/shared/study-languages';
import { Button, Input, SegmentedControl } from '@/components/ui';
import { StudyNote, StudyRow, StudyTray } from '@/components/player/StudyMenu';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useStudyProgress } from '@/contexts/StudyProgressContext';
import { missedText, progressText, scoreText, type ProgressTextKey } from '@/lib/shared/progress-text';
import { studyLanguage } from '@/lib/shared/study-progress';

type QuizRun = {
  label: string;
  items: QuizItem[];
  index: number;
  mode: QuizMode;
  typed: string;
  result: 'correct' | 'miss' | null;
  correct: number;
  asked: number;
};

/**
 * Quiz saved words in the current chapter, a highlight, or the text you
 * selected. Each answer adds to the day's study.
 */
export function PassageQuiz({
  documentId,
  chapters,
}: {
  documentId: string | null;
  chapters: readonly ReaderChapter[];
}) {
  const { currentSentenceOrdinal, playbackSegments, resolvedLanguage } = useTTS();
  const { studyLanguages, wordBank } = useConfig();
  const { recorder } = useStudyProgress();
  const { highlights } = useDocumentBookmarks(documentId ?? '');
  const [run, setRun] = useState<QuizRun | null>(null);
  const [message, setMessage] = useState('');
  const { language, text } = useInterfaceLanguage();
  const progress = (key: ProgressTextKey) => progressText(language, key);

  if (!documentId) return null;
  const current = run ? run.items[run.index] : null;

  const begin = (label: string, passage: string) => {
    const items = quizItems(passage, entriesForBook(wordBank, studyLanguages, resolvedLanguage), resolvedLanguage);
    if (items.length === 0) {
      setMessage(progress('noSavedWords'));
      setRun(null);
      return;
    }
    setMessage('');
    setRun({ label, items, index: 0, mode: 'pick', typed: '', result: null, correct: 0, asked: 0 });
  };

  const quizChapter = () => {
    const ordinal = currentSentenceOrdinal ?? 0;
    const chapter = chapters.find((item) => ordinal >= item.startOrdinal && ordinal <= item.endOrdinal) ?? chapters[0];
    const start = chapter?.startOrdinal ?? playbackSegments[0]?.ordinal ?? 0;
    const end = chapter?.endOrdinal ?? playbackSegments[playbackSegments.length - 1]?.ordinal ?? start;
    begin(chapter?.title || progress('thisBook'), textBetweenOrdinals(playbackSegments, start, end));
  };

  const quizHighlight = () => {
    const ordinal = currentSentenceOrdinal ?? -1;
    const highlight = highlights.find((item) => ordinal >= item.start && ordinal <= item.end) ?? highlights[0];
    if (!highlight) {
      setMessage(progress('noHighlight'));
      return;
    }
    begin(highlight.highlight.label || progress('highlight'), highlightText(playbackSegments, highlight));
  };

  const quizPassage = () => {
    const passage = window.getSelection?.()?.toString().replace(/\s+/gu, ' ').trim() ?? '';
    if (!passage) {
      setMessage(progress('selectFirst'));
      return;
    }
    begin(progress('selection'), passage);
  };

  const answer = (correct: boolean) => {
    if (!run || run.result) return;
    recorder.answered(studyLanguage(resolvedLanguage), correct);
    void recorder.flush();
    setRun({ ...run, result: correct ? 'correct' : 'miss', asked: run.asked + 1, correct: run.correct + (correct ? 1 : 0) });
  };

  const checkTyped = () => {
    if (!current || !run) return;
    const expected = run.mode === 'blank' ? current.word : current.translation;
    answer(dictationMatches(expected, run.typed));
  };

  const close = () => {
    setRun(null);
    setMessage('');
  };
  return (
    <>
      <StudyRow label={text('quizChapter')} onClick={quizChapter} />
      <StudyRow label={text('quizHighlight')} disabled={highlights.length === 0} onClick={quizHighlight} />
      <StudyRow label={text('quizSelection')} hint={progress('selectHint')} onClick={quizPassage} />
      {run && current ? (
        <StudyTray
          label={`${text('quiz')} · ${run.label}`}
          closeLabel={`${text('close')}: ${text('quiz')}`}
          onClose={close}
          action={(
            <SegmentedControl
              ariaLabel={progress('quizMode')}
              className="grid-flow-col"
              value={run.mode}
              options={[{ value: 'pick', label: progress('pickMode') }, { value: 'blank', label: progress('blankMode') }, { value: 'type', label: progress('typeMode') }]}
              onChange={(mode) => { if (!run.result) setRun({ ...run, mode, typed: '', result: null }); }}
            />
          )}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (run.result) {
                setRun(run.index + 1 < run.items.length ? { ...run, index: run.index + 1, typed: '', result: null } : null);
              } else if (run.mode !== 'pick') {
                checkTyped();
              }
            }}
          >
            <p className="text-base text-foreground">
              <bdi>{run.mode === 'blank' ? current.blank : current.word}</bdi>
            </p>
            {run.mode === 'pick' ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {current.choices.map((choice) => (
                  <Button key={choice} onClick={() => answer(choice === current.translation)} disabled={run.result !== null}>
                    {choice}
                  </Button>
                ))}
              </div>
            ) : (
              <Input
                className="mt-2 max-w-md"
                dir="auto"
                value={run.typed}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                aria-label={progress(run.mode === 'blank' ? 'missingWord' : 'translation')}
                onChange={(event) => setRun({ ...run, typed: event.target.value })}
              />
            )}
            <div className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
              {run.mode === 'pick' && !run.result ? null : (
                <Button type="submit" variant="primary" disabled={!run.result && !run.typed.trim()}>
                  {progress(run.result ? (run.index + 1 < run.items.length ? 'next' : 'done') : 'check')}
                </Button>
              )}
              <p role="status" className={run.result === 'correct' ? 'text-sm text-accent' : 'text-sm text-foreground'}>
                {run.result === 'correct' ? progress('correct') : run.result === 'miss' ? missedText(language, run.mode === 'blank' ? current.word : current.translation) : ''}
              </p>
              <p className="ms-auto text-xs tabular-nums text-soft">
                {`${run.index + 1} / ${run.items.length}`}
                {run.asked > 0 ? ` · ${scoreText(language, run.correct, run.asked)}` : ''}
              </p>
            </div>
          </form>
        </StudyTray>
      ) : <StudyNote>{message}</StudyNote>}
    </>
  );
}
