export type WordCue = {
  sentenceStartSec: number;
  sentenceEndSec: number;
  wordStartSec: number;
  wordEndSec: number;
};

/**
 * Play one word of a generated sentence, then the sentence from its start.
 * Times are on the document timeline. A word that already fills the sentence
 * is not a separate cue.
 */
export function wordThenSentenceCue(
  sentenceStartSec: number,
  sentenceDurationSec: number,
  words: readonly { startSec: number; endSec: number }[],
  wordIndex: number,
): WordCue | null {
  if (!Number.isFinite(sentenceStartSec) || !(sentenceDurationSec > 0.2)) return null;
  const word = words[wordIndex];
  if (!word || !(word.endSec > word.startSec + 0.05)) return null;
  if (word.startSec < -0.05 || word.endSec > sentenceDurationSec + 0.2) return null;
  const wordEndSec = sentenceStartSec + word.endSec;
  const sentenceEndSec = sentenceStartSec + sentenceDurationSec;
  if (wordEndSec >= sentenceEndSec - 0.05) return null;
  return {
    sentenceStartSec,
    sentenceEndSec,
    wordStartSec: sentenceStartSec + Math.max(0, word.startSec),
    wordEndSec,
  };
}

/** What to do with the cue at this document time. `start` means playback landed on the word. */
export function wordCueStep(
  cue: WordCue,
  timeSec: number,
  started: boolean,
  elapsedMs: number,
): 'wait' | 'start' | 'replay' | 'cancel' {
  if (!Number.isFinite(timeSec) || timeSec < cue.sentenceStartSec - 0.35 || timeSec > cue.sentenceEndSec + 0.35) return 'cancel';
  if (!started) {
    if (elapsedMs > 4000) return 'cancel';
    if (timeSec >= cue.wordStartSec - 0.25 && timeSec < cue.wordEndSec) return 'start';
    return 'wait';
  }
  if (timeSec + 0.08 >= cue.wordEndSec) return 'replay';
  return 'wait';
}
