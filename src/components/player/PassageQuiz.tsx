'use client';

import { useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { dictationMatches } from '@/lib/client/tts/dictation';
import { highlightText } from '@/lib/client/reader/bookmarks';
import { useDocumentBookmarks } from '@/hooks/useDocumentBookmarks';
import {
  passageSectionKey,
  quizItems,
  quizSectionId,
  recordSectionAnswer,
  textBetweenOrdinals,
  type QuizItem,
  type QuizMode,
} from '@/lib/shared/passage-quiz';
import type { ReaderChapter } from '@openreader/tts/chapters';
import { entriesForBook } from '@/lib/shared/study-languages';

type QuizRun = {
  id: string;
  label: string;
  items: QuizItem[];
  index: number;
  mode: QuizMode;
  typed: string;
  result: 'correct' | 'miss' | null;
};

/**
 * Quiz saved words in the current chapter, a highlight, or the text you
 * selected. The section score and streak stay on the account.
 */
export function PassageQuiz({
  documentId,
  chapters,
}: {
  documentId: string | null;
  chapters: readonly ReaderChapter[];
}) {
  const { currentSentenceOrdinal, playbackSegments, resolvedLanguage } = useTTS();
  const { sectionQuizzes, studyLanguages, updateConfigKey, wordBank } = useConfig();
  const { highlights } = useDocumentBookmarks(documentId ?? '');
  const [run, setRun] = useState<QuizRun | null>(null);
  const [message, setMessage] = useState('');

  if (!documentId) return null;
  const section = run ? sectionQuizzes.find((item) => item.id === run.id) : null;
  const current = run ? run.items[run.index] : null;

  const begin = (label: string, passage: string, id: string | null) => {
    if (!id) {
      setMessage('This section cannot be quizzed.');
      return;
    }
    const items = quizItems(passage, entriesForBook(wordBank, studyLanguages, resolvedLanguage), resolvedLanguage);
    if (items.length === 0) {
      setMessage('No saved words in this section.');
      setRun(null);
      return;
    }
    setMessage('');
    setRun({ id, label, items, index: 0, mode: 'pick', typed: '', result: null });
  };

  const quizChapter = () => {
    const ordinal = currentSentenceOrdinal ?? 0;
    const chapter = chapters.find((item) => ordinal >= item.startOrdinal && ordinal <= item.endOrdinal) ?? chapters[0];
    const start = chapter?.startOrdinal ?? playbackSegments[0]?.ordinal ?? 0;
    const end = chapter?.endOrdinal ?? playbackSegments[playbackSegments.length - 1]?.ordinal ?? start;
    begin(
      chapter?.title || 'This book',
      textBetweenOrdinals(playbackSegments, start, end),
      quizSectionId('chapter', documentId, `${start}-${end}`),
    );
  };

  const quizHighlight = () => {
    const ordinal = currentSentenceOrdinal ?? -1;
    const highlight = highlights.find((item) => ordinal >= item.start && ordinal <= item.end) ?? highlights[0];
    if (!highlight) {
      setMessage('No highlight to quiz.');
      return;
    }
    begin(highlight.highlight.label || 'Highlight', highlightText(playbackSegments, highlight), quizSectionId('highlight', documentId, highlight.highlight.id));
  };

  const quizPassage = () => {
    const passage = window.getSelection?.()?.toString().replace(/\s+/gu, ' ').trim() ?? '';
    if (!passage) {
      setMessage('Select some text first.');
      return;
    }
    begin('Selection', passage, quizSectionId('passage', documentId, passageSectionKey(passage)));
  };

  const answer = (correct: boolean) => {
    if (!run || run.result) return;
    void updateConfigKey('sectionQuizzes', recordSectionAnswer(sectionQuizzes, run.id, correct)).catch(() => {
      setMessage('Could not save this score.');
    });
    setRun({ ...run, result: correct ? 'correct' : 'miss' });
  };

  const checkTyped = () => {
    if (!current || !run) return;
    const expected = run.mode === 'blank' ? current.word : current.translation;
    answer(dictationMatches(expected, run.typed));
  };

  return (
    <div className="px-3 pb-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className="text-xs text-soft sm:text-sm" onClick={quizChapter}>Quiz chapter</button>
        <button type="button" className="text-xs text-soft sm:text-sm" onClick={quizHighlight}>Quiz highlight</button>
        <button type="button" className="text-xs text-soft sm:text-sm" onClick={quizPassage}>Quiz passage</button>
      </div>
      {message ? <p role="status" className="mt-1 text-right text-xs text-soft">{message}</p> : null}
      {run && current ? (
        <form
          className="mt-2 rounded-lg border border-line bg-background p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (run.result) {
              setRun(run.index + 1 < run.items.length ? { ...run, index: run.index + 1, typed: '', result: null } : null);
            } else if (run.mode !== 'pick') {
              checkTyped();
            }
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-soft">{run.label}</p>
            <div className="flex gap-2">
              {(['pick', 'blank', 'type'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={mode === run.mode ? 'text-xs text-accent' : 'text-xs text-soft'}
                  onClick={() => { if (!run.result) setRun({ ...run, mode, typed: '', result: null }); }}
                >
                  {mode === 'pick' ? 'Pick' : mode === 'blank' ? 'Blank' : 'Type'}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2 text-sm text-foreground">
            {run.mode === 'blank' ? current.blank : current.word}
          </p>
          {run.mode === 'pick' ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {current.choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="rounded-md border border-line-soft px-2 py-1 text-sm text-foreground"
                  onClick={() => answer(choice === current.translation)}
                  disabled={run.result !== null}
                >
                  {choice}
                </button>
              ))}
            </div>
          ) : (
            <input
              className="mt-2 w-full rounded-md border border-line-soft bg-surface px-2 py-1.5 text-sm text-foreground"
              value={run.typed}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label={run.mode === 'blank' ? 'Missing word' : 'Translation'}
              onChange={(event) => setRun({ ...run, typed: event.target.value })}
            />
          )}
          <div className="mt-2 flex items-center gap-3">
            {run.mode === 'pick' && !run.result ? null : (
              <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm text-background">
                {run.result ? (run.index + 1 < run.items.length ? 'Next' : 'Done') : 'Check'}
              </button>
            )}
            <p role="status" className="text-sm text-soft">
              {run.result === 'correct' ? 'Correct.' : run.result === 'miss' ? `Not yet. ${run.mode === 'blank' ? current.word : current.translation}` : ''}
              {section ? ` Score ${section.correct} of ${section.asked}. Streak ${section.streak}.` : ''}
            </p>
          </div>
        </form>
      ) : null}
    </div>
  );
}
