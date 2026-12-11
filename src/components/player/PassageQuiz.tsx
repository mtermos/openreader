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
import { Button, Input, SegmentedControl } from '@/components/ui';
import { StudyNote, StudyRow, StudyTray } from '@/components/player/StudyMenu';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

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
  const { text } = useInterfaceLanguage();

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

  const close = () => {
    setRun(null);
    setMessage('');
  };
  return (
    <>
      <StudyRow label={text('quizChapter')} onClick={quizChapter} />
      <StudyRow label={text('quizHighlight')} disabled={highlights.length === 0} onClick={quizHighlight} />
      <StudyRow label={text('quizSelection')} hint="Select text in the book first" onClick={quizPassage} />
      {run && current ? (
        <StudyTray
          label={`${text('quiz')} · ${run.label}`}
          closeLabel={`${text('close')}: ${text('quiz')}`}
          onClose={close}
          action={(
            <SegmentedControl
              ariaLabel="Quiz mode"
              className="grid-flow-col"
              value={run.mode}
              options={[{ value: 'pick', label: 'Pick' }, { value: 'blank', label: 'Blank' }, { value: 'type', label: 'Type' }]}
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
              {run.mode === 'blank' ? current.blank : current.word}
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
                value={run.typed}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                aria-label={run.mode === 'blank' ? 'Missing word' : 'Translation'}
                onChange={(event) => setRun({ ...run, typed: event.target.value })}
              />
            )}
            <div className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
              {run.mode === 'pick' && !run.result ? null : (
                <Button type="submit" variant="primary">
                  {run.result ? (run.index + 1 < run.items.length ? 'Next' : 'Done') : 'Check'}
                </Button>
              )}
              <p role="status" className={run.result === 'correct' ? 'text-sm text-accent' : 'text-sm text-foreground'}>
                {run.result === 'correct' ? 'Correct.' : run.result === 'miss' ? `Not yet. ${run.mode === 'blank' ? current.word : current.translation}` : ''}
              </p>
              <p className="ms-auto text-xs tabular-nums text-soft">
                {`${run.index + 1} / ${run.items.length}`}
                {section ? ` · Score ${section.correct} of ${section.asked} · Streak ${section.streak}` : ''}
              </p>
            </div>
          </form>
        </StudyTray>
      ) : <StudyNote>{message}</StudyNote>}
    </>
  );
}
