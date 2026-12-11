/** Speech-only filtering. Source text and canonical segment identities never change. */
import type { TTSSentenceAlignment, TTSSegmentLocator } from './types';
export type BracketedTextMode = 'off' | 'square' | 'parentheses' | 'both';
/** A written form and the words the voice should say instead. */
export type Pronunciation = { phrase: string; spoken: string };
export type SpeechTextOptions = {
  citations: boolean;
  brackets: BracketedTextMode;
  pronunciations?: Pronunciation[];
  /** Speak an English, French, or Arabic quotation in its own language on this timeline. */
  quotations?: boolean;
};
export const DEFAULT_SPEECH_TEXT: SpeechTextOptions = { citations: false, brackets: 'off' };
export const BRACKETED_TEXT_MODES = ['off', 'square', 'parentheses', 'both'] as const;
const MAX_PRONUNCIATIONS = 40;
const MAX_PRONUNCIATION_LENGTH = 80;

function cleanPronunciation(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/gu, ' ').trim().slice(0, MAX_PRONUNCIATION_LENGTH);
}

/** Longest phrases win at match time. Stored order is alphabetical so the cache key is stable. */
export function normalizePronunciations(value: unknown): Pronunciation[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const pronunciations: Pronunciation[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const phrase = cleanPronunciation(record.phrase);
    const spoken = cleanPronunciation(record.spoken);
    const key = phrase.toLocaleLowerCase();
    if (!phrase || !spoken || key === spoken.toLocaleLowerCase() || seen.has(key)) continue;
    seen.add(key);
    pronunciations.push({ phrase, spoken });
    if (pronunciations.length >= MAX_PRONUNCIATIONS) break;
  }
  return pronunciations.sort((a, b) => a.phrase.localeCompare(b.phrase) || a.spoken.localeCompare(b.spoken));
}

export function normalizeSpeechText(value: unknown): SpeechTextOptions {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const pronunciations = normalizePronunciations(raw.pronunciations);
  return {
    citations: raw.citations === true,
    brackets: BRACKETED_TEXT_MODES.includes(raw.brackets as BracketedTextMode)
      ? raw.brackets as BracketedTextMode : 'off',
    ...(pronunciations.length > 0 ? { pronunciations } : {}),
    // Absent unless enabled, so existing audio keeps its cache key.
    ...(raw.quotations === true ? { quotations: true } : {}),
  };
}

export function normalizeSpeechTextOverride(value: unknown): Partial<SpeechTextOptions> {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const pronunciations = normalizePronunciations(raw.pronunciations);
  return {
    ...(typeof raw.citations === 'boolean' ? { citations: raw.citations } : {}),
    ...(BRACKETED_TEXT_MODES.includes(raw.brackets as BracketedTextMode) ? { brackets: raw.brackets as BracketedTextMode } : {}),
    ...(pronunciations.length > 0 ? { pronunciations } : {}),
    ...(raw.quotations === true ? { quotations: true } : raw.quotations === false ? { quotations: false } : {}),
  };
}

export function speechTextEnabled(options: SpeechTextOptions): boolean {
  return options.citations || options.brackets !== 'off' || (options.pronunciations?.length ?? 0) > 0 || options.quotations === true;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

function isWordChar(text: string, index: number): boolean {
  const character = text[index];
  return character !== undefined && WORD_CHAR.test(character);
}

/** Non-overlapping whole-phrase hits. A longer phrase wins over a shorter one inside it. */
export function pronunciationMatches(text: string, entries: readonly Pronunciation[]): Array<{ start: number; end: number; spoken: string }> {
  const found: Array<{ start: number; end: number; spoken: string }> = [];
  const taken: Array<[number, number]> = [];
  const ordered = [...entries].sort((a, b) => b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase));
  for (const entry of ordered) {
    // A phrase with a capital, such as WHO or US, is matched as written, so it
    // never rewrites the ordinary word. A lowercase phrase ignores case.
    const exact = entry.phrase !== entry.phrase.toLocaleLowerCase();
    const needle = exact ? entry.phrase : entry.phrase.toLocaleLowerCase();
    const width = entry.phrase.length;
    for (let start = 0; start <= text.length - width; start += 1) {
      const candidate = text.slice(start, start + width);
      if ((exact ? candidate : candidate.toLocaleLowerCase()) !== needle) continue;
      const end = start + width;
      if (isWordChar(text, start - 1) || isWordChar(text, end)) continue;
      if (taken.some(([takenStart, takenEnd]) => start < takenEnd && end > takenStart)) continue;
      found.push({ start, end, spoken: entry.spoken });
      taken.push([start, end]);
      start = end - 1;
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

function rangeCovers(start: number, end: number, ranges: readonly [number, number][]): boolean {
  return ranges.some(([rangeStart, rangeEnd]) => start < rangeEnd && end > rangeStart);
}

export type SpokenText = {
  text: string;
  /** UTF-16 source offset for each spoken code unit; absent is the identity map. */
  sourceOffsets?: number[];
};

const numericCitation = /^\s*\d+(?:\s*[-–—,;]\s*\d+)*\s*$/u;
const authorYearCitation = /^\s*[\p{L}][\p{L}\p{M}'’.,&\-\s]*?[,\s]+(?:1[5-9]|20|21)\d{2}[a-z]?(?:\s*,\s*(?:pp?\.\s*)?\d+(?:\s*[-–]\s*\d+)?)?(?:\s*;\s*[\p{L}][\p{L}\p{M}'’.,&\-\s]*?[,\s]+(?:1[5-9]|20|21)\d{2}[a-z]?(?:\s*,\s*(?:pp?\.\s*)?\d+(?:\s*[-–]\s*\d+)?)?)*\s*$/u;

function omittedRanges(text: string, options: SpeechTextOptions): Array<[number, number]> {
  const stack: Array<{ start: number; open: string }> = [];
  const ranges: Array<[number, number]> = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '[' || character === '(') stack.push({ start: index, open: character });
    else if (character === ']' || character === ')') {
      const group = stack.pop();
      if (!group) continue;
      if (group.open !== (character === ']' ? '[' : '(')) { stack.length = 0; continue; }
      const content = text.slice(group.start + 1, index);
      const omitBracket = options.brackets === 'both'
        || options.brackets === 'square' && group.open === '['
        || options.brackets === 'parentheses' && group.open === '(';
      const omitCitation = options.citations && (
        group.open === '[' && numericCitation.test(content) || authorYearCitation.test(content)
      );
      if (omitBracket || omitCitation) ranges.push([group.start, index + 1]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

/** Full section context is resolved before windowing, including deep-start seeks. */
export function mapSpeechTextSegments<T extends { ordinal: number; text: string }>(
  segments: readonly T[], options: SpeechTextOptions, section: (segment: T) => string,
): Map<number, SpokenText> {
  const result = new Map<number, SpokenText>();
  if (!speechTextEnabled(options)) return result;
  let first = 0;
  while (first < segments.length) {
    let last = first + 1;
    while (last < segments.length && section(segments[last]) === section(segments[first])) last += 1;
    const text = segments.slice(first, last).map((segment) => segment.text).join(' ');
    const ranges = omittedRanges(text, options);
    let offset = 0;
    let rangeIndex = 0;
    for (let index = first; index < last; index += 1) {
      const segment = segments[index];
      const end = offset + segment.text.length;
      const matches = pronunciationMatches(segment.text, options.pronunciations ?? []);
      while (rangeIndex < ranges.length && ranges[rangeIndex][1] <= offset) rangeIndex += 1;
      if ((rangeIndex < ranges.length && ranges[rangeIndex][0] < end) || matches.length > 0) {
        const characters: string[] = [];
        const sourceOffsets: number[] = [];
        let pendingSpace: number | null = null;
        let localRange = rangeIndex;
        for (let local = 0; local < segment.text.length; local += 1) {
          const match = matches.find((item) => item.start === local);
          if (match && !rangeCovers(offset + match.start, offset + match.end, ranges)) {
            if (pendingSpace !== null && characters.length > 0 && !/^[.,;:!?…]/u.test(match.spoken)) {
              characters.push(' ');
              sourceOffsets.push(pendingSpace);
            }
            pendingSpace = null;
            const span = match.end - match.start;
            for (let spokenIndex = 0; spokenIndex < match.spoken.length; spokenIndex += 1) {
              characters.push(match.spoken[spokenIndex] ?? '');
              sourceOffsets.push(local + Math.min(span - 1, Math.floor((spokenIndex * span) / match.spoken.length)));
            }
            local = match.end - 1;
            continue;
          }
          const global = offset + local;
          while (localRange < ranges.length && ranges[localRange][1] <= global) localRange += 1;
          if (localRange < ranges.length && ranges[localRange][0] <= global) {
            const next = text[ranges[localRange][1]] ?? '';
            if (/[\p{L}\p{N}]/u.test(characters[characters.length - 1] ?? '') && /[\p{L}\p{N}]/u.test(next)) pendingSpace = local;
            continue;
          }
          const character = segment.text[local];
          if (/\s/u.test(character)) { pendingSpace = local; continue; }
          if (pendingSpace !== null && characters.length > 0 && !/[.,;:!?…]/u.test(character)) {
            characters.push(' '); sourceOffsets.push(pendingSpace);
          }
          pendingSpace = null;
          characters.push(character); sourceOffsets.push(local);
        }
        result.set(segment.ordinal, { text: characters.join(''), sourceOffsets });
      }
      offset = end + 1;
    }
    first = last;
  }
  return result;
}

export function mapSpokenRange(mapping: SpokenText, start: number, end: number): [number, number] | null {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > mapping.text.length) return null;
  if (!mapping.sourceOffsets) return [start, end];
  return [mapping.sourceOffsets[start], mapping.sourceOffsets[end - 1] + 1];
}

export function speechTextSection(locator: TTSSegmentLocator | null): string {
  if (locator?.readerType === 'epub') return `epub:${locator.spineIndex}:${locator.spineHref}`;
  if (locator?.readerType === 'pdf') return `pdf:${locator.page}`;
  return 'flow';
}

export function remapSpeechAlignment<T extends TTSSentenceAlignment>(source: string, mapping: SpokenText, alignment: T): T {
  if (!mapping.sourceOffsets) return alignment;
  return { ...alignment, sentence: source, words: alignment.words.flatMap((word) => {
    const range = word.charStart === undefined || word.charEnd === undefined
      ? null : mapSpokenRange(mapping, word.charStart, word.charEnd);
    return range ? [{ ...word, charStart: range[0], charEnd: range[1] }] : [];
  }) };
}
