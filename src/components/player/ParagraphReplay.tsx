'use client';

import { savedParagraphTranslation } from '@/lib/shared/sentence-translation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLatestRef } from '@/hooks/useLatestRef';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS, useTTSPlaybackProgress } from '@/contexts/TTSContext';
import { StudyNote, StudyRow } from '@/components/player/StudyMenu';
import { fetchVoicePreview, VoicePreviewRequestError } from '@/lib/client/api/tts';
import { playAudioClip } from '@/lib/client/tts/play-clip';
import {
  paragraphCanReplay,
  paragraphEndCrossed,
  paragraphSentences,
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
  const [targetSpeaking, setTargetSpeaking] = useState(false);
  const settingsRef = useLatestRef<TTSSegmentSettings | null>(playbackPlanPayload?.settings ?? null);
  const speedsRef = useLatestRef(languagePlaybackSpeeds);
  const fallbackSpeedRef = useLatestRef(audioPlayerSpeed);
  const skipRef = useLatestRef(skipToOrdinal);
  const pauseRef = useLatestRef(pause);
  const speakingRef = useLatestRef(onSpeakingChange);
  const layoutRef = useLatestRef(playbackSeekLayout);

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
    setTargetSpeaking(false);
    setActive(null);
    speakingRef.current(false);
    if (arm && stay) skipRef.current(arm.startOrdinal);
  };

  const speak = async (arm: Arm) => {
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
        await playAudioClip(blob, rate, controller.signal, audioRef);
      }
      if (armRef.current === arm) stop(arm, true);
    } catch (error) {
      if (controller.signal.aborted || armRef.current !== arm) return;
      setNote(error instanceof VoicePreviewRequestError ? error.message : 'The translation could not be spoken.');
      stop(arm, true);
    }
  };

  const followPlayback = useEffectEvent((playing: boolean, timeSec: number) => {
    const current = timeSec * 1000;
    const previous = previousRef.current;
    previousRef.current = current;
    const arm = armRef.current;
    if (!arm) return;
    const slots = layoutRef.current?.segments ?? [];
    if (phaseRef.current === 'target') {
      if (playing) stop(arm, false);
      return;
    }
    if (current - previous > 750 && !timeInsideParagraph(slots, arm.startOrdinal, arm.endOrdinal, current)) {
      stop(arm, false);
      return;
    }
    if (!paragraphEndCrossed(slots, arm.endOrdinal, previous, current)) return;
    phaseRef.current = 'target';
    setTargetSpeaking(true);
    speakingRef.current(true);
    pauseRef.current();
    void speak(arm);
  });

  useEffect(() => {
    followPlayback(isPlaying, playbackTimeSec);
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
    const text = savedParagraphTranslation(sentenceTranslations, documentId, target, sentences);
    if (!text || !paragraphCanReplay(slots, sentences)) return;
    const arm: Arm = {
      startOrdinal: sentences[0].ordinal,
      endOrdinal: sentences[sentences.length - 1].ordinal,
      target,
      text,
    };
    armRef.current = arm;
    phaseRef.current = 'source';
    setTargetSpeaking(false);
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
        const text = documentId ? savedParagraphTranslation(sentenceTranslations, documentId, target, sentences) : null;
        const speaking = active === target && targetSpeaking;
        return (
          <StudyRow
            key={target}
            label={speaking ? `Hearing ${label}` : `Paragraph, then ${label}`}
            hint={text ? undefined : `Save the ${label} translation of this paragraph first`}
            disabled={!ready || !text}
            pressed={active === target}
            onClick={() => start(target)}
          />
        );
      })}
      <StudyNote>{note}</StudyNote>
    </>
  );
}
