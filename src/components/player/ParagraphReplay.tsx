'use client';

import { useEffect, useRef, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS, useTTSPlaybackProgress } from '@/contexts/TTSContext';
import { Tooltip, cn } from '@/components/ui';
import { fetchVoicePreview, VoicePreviewRequestError } from '@/lib/client/api/tts';
import {
  paragraphCanReplay,
  paragraphEndCrossed,
  paragraphSentences,
  paragraphTranslationText,
  speakableChunks,
  timeInsideParagraph,
} from '@/lib/client/tts/paragraph-replay';
import { playbackLanguageLabel, playbackLanguageSpeed } from '@/lib/shared/language-playback-speed';
import { replayTargets } from '@/lib/shared/study-languages';
import type { TTSSegmentSettings } from '@openreader/tts/types';
import type { WordBankLanguage } from '@/lib/shared/word-bank';

const MAX_PREVIEW_CHUNKS = 4;

type Arm = {
  startOrdinal: number;
  endOrdinal: number;
  target: WordBankLanguage;
  text: string;
};

/**
 * Plays the current paragraph on the open timeline, then speaks the translation
 * saved for it on a separate clip. The clip never replaces the playback session.
 * When it ends, the cursor returns to the start of that same paragraph.
 */
export function ParagraphReplay({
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
  const { playbackSeekLayout, playbackTimeSec } = useTTSPlaybackProgress();
  const { audioPlayerSpeed, languagePlaybackSpeeds, sentenceTranslations, studyLanguages } = useConfig();
  const [active, setActive] = useState<WordBankLanguage | null>(null);
  const [note, setNote] = useState('');
  const armRef = useRef<Arm | null>(null);
  const phaseRef = useRef<'source' | 'target'>('source');
  const previousRef = useRef(playbackTimeSec * 1000);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const settingsRef = useRef<TTSSegmentSettings | null>(playbackPlanPayload?.settings ?? null);
  const speedsRef = useRef(languagePlaybackSpeeds);
  const fallbackSpeedRef = useRef(audioPlayerSpeed);
  const skipRef = useRef(skipToOrdinal);
  const pauseRef = useRef(pause);
  const speakingRef = useRef(onSpeakingChange);
  const layoutRef = useRef(playbackSeekLayout);
  settingsRef.current = playbackPlanPayload?.settings ?? null;
  speedsRef.current = languagePlaybackSpeeds;
  fallbackSpeedRef.current = audioPlayerSpeed;
  skipRef.current = skipToOrdinal;
  pauseRef.current = pause;
  speakingRef.current = onSpeakingChange;
  layoutRef.current = playbackSeekLayout;

  const releaseAudio = () => {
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
  };

  const stop = (arm: Arm | null, stay: boolean) => {
    releaseAudio();
    if (armRef.current !== arm) return;
    armRef.current = null;
    phaseRef.current = 'source';
    setActive(null);
    speakingRef.current(false);
    if (arm && stay) skipRef.current(arm.startOrdinal);
  };

  const speakRef = useRef<(arm: Arm) => Promise<void>>(async () => {});
  speakRef.current = async (arm) => {
    const settings = settingsRef.current;
    if (!settings) {
      stop(arm, true);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const rate = playbackLanguageSpeed(speedsRef.current, arm.target, fallbackSpeedRef.current);
    try {
      for (const chunk of speakableChunks(arm.text).slice(0, MAX_PREVIEW_CHUNKS)) {
        if (armRef.current !== arm || controller.signal.aborted) return;
        const blob = await fetchVoicePreview({ settings: { ...settings, language: arm.target }, text: chunk }, controller.signal);
        if (armRef.current !== arm || controller.signal.aborted) return;
        await playChunk(blob, rate, controller.signal, audioRef);
      }
      if (armRef.current === arm) stop(arm, true);
    } catch (error) {
      if (controller.signal.aborted || armRef.current !== arm) return;
      setNote(error instanceof VoicePreviewRequestError ? error.message : 'The translation could not be spoken.');
      stop(arm, true);
    }
  };

  useEffect(() => {
    const current = playbackTimeSec * 1000;
    const previous = previousRef.current;
    previousRef.current = current;
    const arm = armRef.current;
    if (!arm) return;
    const slots = layoutRef.current?.segments ?? [];
    if (phaseRef.current === 'target') {
      if (isPlaying) stop(arm, false);
      return;
    }
    if (current - previous > 750 && !timeInsideParagraph(slots, arm.startOrdinal, arm.endOrdinal, current)) {
      stop(arm, false);
      return;
    }
    if (!paragraphEndCrossed(slots, arm.endOrdinal, previous, current)) return;
    phaseRef.current = 'target';
    speakingRef.current(true);
    pauseRef.current();
    void speakRef.current(arm);
  }, [isPlaying, playbackTimeSec]);

  useEffect(() => () => {
    abortRef.current?.abort();
    audioRef.current?.pause();
  }, []);

  const targets = replayTargets(studyLanguages, resolvedLanguage);
  const sentences = paragraphSentences(playbackSegments, currentSentenceOrdinal ?? -1);
  const slots = playbackSeekLayout?.segments ?? [];
  const ready = Boolean(documentId) && paragraphCanReplay(slots, sentences);

  const start = (target: WordBankLanguage) => {
    const current = armRef.current;
    if (current?.target === target) {
      stop(current, phaseRef.current === 'target');
      return;
    }
    if (current) stop(current, false);
    if (!documentId) return;
    const text = paragraphTranslationText(sentences, sentenceTranslations, documentId, target);
    if (!text || !paragraphCanReplay(slots, sentences)) return;
    const arm: Arm = {
      startOrdinal: sentences[0].ordinal,
      endOrdinal: sentences[sentences.length - 1].ordinal,
      target,
      text,
    };
    armRef.current = arm;
    phaseRef.current = 'source';
    setActive(target);
    setNote('');
    skipToOrdinal(arm.startOrdinal);
    if (!isPlaying) togglePlay();
  };

  if (targets.length === 0) return null;
  return (
    <>
      {targets.map((target) => {
        const label = playbackLanguageLabel(target) ?? target;
        const text = documentId ? paragraphTranslationText(sentences, sentenceTranslations, documentId, target) : null;
        const speaking = active === target && phaseRef.current === 'target';
        return (
          <Tooltip
            key={target}
            label={text ? `Play this paragraph, then hear it in ${label}, and stay on it` : `Save a ${label} translation for this paragraph first`}
            side="top"
          >
            <button
              type="button"
              disabled={!ready || !text}
              aria-pressed={active === target}
              className={cn(
                'inline-flex items-center px-1.5 py-0.5 text-xs sm:px-2 sm:py-1 sm:text-sm disabled:opacity-40',
                active === target ? 'text-accent' : 'text-soft',
              )}
              onClick={() => start(target)}
            >
              {speaking ? `Hearing ${label}` : `Then ${label}`}
            </button>
          </Tooltip>
        );
      })}
      {note ? <span role="status" className="sr-only">{note}</span> : null}
    </>
  );
}

function playChunk(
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
