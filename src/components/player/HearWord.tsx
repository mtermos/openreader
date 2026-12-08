'use client';

import { useEffect, useRef } from 'react';
import { useTTS, useTTSHighlight, useTTSPlaybackProgress } from '@/contexts/TTSContext';
import { wordCueStep, wordThenSentenceCue, type WordCue } from '@/lib/client/tts/word-then-sentence';
import { Tooltip } from '@/components/ui';

/**
 * Plays the current word from the sentence's cached audio, then the sentence
 * from the start. The seek stays on the open playback timeline.
 */
export function HearWord() {
  const { currentSentenceOrdinal, isPlaying, playbackPhase, seekPlaybackTo, togglePlay } = useTTS();
  const { playbackSeekLayout, playbackTimeSec } = useTTSPlaybackProgress();
  const { currentSentenceAlignment, currentWordIndex } = useTTSHighlight();
  const cueRef = useRef<{ cue: WordCue; started: boolean; at: number } | null>(null);

  useEffect(() => {
    const held = cueRef.current;
    if (!held) return;
    const step = wordCueStep(held.cue, playbackTimeSec, held.started, performance.now() - held.at);
    if (step === 'start') {
      held.started = true;
      return;
    }
    if (step === 'cancel') {
      cueRef.current = null;
      return;
    }
    if (step === 'replay') {
      const start = held.cue.sentenceStartSec;
      cueRef.current = null;
      seekPlaybackTo(start);
    }
  }, [playbackTimeSec, seekPlaybackTo]);

  const slot = playbackSeekLayout?.segments.find((segment) => segment.ordinal === currentSentenceOrdinal);
  const words = currentSentenceAlignment?.words?.length
    ? currentSentenceAlignment.words
    : slot?.alignment?.words ?? [];
  const cue = slot?.generated
    ? wordThenSentenceCue(slot.startMs / 1000, slot.durationMs / 1000, words, currentWordIndex ?? 0)
    : null;
  const canHear = Boolean(cue) && playbackPhase !== 'idle' && playbackPhase !== 'planning' && playbackPhase !== 'failed';

  const hear = () => {
    if (!cue) return;
    cueRef.current = { cue, started: false, at: performance.now() };
    seekPlaybackTo(cue.wordStartSec);
    if (!isPlaying) togglePlay();
  };

  return (
    <Tooltip label="Play this word, then the sentence, in the voice already reading it" side="top">
      <button
        type="button"
        className="inline-flex items-center px-1.5 py-0.5 text-xs text-soft disabled:opacity-40 sm:px-2 sm:py-1 sm:text-sm"
        disabled={!canHear}
        onClick={hear}
      >
        Hear word
      </button>
    </Tooltip>
  );
}
