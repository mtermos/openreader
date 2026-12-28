'use client';

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useLatestRef } from '@/hooks/useLatestRef';
import { useTTS } from '@/contexts/TTSContext';
import { fetchVoicePreview } from '@/lib/client/api/tts';
import { cachedTranslation, fetchTranslation, translatorDownloadNote } from '@/lib/client/api/translate';
import { playAudioClip } from '@/lib/client/tts/play-clip';
import { paragraphSentences, speakableChunks } from '@/lib/client/tts/paragraph-replay';
import {
  bilingualLines,
  columnIsSpeaking,
  linesToTranslate,
  withSuggestedTranslations,
  type SpokenSide,
} from '@/lib/shared/bilingual-columns';
import { playbackLanguageLabel, playbackLanguageSpeed } from '@/lib/shared/language-playback-speed';
import { offerReaderLanguage, readerLanguageIsArabic } from '@/lib/shared/reader-languages';
import { replayTargets } from '@/lib/shared/study-languages';
import type { TTSSegmentSettings } from '@openreader/tts/types';
import { SegmentedControl, cn } from '@/components/ui';
import { StudyTray } from '@/components/player/StudyMenu';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

/**
 * The current paragraph in two columns. Highlighting stays on the column that
 * is speaking. A click speaks that column instead, on the open timeline for
 * the source and on a separate clip for the translation.
 */
export function BilingualColumns({
  documentId,
  onClose,
  onSpeakingChange,
}: {
  documentId: string | null;
  onClose: () => void;
  onSpeakingChange: (speaking: boolean) => void;
}) {
  const { text: menuText } = useInterfaceLanguage();
  const {
    currentSentenceOrdinal,
    isPlaying,
    pause,
    playbackPlanPayload,
    playbackSegments,
    resolvedLanguage,
    skipToOrdinal,
    togglePlay,
  } = useTTS();
  const { audioPlayerSpeed, languagePlaybackSpeeds, sentenceTranslations, studyLanguages } = useConfig();
  const targets = replayTargets(studyLanguages, resolvedLanguage);
  const [target, setTarget] = useState(targets[0] ?? 'en');
  const [spoken, setSpoken] = useState<SpokenSide>('source');
  const [targetOrdinal, setTargetOrdinal] = useState<number | null>(null);
  const armRef = useRef<'source' | 'target'>('source');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const settingsRef = useLatestRef<TTSSegmentSettings | null>(playbackPlanPayload?.settings ?? null);
  const speakingRef = useLatestRef(onSpeakingChange);
  const shownTarget = targets.includes(target) ? target : targets[0];
  const bookLanguage = offerReaderLanguage(resolvedLanguage);
  const source = bookLanguage === 'en' || bookLanguage === 'fr' || bookLanguage === 'ar' ? bookLanguage : null;
  // Bumped when a translation arrives; the answers themselves live in the translator's page cache.
  const [, setTranslated] = useState(0);
  const [translateNote, setTranslateNote] = useState('');

  const stopClip = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    const audio = audioRef.current;
    audioRef.current = null;
    if (!audio) return;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    speakingRef.current(false);
  };

  const returnToSource = useEffectEvent(() => {
    if (armRef.current !== 'target') return;
    armRef.current = 'source';
    stopClip();
    setSpoken('source');
  });
  useEffect(() => {
    if (isPlaying) returnToSource();
  }, [isPlaying]);

  useEffect(() => () => {
    abortRef.current?.abort();
    audioRef.current?.pause();
    speakingRef.current(false);
  }, [speakingRef]);

  const sentences = paragraphSentences(playbackSegments, currentSentenceOrdinal ?? -1);
  const savedLines = documentId && shownTarget ? bilingualLines(sentences, sentenceTranslations, documentId, shownTarget) : [];
  const lines = source && shownTarget
    ? withSuggestedTranslations(savedLines, (text) => cachedTranslation({ text, source, target: shownTarget }))
    : savedLines;
  // Keyed on the passage's saved lines, so an arriving translation does not restart the loop.
  const untranslated = source && shownTarget && source !== shownTarget ? linesToTranslate(savedLines) : [];
  const untranslatedKey = untranslated.join('\u0000');

  // Sentences without a saved translation are translated in order. Moving to
  // another passage or language cancels what is left.
  useEffect(() => {
    if (!untranslatedKey || !source || !shownTarget || source === shownTarget) return;
    const controller = new AbortController();
    void (async () => {
      for (const text of untranslatedKey.split('\u0000')) {
        const answer = await fetchTranslation({ text, source, target: shownTarget }, controller.signal);
        if (controller.signal.aborted) return;
        if (answer.kind === 'downloading') {
          setTranslateNote(translatorDownloadNote(answer));
          return;
        }
        setTranslateNote('');
        if (answer.kind === 'translated') setTranslated((count) => count + 1);
      }
    })().catch(() => undefined);
    return () => controller.abort();
  }, [shownTarget, source, untranslatedKey]);
  const activeOrdinal = spoken === 'source' ? currentSentenceOrdinal : targetOrdinal;

  const speakSource = (ordinal: number) => {
    armRef.current = 'source';
    stopClip();
    setSpoken('source');
    setTargetOrdinal(null);
    skipToOrdinal(ordinal);
    if (!isPlaying) togglePlay();
  };

  const speakTarget = (ordinal: number, text: string) => {
    const settings = settingsRef.current;
    if (!settings || !shownTarget) return;
    armRef.current = 'target';
    stopClip();
    setSpoken('target');
    setTargetOrdinal(ordinal);
    pause();
    const controller = new AbortController();
    abortRef.current = controller;
    speakingRef.current(true);
    const rate = playbackLanguageSpeed(languagePlaybackSpeeds, shownTarget, audioPlayerSpeed);
    void speakClip(text, { ...settings, language: shownTarget }, rate, controller.signal, audioRef).then(() => {
      if (armRef.current === 'target') speakingRef.current(false);
    }).catch(() => {
      if (controller.signal.aborted || armRef.current !== 'target') return;
      speakingRef.current(false);
    });
  };

  const sourceDir = readerLanguageIsArabic(resolvedLanguage) ? 'rtl' : 'ltr';
  const targetDir = shownTarget && readerLanguageIsArabic(shownTarget) ? 'rtl' : 'ltr';
  const empty = !shownTarget
    ? 'Choose a target language in Settings → Word bank.'
    : lines.length === 0 ? 'Play a sentence to see it beside its translation.' : null;
  return (
    <StudyTray
      label={menuText('sideBySide')}
      closeLabel={`${menuText('close')}: ${menuText('sideBySide')}`}
      onClose={onClose}
      action={shownTarget && targets.length > 1 ? (
        <SegmentedControl
          ariaLabel="Translation language"
          className="grid-flow-col"
          value={shownTarget}
          options={targets.map((language) => ({ value: language, label: playbackLanguageLabel(language) ?? language }))}
          onChange={setTarget}
        />
      ) : undefined}
    >
      {empty ? <p className="text-sm text-soft">{empty}</p> : (
        <div className="grid grid-cols-2 gap-3 text-sm">
          <Column
            title={playbackLanguageLabel(resolvedLanguage) ?? 'Book'}
            dir={sourceDir}
            pressed={spoken === 'source'}
            onTitle={() => speakSource(activeOrdinal ?? lines[0].ordinal)}
          >
            {lines.map((line) => (
              <LineButton
                key={line.ordinal}
                dir={sourceDir}
                speaking={columnIsSpeaking(spoken, 'source', line.ordinal, activeOrdinal)}
                onClick={() => speakSource(line.ordinal)}
              >
                {line.source}
              </LineButton>
            ))}
          </Column>
          <Column
            title={playbackLanguageLabel(shownTarget) ?? shownTarget ?? ''}
            dir={targetDir}
            pressed={spoken === 'target'}
          >
            {lines.map((line) => (
              <LineButton
                key={line.ordinal}
                dir={targetDir}
                disabled={!line.translation}
                speaking={columnIsSpeaking(spoken, 'target', line.ordinal, activeOrdinal)}
                onClick={() => line.translation && speakTarget(line.ordinal, line.translation)}
              >
                {line.translation ?? (translateNote || (untranslated.includes(line.source.trim()) ? 'Translating…' : 'No translation saved'))}
              </LineButton>
            ))}
          </Column>
        </div>
      )}
    </StudyTray>
  );
}

function Column({
  title,
  dir,
  pressed,
  onTitle,
  children,
}: {
  title: string;
  dir: 'ltr' | 'rtl';
  pressed: boolean;
  onTitle?: () => void;
  children: ReactNode;
}) {
  return (
    <div dir={dir} className="min-w-0">
      <button
        type="button"
        disabled={!onTitle}
        aria-pressed={pressed}
        className={cn('mb-1 px-2 text-xs font-medium', pressed ? 'text-accent' : 'text-soft')}
        onClick={onTitle}
      >
        {title}
      </button>
      <div className="max-h-36 space-y-0.5 overflow-y-auto">{children}</div>
    </div>
  );
}

function LineButton({
  dir,
  speaking,
  disabled,
  onClick,
  children,
}: {
  dir: 'ltr' | 'rtl';
  speaking: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      dir={dir}
      disabled={disabled}
      className={cn(
        'block w-full rounded-md px-2 py-1 text-start hover:bg-accent-wash disabled:pointer-events-none disabled:text-faint',
        speaking ? 'bg-accent-wash text-foreground' : 'text-soft',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

async function speakClip(
  text: string,
  settings: TTSSegmentSettings,
  rate: number,
  signal: AbortSignal,
  audioRef: { current: HTMLAudioElement | null },
) {
  for (const chunk of speakableChunks(text).slice(0, 4)) {
    if (signal.aborted) return;
    const blob = await fetchVoicePreview({ settings, text: chunk }, signal);
    if (signal.aborted) return;
    await playAudioClip(blob, rate, signal, audioRef);
  }
}
