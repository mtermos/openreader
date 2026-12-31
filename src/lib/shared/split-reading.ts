import { planParagraphs } from '@openreader/tts/paragraphs';
import { sentenceSpans } from '@openreader/tts/sentences';
import type { TTSSegmentLocator } from '@openreader/tts/types';

/**
 * The split reading view's model: the open book's plan as paragraphs of
 * sentence pairs. A pair is what lights up together, one or more sentences of
 * the book and their translation.
 */

/** A stretch of one plan segment's text. */
export type SplitPart = { ordinal: number; start: number; end: number };

export type SplitPair = {
  /** The sentence's place in the book. A sentence cut by the plan has a part in each segment. */
  parts: SplitPart[];
  source: string;
  /** Null until the translator has answered. */
  translation: string | null;
};

type SplitSegment = { ordinal: number; text: string; ownerLocator: TTSSegmentLocator | null };

export type SplitParagraph = { segments: SplitSegment[]; chars: number };

/** Text without letters (a scene break, a number) is shown as it is, as in a translated copy. */
export function needsTranslation(text: string): boolean {
  return /\p{L}/u.test(text);
}

/** The sentences of consecutive segments of one paragraph, joined where the plan cut one. */
function sentencePairs(segments: readonly SplitSegment[]): SplitPair[] {
  let text = '';
  const placed = segments.map((segment) => {
    if (text) text += ' ';
    const from = text.length;
    text += segment.text;
    return { ordinal: segment.ordinal, from, to: text.length };
  });
  return sentenceSpans(text).map((sentence) => ({
    source: sentence.text,
    translation: null,
    parts: placed
      .filter((segment) => segment.from < sentence.end && segment.to > sentence.start)
      .map((segment) => ({
        ordinal: segment.ordinal,
        start: Math.max(0, sentence.start - segment.from),
        end: Math.min(segment.to, sentence.end) - segment.from,
      })),
  }));
}

const wholeSegments = (segments: readonly SplitSegment[]): SplitPart[] => (
  segments.map((segment) => ({ ordinal: segment.ordinal, start: 0, end: segment.text.length }))
);

const joinedText = (segments: readonly SplitSegment[]) => segments.map((segment) => segment.text.trim()).join(' ');

/**
 * A paragraph to translate sentence by sentence. A translation the reader
 * saved wins, whether it was saved for the paragraph, a segment or a sentence.
 */
function livePairs(segments: readonly SplitSegment[], saved: (text: string) => string | null): SplitPair[] {
  const whole = segments.length > 1 ? saved(joinedText(segments)) : null;
  if (whole) return copyPairs(segments, whole);
  const pairs: SplitPair[] = [];
  let run: SplitSegment[] = [];
  const flush = () => {
    for (const pair of sentencePairs(run)) {
      pairs.push({ ...pair, translation: needsTranslation(pair.source) ? saved(pair.source) : pair.source });
    }
    run = [];
  };
  for (const segment of segments) {
    const translation = saved(segment.text);
    if (!translation) {
      run.push(segment);
      continue;
    }
    flush();
    pairs.push(...copyPairs([segment], translation));
  }
  flush();
  return pairs;
}

/** Sentences on each side of a match, and what choosing it over one-to-one costs. */
const MATCHES = [
  { source: 1, target: 1, cost: 0 },
  { source: 1, target: 2, cost: 2.5 },
  { source: 2, target: 1, cost: 2.5 },
  { source: 2, target: 2, cost: 4.5 },
  { source: 1, target: 3, cost: 5 },
  { source: 3, target: 1, cost: 5 },
] as const;
/** A mean cost above this is a guess rather than a match. */
const MATCH_COST_MAX = 4;
/** Variance of a translation's length per character (Gale and Church, 1993). */
const LENGTH_VARIANCE = 6.8;

const isQuestion = (text: string) => /[?؟]["'”’»)\]\s]*$/u.test(text);
const numbersIn = (text: string) => (text.normalize('NFKC').match(/\d+/gu) ?? []).sort().join(' ');

/**
 * Pairs two sentence lists of one paragraph, in order: lengths that agree,
 * then question marks and numbers. Null when nothing pairs them well.
 */
export function alignSentences(source: readonly string[], target: readonly string[]): { source: number; target: number }[] | null {
  const length = (texts: readonly string[]) => texts.reduce((sum, text) => sum + text.length, 0);
  const total = length(source);
  if (total === 0 || length(target) === 0) return null;
  const ratio = length(target) / total;
  const best: { cost: number; step: (typeof MATCHES)[number] | null }[][] = Array.from({ length: source.length + 1 },
    () => Array.from({ length: target.length + 1 }, () => ({ cost: Number.POSITIVE_INFINITY, step: null })));
  best[0][0].cost = 0;
  for (let i = 0; i <= source.length; i += 1) {
    for (let j = 0; j <= target.length; j += 1) {
      if (!Number.isFinite(best[i][j].cost)) continue;
      for (const step of MATCHES) {
        if (i + step.source > source.length || j + step.target > target.length) continue;
        const from = source.slice(i, i + step.source);
        const to = target.slice(j, j + step.target);
        const expected = Math.max(1, length(from) * ratio);
        const off = (length(to) - expected) ** 2 / (expected * LENGTH_VARIANCE);
        const cost = best[i][j].cost + step.cost + Math.min(off, 12)
          + (isQuestion(from.at(-1)!) === isQuestion(to.at(-1)!) ? 0 : 2)
          + (numbersIn(from.join(' ')) === numbersIn(to.join(' ')) ? 0 : 2);
        const next = best[i + step.source][j + step.target];
        if (cost < next.cost) best[i + step.source][j + step.target] = { cost, step };
      }
    }
  }
  const steps: { source: number; target: number }[] = [];
  let i = source.length;
  let j = target.length;
  while (i > 0 || j > 0) {
    const step = best[i][j].step;
    if (!step) return null;
    steps.unshift({ source: step.source, target: step.target });
    i -= step.source;
    j -= step.target;
  }
  return best[source.length][target.length].cost / steps.length > MATCH_COST_MAX ? null : steps;
}

/** Text beside a translation made of all of it, sentence by sentence. Without a clear match it is one pair. */
function copyPairs(segments: readonly SplitSegment[], copy: string): SplitPair[] {
  const sentences = sentencePairs(segments);
  const translated = sentenceSpans(copy).map((sentence) => sentence.text);
  const steps = alignSentences(sentences.map((sentence) => sentence.source), translated);
  if (!steps) return [{ parts: wholeSegments(segments), source: joinedText(segments), translation: copy }];
  let i = 0;
  let j = 0;
  return steps.map((step) => {
    const from = sentences.slice(i, i += step.source);
    const to = translated.slice(j, j += step.target);
    return {
      parts: from.flatMap((sentence) => sentence.parts),
      source: from.map((sentence) => sentence.source).join(' '),
      translation: to.join(' '),
    };
  });
}

export class SplitModel {
  readonly paragraphs: readonly SplitParagraph[];
  /** The translated copy's paragraphs, or null when sentences are translated one by one. */
  readonly copy: readonly string[] | null;
  private readonly byOrdinal = new Map<number, number>();
  private readonly prepared = new Map<number, SplitPair[]>();

  /** A copy with another number of paragraphs was made from another plan, so it is not used. */
  constructor(
    segments: readonly SplitSegment[],
    copy: readonly string[] | null,
    private readonly saved: (text: string) => string | null = () => null,
  ) {
    this.paragraphs = planParagraphs(segments.map((segment) => ({ ordinal: segment.ordinal, locator: segment.ownerLocator, segment })))
      .map((paragraph) => ({
        segments: paragraph.map((entry) => entry.segment),
        chars: paragraph.reduce((sum, entry) => sum + entry.segment.text.length + 1, 0),
      }));
    this.copy = copy && copy.length > 0 && copy.length === this.paragraphs.length ? copy : null;
    this.paragraphs.forEach((paragraph, index) => {
      for (const segment of paragraph.segments) this.byOrdinal.set(segment.ordinal, index);
    });
  }

  /** The paragraph holding a segment, or -1. */
  paragraphAt(ordinal: number): number {
    return this.byOrdinal.get(ordinal) ?? -1;
  }

  /** Prepared once per paragraph, when it comes near the screen. */
  pairs(index: number): readonly SplitPair[] {
    const known = this.prepared.get(index);
    if (known) return known;
    const paragraph = this.paragraphs[index];
    if (!paragraph) return [];
    const pairs = this.copy ? copyPairs(paragraph.segments, this.copy[index]) : livePairs(paragraph.segments, this.saved);
    this.prepared.set(index, pairs);
    return pairs;
  }

  isPrepared(index: number): boolean {
    return this.prepared.has(index);
  }
}

/** The pairs under a place in the book: one at `offset`, or all of the segment's without one. */
export function pairsAt(pairs: readonly SplitPair[], ordinal: number, offset: number | null): number[] {
  const touching = pairs.flatMap((pair, index) => (pair.parts.some((part) => part.ordinal === ordinal) ? [index] : []));
  if (offset === null || touching.length <= 1) return touching;
  // The space after a sentence belongs to it.
  const at = touching.findLast((index) => pairs[index].parts.some((part) => part.ordinal === ordinal && part.start <= offset));
  return [at ?? touching[0]];
}
