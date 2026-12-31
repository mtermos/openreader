'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useSplitReading } from '@/contexts/SplitReadingContext';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { useLatestRef } from '@/hooks/useLatestRef';
import { fetchVoicePreview } from '@/lib/client/api/tts';
import { speakableChunks } from '@/lib/client/tts/paragraph-replay';
import { playAudioClip } from '@/lib/client/tts/play-clip';
import { playbackLanguageSpeed } from '@/lib/shared/language-playback-speed';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** A translated sentence is a few previews long at most. */
const CHUNKS_MAX = 4;

/**
 * Speaks a translated sentence on a clip beside the document's timeline.
 * Narration pauses for it, and starting narration again stops it.
 */
export function useTranslationClip(target: TranslationLanguage) {
  const { isPlaying, pause, playbackPlanPayload } = useTTS();
  const { audioPlayerSpeed, languagePlaybackSpeeds } = useConfig();
  const { setSpeaking } = useSplitReading();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const latest = useLatestRef({
    settings: playbackPlanPayload?.settings ?? null,
    rate: playbackLanguageSpeed(languagePlaybackSpeeds, target, audioPlayerSpeed),
  });

  const stop = useCallback(() => {
    if (!controllerRef.current) return;
    controllerRef.current.abort();
    controllerRef.current = null;
    setSpeaking(false);
  }, [setSpeaking]);

  const speak = useCallback((text: string) => {
    const { settings, rate } = latest.current;
    if (!settings) return;
    stop();
    pause();
    const controller = new AbortController();
    controllerRef.current = controller;
    setSpeaking(true);
    void (async () => {
      for (const chunk of speakableChunks(text).slice(0, CHUNKS_MAX)) {
        const blob = await fetchVoicePreview({ settings: { ...settings, language: target }, text: chunk }, controller.signal);
        if (controller.signal.aborted) return;
        await playAudioClip(blob, rate, controller.signal, audioRef);
      }
    })().catch(() => undefined).finally(() => {
      if (controllerRef.current === controller) stop();
    });
  }, [latest, pause, setSpeaking, stop, target]);

  useEffect(() => {
    if (isPlaying) stop();
  }, [isPlaying, stop]);
  useEffect(() => stop, [stop]);
  return { speak, stop };
}
