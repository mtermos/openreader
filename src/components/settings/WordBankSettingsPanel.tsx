'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useConfig } from '@/contexts/ConfigContext';
import { DownloadIcon, PlayIcon, SearchIcon, TrashIcon, UploadIcon } from '@/components/icons/Icons';
import {
  Badge,
  Button,
  IconButton,
  Input,
  MenuActionItem,
  MenuItemsSurface,
  MenuRoot,
  MenuTransition,
  MenuTrigger,
  SearchField,
  Section,
  SegmentedControl,
  SettingRow,
  Switch,
  Tooltip,
  cn,
} from '@/components/ui';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import {
  ankiDeckText,
  clozeWorksheet,
  filterWordBank,
  importWordList,
  nextWordKnowledge,
  normalizeWordBank,
  wordBankText,
  wordPlacePath,
  WORD_BANK_LIMIT,
  type WordBankEntry,
  type WordBankLanguage,
  type WordKnowledge,
} from '@/lib/shared/word-bank';
import { LISTENING_GOAL_MINUTES, listeningGoalProgress, setListeningGoalMinutes } from '@/lib/shared/listening-goal';
import { studyPairs } from '@/lib/shared/study-text';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { normalizeStudyLanguages, pairEntries } from '@/lib/shared/study-languages';
import { WordReview } from './WordReview';

const KNOWLEDGE_LABEL: Record<WordKnowledge, string> = { new: 'New', learning: 'Learning', mastered: 'Mastered' };
const KNOWLEDGE_FILTERS: Array<{ value: WordKnowledge | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'learning', label: 'Learning' },
  { value: 'mastered', label: 'Mastered' },
];
/** A word list is small. Anything larger is a book, not a list. */
const IMPORT_MAX_BYTES = 512 * 1024;

function languageLabel(value: WordBankLanguage): string {
  return READER_LANGUAGES.find((language) => language.value === value)?.label ?? value;
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Saved words live in the account preferences, so they follow the reader
 * between devices and are included in the account data export.
 */
export function WordBankSettingsPanel() {
  const { listeningGoal, studyLanguages, wordBank, updateConfigKey } = useConfig();
  const { text } = useInterfaceLanguage();
  const pairWords = pairEntries(wordBank, studyLanguages);
  const [query, setQuery] = useState('');
  const [knowledgeFilter, setKnowledgeFilter] = useState<WordKnowledge | 'all'>('all');
  const shownWords = filterWordBank(pairWords, query, knowledgeFilter);
  const [word, setWord] = useState('');
  const [translation, setTranslation] = useState('');
  const [sentence, setSentence] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<WordBankLanguage>(studyLanguages.targets[0] ?? 'en');
  const [message, setMessage] = useState('');
  const importRef = useRef<HTMLInputElement>(null);
  const newWordTarget = studyLanguages.targets.includes(targetLanguage) ? targetLanguage : studyLanguages.targets[0] ?? 'en';
  const goalProgress = listeningGoalProgress(listeningGoal);

  const save = (entries: WordBankEntry[], done = '') => {
    void updateConfigKey('wordBank', normalizeWordBank(entries))
      .then(() => setMessage(done))
      .catch(() => setMessage('Could not save the word bank.'));
  };

  const saveLanguages = (next: { source: string; targets: readonly string[] }) => {
    void updateConfigKey('studyLanguages', normalizeStudyLanguages(next)).catch(() => {
      setMessage('Could not save these languages.');
    });
  };

  const addWord = () => {
    const entry = {
      id: crypto.randomUUID(),
      sourceLanguage: studyLanguages.source,
      targetLanguage: newWordTarget,
      word,
      translation,
      sentence,
      score: 0,
      reviewOn: null,
      knowledge: 'new',
    };
    const next = normalizeWordBank([entry, ...wordBank]);
    if (!next.some((item) => item.id === entry.id)) {
      setMessage(wordBank.length >= WORD_BANK_LIMIT
        ? `The bank holds ${WORD_BANK_LIMIT} words. Remove one first.`
        : 'Enter the word and its translation.');
      return;
    }
    setWord('');
    setTranslation('');
    setSentence('');
    save(next, `Saved “${entry.word.trim()}”.`);
  };

  const importFile = async (file: File) => {
    if (file.size > IMPORT_MAX_BYTES) {
      setMessage('That file is too large to be a word list.');
      return;
    }
    const pairs = studyPairs(await file.text());
    if (!pairs) {
      setMessage('No word list found. Use one “word - translation” per line, or the downloaded tab file.');
      return;
    }
    const result = importWordList(wordBank, pairs, studyLanguages.source, newWordTarget, () => crypto.randomUUID());
    if (result.added === 0) {
      setMessage('Every word in that file is already saved.');
      return;
    }
    save(result.entries, `Added ${result.added} ${result.added === 1 ? 'word' : 'words'}${result.skipped > 0 ? `, skipped ${result.skipped} already saved or over the limit` : ''}.`);
  };

  return (
    <div className="space-y-5">
      <WordReview />

      <Section
        title="Languages"
        variant="group"
        footer="Hover, saved words, quizzes, and paragraph replay follow this pair. Saved words stay on this account and are included when you export your data."
      >
        <SettingRow label="Book language" description="The language you read and listen to." controlClassName="">
          <SegmentedControl
            ariaLabel="Source language"
            className="grid-flow-col"
            value={studyLanguages.source}
            options={READER_LANGUAGES.map((language) => ({ value: language.value, label: language.label }))}
            onChange={(source) => saveLanguages({ source, targets: studyLanguages.targets })}
          />
        </SettingRow>
        <SettingRow label="Languages you know" description="Translations are saved in these." controlClassName="">
          <div className="flex items-center gap-4" role="group" aria-label="Target languages">
            {READER_LANGUAGES.filter((language) => language.value !== studyLanguages.source).map((language) => {
              const checked = studyLanguages.targets.includes(language.value);
              const id = `study-target-${language.value}`;
              return (
                <div key={language.value} className="flex items-center gap-2">
                  <span id={id} className="text-xs text-foreground">{language.label}</span>
                  <Switch
                    size="sm"
                    checked={checked}
                    ariaLabelledBy={id}
                    // One target always stays, so the last switch cannot be turned off.
                    disabled={checked && studyLanguages.targets.length === 1}
                    onChange={(on) => saveLanguages({
                      source: studyLanguages.source,
                      targets: on
                        ? [...studyLanguages.targets, language.value]
                        : studyLanguages.targets.filter((target) => target !== language.value),
                    })}
                  />
                </div>
              );
            })}
          </div>
        </SettingRow>
      </Section>

      <Section title="Daily listening goal" variant="group">
        <SettingRow
          label="Minutes a day"
          description="Counts the time the player actually runs. The library shows today’s progress."
          meta={goalProgress ? `${goalProgress.heardMinutes} of ${goalProgress.goalMinutes} min today${goalProgress.met ? ' · goal met' : ''}` : undefined}
          controlClassName=""
        >
          <SegmentedControl
            ariaLabel="Daily listening goal"
            className="grid-flow-col"
            value={String(listeningGoal.minutes)}
            options={LISTENING_GOAL_MINUTES.map((minutes) => ({ value: String(minutes), label: minutes === 0 ? 'Off' : `${minutes}` }))}
            onChange={(minutes) => {
              void updateConfigKey('listeningGoal', setListeningGoalMinutes(listeningGoal, Number(minutes))).catch(() => {
                setMessage('Could not save the listening goal.');
              });
            }}
          />
        </SettingRow>
      </Section>

      <Section
        title="Add a word"
        variant="group"
        action={(
          <Button size="xs" variant="ghost" onClick={() => importRef.current?.click()}>
            <UploadIcon className="me-1 h-3.5 w-3.5" />
            Import a list
          </Button>
        )}
      >
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            addWord();
          }}
        >
          <label className="block text-xs text-soft">
            <span className="mb-1 block">{`Word (${languageLabel(studyLanguages.source)})`}</span>
            <Input value={word} maxLength={80} onChange={(event) => setWord(event.target.value)} required />
          </label>
          <label className="block text-xs text-soft">
            <span className="mb-1 block">{`Translation (${languageLabel(newWordTarget)})`}</span>
            <Input value={translation} maxLength={120} onChange={(event) => setTranslation(event.target.value)} required />
          </label>
          <label className="block text-xs text-soft sm:col-span-2">
            <span className="mb-1 block">Sentence (optional)</span>
            <Input value={sentence} maxLength={400} onChange={(event) => setSentence(event.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" variant="primary">Save word</Button>
            {studyLanguages.targets.length > 1 ? (
              <SegmentedControl
                ariaLabel="Target language"
                className="grid-flow-col"
                value={newWordTarget}
                options={studyLanguages.targets.map((target) => ({ value: target, label: languageLabel(target) }))}
                onChange={setTargetLanguage}
              />
            ) : null}
            {message ? <p role="status" className="text-sm text-soft">{message}</p> : null}
          </div>
          <input
            ref={importRef}
            type="file"
            accept=".txt,.tsv,.md,text/plain"
            className="hidden"
            aria-label="Word list file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importFile(file).catch(() => setMessage('Could not read that file.'));
            }}
          />
        </form>
      </Section>

      <section className="space-y-2" aria-label="Saved words">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-faint">Saved words</h3>
          <span className="text-[11px] tabular-nums text-faint">{`${pairWords.length} / ${WORD_BANK_LIMIT}`}</span>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <SearchField
              className="w-40"
              icon={<SearchIcon className="h-3.5 w-3.5" />}
              aria-label="Search saved words"
              placeholder={text('search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <SegmentedControl
              ariaLabel="Filter by knowledge"
              className="grid-flow-col"
              value={knowledgeFilter}
              options={KNOWLEDGE_FILTERS}
              onChange={setKnowledgeFilter}
            />
            <MenuRoot as="div" className="relative">
              <MenuTrigger
                as={Button}
                size="sm"
                disabled={wordBank.length === 0}
                aria-label="Download saved words"
              >
                <DownloadIcon className="me-1 h-3.5 w-3.5" />
                Download
              </MenuTrigger>
              <MenuTransition>
                <MenuItemsSurface anchor="bottom end" className="z-50 mt-1 min-w-56 focus:outline-hidden">
                  <MenuActionItem onClick={() => downloadText('word-bank.txt', wordBankText(wordBank))}>
                    Word, translation, and sentence
                  </MenuActionItem>
                  <MenuActionItem disabled={pairWords.length === 0} onClick={() => downloadText('cloze-sheet.txt', clozeWorksheet(pairWords))}>
                    {text('clozeSheet')}
                  </MenuActionItem>
                  <MenuActionItem onClick={() => downloadText('word-bank-anki.txt', ankiDeckText(wordBank))}>
                    Anki deck
                  </MenuActionItem>
                </MenuItemsSurface>
              </MenuTransition>
            </MenuRoot>
          </div>
        </div>
        {shownWords.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-soft">
            {pairWords.length === 0
              ? `No saved words from ${languageLabel(studyLanguages.source)} yet.`
              : 'No saved word matches.'}
          </p>
        ) : (
          <ul className="divide-y divide-line-soft rounded-lg border border-line-soft bg-surface-solid">
            {shownWords.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground">
                    <span className="font-medium">{entry.word}</span>
                    <span className="mx-1.5 text-faint">→</span>
                    <span>{entry.translation}</span>
                    <span className="ms-2 text-[10px] font-semibold uppercase tracking-wide text-faint">{entry.targetLanguage}</span>
                  </p>
                  {entry.sentence ? <p className="mt-0.5 truncate text-xs text-soft">{entry.sentence}</p> : null}
                  {entry.reviewOn ? <p className="mt-0.5 text-[11px] text-faint">{`Review ${entry.reviewOn} · score ${entry.score}`}</p> : null}
                </div>
                <Tooltip label="Change how well you know this word" side="top">
                  <button
                    type="button"
                    aria-label={`${entry.word}: ${KNOWLEDGE_LABEL[entry.knowledge]}. Change`}
                    className="shrink-0 rounded focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
                    onClick={() => save(wordBank.map((item) => item.id === entry.id ? { ...item, knowledge: nextWordKnowledge(item.knowledge) } : item))}
                  >
                    <Badge
                      tone={entry.knowledge === 'mastered' ? 'accent' : entry.knowledge === 'learning' ? 'foreground' : 'muted'}
                      className={cn('cursor-pointer', entry.knowledge === 'learning' && 'ring-1 ring-inset ring-line')}
                    >
                      {KNOWLEDGE_LABEL[entry.knowledge]}
                    </Badge>
                  </button>
                </Tooltip>
                {entry.place ? (
                  <Tooltip label="Open the book at this sentence and play it" side="top">
                    <Link
                      href={wordPlacePath(entry.place)}
                      aria-label={`Play the sentence for ${entry.word}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-soft hover:bg-accent-wash hover:text-accent"
                    >
                      <PlayIcon className="h-4 w-4" />
                    </Link>
                  </Tooltip>
                ) : null}
                <IconButton
                  size="sm"
                  aria-label={`Remove ${entry.word}`}
                  onClick={() => save(wordBank.filter((item) => item.id !== entry.id))}
                >
                  <TrashIcon className="h-4 w-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
