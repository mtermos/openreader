/**
 * Text preparation for Supertonic 3. The published pipeline normalizes to
 * NFKD, wraps the chunk in `<lang>…</lang>`, and maps each code point through
 * `unicode_indexer.json`. French accents are stored decomposed there, so the
 * normalization is required. A code point the indexer rejects becomes a space
 * so one odd character does not fail the sentence.
 */

import type { SupertonicLanguage } from '@openreader/tts/language';

const EMOJI = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u2600-\u26FF\u2700-\u27BF\u{1F1E6}-\u{1F1FF}]+/gu;

const SYMBOLS: ReadonlyArray<readonly [string, string]> = [
  ['\u2013', '-'],
  ['\u2011', '-'],
  ['\u2014', '-'],
  ['\u00AF', ' '],
  ['_', ' '],
  ['\u201C', '"'],
  ['\u201D', '"'],
  ['\u2018', "'"],
  ['\u2019', "'"],
  ['\u00B4', "'"],
  ['`', "'"],
  ['[', ' '],
  [']', ' '],
  ['|', ' '],
  ['/', ' '],
  ['#', ' '],
  ['→', ' '],
  ['←', ' '],
];

const DECORATION = /[♥☆♡©\\]/gu;
const SPACED_PUNCTUATION: ReadonlyArray<readonly [RegExp, string]> = [
  [/ ,/g, ','],
  [/ \./g, '.'],
  [/ !/g, '!'],
  [/ \?/g, '?'],
  [/ ;/g, ';'],
  [/ :/g, ':'],
  [/ '/g, "'"],
];
const DUPLICATE_QUOTES = /(["'`])\1+/gu;
const ENDING_PUNCTUATION = /[.!?;:,'"')\]}…。」』】〉》›»]$/u;

export const SUPERTONIC_MAX_CHUNK_LENGTH = 300;

/** The string the duration model sees, including the language tags. */
export function preprocessSupertonicText(text: string, language: SupertonicLanguage): string {
  let cleaned = text.normalize('NFKD');
  cleaned = cleaned.replace(EMOJI, '');
  for (const [from, to] of SYMBOLS) cleaned = cleaned.replaceAll(from, to);
  cleaned = cleaned.replace(DECORATION, '');
  cleaned = cleaned.replaceAll('@', ' at ').replaceAll('e.g.,', 'for example, ').replaceAll('i.e.,', 'that is, ');
  for (const [pattern, replacement] of SPACED_PUNCTUATION) cleaned = cleaned.replace(pattern, replacement);
  cleaned = cleaned.replace(DUPLICATE_QUOTES, '$1');
  cleaned = cleaned.replace(/\s+/gu, ' ').trim();
  if (cleaned && !ENDING_PUNCTUATION.test(cleaned)) cleaned += '.';
  if (!cleaned) cleaned = '.';
  return `<${language}>${cleaned}</${language}>`;
}

/** Break a passage on sentences, then on spaces, so a chunk stays within the model's length. */
export function chunkSupertonicText(text: string, maxLength = SUPERTONIC_MAX_CHUNK_LENGTH): string[] {
  const paragraphs = text.split(/\n\s*\n/u).map((paragraph) => paragraph.trim()).filter(Boolean);
  const chunks: string[] = [];
  for (const paragraph of paragraphs.length > 0 ? paragraphs : [text.trim()]) {
    let current = '';
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/u)) {
      const piece = sentence.trim();
      if (!piece) continue;
      if (piece.length > maxLength) {
        if (current) chunks.push(current);
        current = '';
        chunks.push(...splitAtSpaces(piece, maxLength));
        continue;
      }
      if (current && current.length + 1 + piece.length > maxLength) {
        chunks.push(current);
        current = piece;
      } else {
        current = current ? `${current} ${piece}` : piece;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks.length > 0 ? chunks : ['.'];
}

function splitAtSpaces(text: string, maxLength: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > maxLength) {
    const window = rest.slice(0, maxLength);
    const breakAt = window.lastIndexOf(' ');
    const cut = breakAt > 0 ? breakAt : maxLength;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function encodeSupertonicText(
  text: string,
  language: SupertonicLanguage,
  indexer: readonly number[],
): { ids: BigInt64Array; mask: Float32Array } {
  const prepared = Array.from(preprocessSupertonicText(text, language));
  const space = indexer[32] !== undefined && indexer[32] >= 0 ? indexer[32] : 0;
  const ids = new BigInt64Array(prepared.length);
  for (let index = 0; index < prepared.length; index += 1) {
    const code = prepared[index]!.codePointAt(0)!;
    const mapped = code < indexer.length ? indexer[code]! : -1;
    ids[index] = BigInt(mapped >= 0 ? mapped : space);
  }
  return { ids, mask: new Float32Array(prepared.length).fill(1) };
}
