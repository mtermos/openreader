'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { fetchVoicePreview } from '@/lib/client/api/tts';
import { paragraphSentences, speakableChunks } from '@/lib/client/tts/paragraph-replay';
import { bilingualLines, columnIsSpeaking, type SpokenSide } from '@/lib/shared/bilingual-columns';
import { playbackLanguageLabel, playbackLanguageSpeed } from '@/lib/shared/language-playback-speed';
import { readerLanguageIsArabic } from '@/lib/shared/reader-languages';
import { replayTargets } from '@/lib/shared/study-languages';
import type { TTSSegmentSettings } from '@openreader/tts/types';
import { cn } from '@/components/ui';

/**
 * The current paragraph in two columns. Highlighting stays on the column that
 * is speaking. A click speaks that column instead, on the open timeline for
 * the source and on a separate clip for the translation.
 */
export function BilingualColumns({
  documentId,
  onSpeakingChange,
}: {
  documentId: string | null;
  onSpeakingChange: (speaking: boolean) => void;
}) {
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
  const settingsRef = useRef<TTSSegmentSettings | null>(playbackPlanPayload?.settings ?? null);
  const speakingRef = useRef(onSpeakingChange);
  settingsRef.current = playbackPlanPayload?.settings ?? null;
  speakingRef.current = onSpeakingChange;
  const shownTarget = targets.includes(target) ? target : targets[0];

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

  useEffect(() => {
    if (armRef.current !== 'target' || !isPlaying) return;
    armRef.current = 'source';
    stopClip();
    setSpoken('source');
  }, [isPlaying]);

  useEffect(() => () => {
    abortRef.current?.abort();
    audioRef.current?.pause();
    speakingRef.current(false);
  }, []);

  const sentences = paragraphSentences(playbackSegments, currentSentenceOrdinal ?? -1);
  const lines = documentId && shownTarget ? bilingualLines(sentences, sentenceTranslations, documentId, shownTarget) : [];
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

  if (!shownTarget) {
    return <p className="px-3 py-2 text-xs text-soft">Choose a target language in the word bank.</p>;
  }
  if (lines.length === 0) {
    return <p className="px-3 py-2 text-xs text-soft">Open a sentence to see it beside its translation.</p>;
  }
  const sourceDir = readerLanguageIsArabic(resolvedLanguage) ? 'rtl' : 'ltr';
  const targetDir = readerLanguageIsArabic(shownTarget) ? 'rtl' : 'ltr';
  return (
    <div className="grid grid-cols-2 gap-2 border-b border-line-soft px-3 py-2 text-sm">
      <Column
        title="Source"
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
        title={playbackLanguageLabel(shownTarget) ?? shownTarget}
        dir={targetDir}
        pressed={spoken === 'target'}
        extra={targets.length > 1 ? (
          <select
            aria-label="Translation language"
            className="bg-transparent text-xs text-soft"
            value={shownTarget}
            onChange={(event) => setTarget(event.target.value as typeof shownTarget)}
          >
            {targets.map((language) => (
              <option key={language} value={language}>{playbackLanguageLabel(language) ?? language}</option>
            ))}
          </select>
        ) : null}
      >
        {lines.map((line) => (
          <LineButton
            key={line.ordinal}
            dir={targetDir}
            disabled={!line.translation}
            speaking={columnIsSpeaking(spoken, 'target', line.ordinal, activeOrdinal)}
            onClick={() => line.translation && speakTarget(line.ordinal, line.translation)}
          >
            {line.translation ?? 'No translation saved'}
          </LineButton>
        ))}
      </Column>
    </div>
  );
}

function Column({
  title,
  dir,
  pressed,
  extra,
  onTitle,
  children,
}: {
  title: string;
  dir: 'ltr' | 'rtl';
  pressed: boolean;
  extra?: ReactNode;
  onTitle?: () => void;
  children: ReactNode;
}) {
  return (
    <div dir={dir} className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <button type="button" className={cn('text-xs', pressed ? 'text-accent' : 'text-soft')} aria-pressed={pressed} onClick={onTitle}>{title}</button>
        {extra}
      </div>
      <div className="max-h-36 space-y-1 overflow-y-auto">{children}</div>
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
        'block w-full rounded-md px-2 py-1 text-start disabled:opacity-50',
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
    await playBlob(blob, rate, signal, audioRef);
  }
}

function playBlob(
  blob: Blob,
  rate: number,
  signal: AbortSignal,
  audioRef: { current: HTMLAudioElement | null },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.playbackRate = rate;
    audioRef.current = audio;
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      if (audioRef.current === audio) audioRef.current = null;
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => {
      audio.pause();
      finish(new DOMException('aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    audio.onended = () => {
      signal.removeEventListener('abort', onAbort);
      finish();
    };
    audio.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      finish(new Error('playback'));
    };
    void audio.play().catch((error) => {
      signal.removeEventListener('abort', onAbort);
      finish(error);
    });
  });
}
