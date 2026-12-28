import { normalizeOptionalLanguageTag, segmentWords, toBaseLanguageCode } from './language';

export type QuotationLanguage = 'en' | 'fr' | 'ar';

export type QuotationRun = {
  text: string;
  language: string;
  start: number;
  end: number;
};

const ARABIC = /\p{Script=Arabic}/u;
const LATIN = /\p{Script=Latin}/u;
const LETTER = /\p{L}/u;
const FRENCH_MARK = /[àâäéèêëïîôùûüçœæ]/iu;

const FRENCH_WORDS = new Set([
  'le', 'la', 'les', 'des', 'une', 'un', 'est', 'dans', 'pour', 'avec', 'que', 'qui', 'pas',
  'vous', 'nous', 'elle', 'ils', 'elles', 'aux', 'du', 'au', 'ce', 'cette', 'ces', 'sa', 'ses',
  'mais', 'où', 'donc', 'sur', 'par', 'tout', 'tous', 'comme', 'sont', 'ont', 'je', 'tu', 'il',
  'ne', 'se', 'mon', 'ma', 'mes', 'leur', 'leurs', 'aussi', 'très', 'bien', 'quand', 'comment',
  'pourquoi', 'été', 'était', 'fait', 'dans', 'aux',
]);

/** French words that are also English words or names: one alone proves nothing. */
const SHARED_WITH_ENGLISH = new Set(['pour', 'ma', 'pas', 'par', 'sa', 'tout', 'fait', 'ne', 'se', 'tu', 'mes', 'la', 'est', 'comme', 'sur', 'mon', 'ses', 'bien']);

const ENGLISH_WORDS = new Set([
  'the', 'and', 'of', 'to', 'with', 'this', 'that', 'from', 'which', 'would', 'could', 'should',
  'have', 'has', 'was', 'were', 'been', 'are', 'for', 'not', 'you', 'your', 'they', 'their',
  'what', 'when', 'where', 'there', 'here', 'about', 'into', 'than', 'then', 'because', 'while',
  'after', 'before', 'over', 'under', 'just', 'only', 'also', 'can', 'will', 'his', 'her', 'she',
  'him', 'them', 'our', 'its', 'is', 'be',
]);

const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['«', '»'],
  ['“', '”'],
  ['‘', '’'],
  ['"', '"'],
];

function offeredLanguage(language: string | null | undefined): QuotationLanguage | null {
  const canonical = normalizeOptionalLanguageTag(language);
  if (!canonical) return null;
  const base = toBaseLanguageCode(canonical);
  return base === 'en' || base === 'fr' || base === 'ar' ? base : null;
}

/** The document language a quotation is compared with. Other tags stay themselves. */
export function quotationBaseLanguage(language: string | null | undefined): string {
  return offeredLanguage(language) ?? (normalizeOptionalLanguageTag(language) ? toBaseLanguageCode(normalizeOptionalLanguageTag(language)!) : 'en');
}

function foldWord(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

function classifyQuotation(inner: string, base: QuotationLanguage): QuotationLanguage {
  const hasArabic = ARABIC.test(inner);
  const hasLatin = LATIN.test(inner);
  if (hasArabic && !hasLatin) return 'ar';
  const words = inner.match(/\p{L}+/gu) ?? [];
  if (words.length < 2 && !FRENCH_MARK.test(inner) && !hasArabic) return base;
  let french = FRENCH_MARK.test(inner) ? 2 : 0;
  let english = 0;
  let shared = 0;
  for (const word of words) {
    const folded = foldWord(word);
    if (SHARED_WITH_ENGLISH.has(folded) && !FRENCH_MARK.test(word)) shared += 1;
    else if (FRENCH_WORDS.has(word.toLocaleLowerCase('fr')) || FRENCH_WORDS.has(folded)) french += 1;
    if (ENGLISH_WORDS.has(folded)) english += 1;
  }
  // "Pour me a drink" stays English: a shared spelling counts only beside French
  // that cannot be English, or in a book that is already French.
  if (french > 0 || base === 'fr') french += shared;
  if (hasArabic && french === 0 && english === 0) return 'ar';
  if (french === 0 && english === 0) return base;
  if (french > english) return 'fr';
  if (english > french) return 'en';
  return base === 'ar' ? 'en' : base;
}

/**
 * The language one passage is written in, starting from the book's own. An
 * English passage in a French book is English; a passage that proves nothing
 * takes the book's language, or English when that is unknown.
 */
export function passageLanguage(text: string, documentLanguage: string | null | undefined): QuotationLanguage {
  const count = (script: RegExp) => Array.from(text).filter((character) => script.test(character)).length;
  if (count(ARABIC) > count(LATIN)) return 'ar';
  return classifyQuotation(text, offeredLanguage(documentLanguage) ?? 'en');
}

function findQuotes(text: string): Array<{ start: number; end: number; innerStart: number; innerEnd: number }> {
  const used = Array<boolean>(text.length).fill(false);
  const found: Array<{ start: number; end: number; innerStart: number; innerEnd: number }> = [];
  for (const [open, close] of QUOTE_PAIRS) {
    let index = 0;
    while (index < text.length) {
      const start = text.indexOf(open, index);
      if (start < 0) break;
      const innerStart = start + open.length;
      const end = text.indexOf(close, innerStart);
      if (end < 0) break;
      const closeEnd = end + close.length;
      const overlaps = used.slice(start, closeEnd).some(Boolean);
      const inner = text.slice(innerStart, end);
      if (!overlaps && LETTER.test(inner)) {
        found.push({ start, end: closeEnd, innerStart, innerEnd: end });
        for (let cursor = start; cursor < closeEnd; cursor += 1) used[cursor] = true;
      }
      index = closeEnd;
    }
  }
  return found.sort((left, right) => left.start - right.start);
}

function applyArabicIslands(text: string, languages: string[], base: string) {
  if (base === 'ar') return;
  for (let index = 0; index < text.length; index += 1) {
    if (!ARABIC.test(text[index] ?? '')) continue;
    let end = index + 1;
    let cursor = end;
    while (cursor < text.length) {
      const character = text[cursor] ?? '';
      if (LATIN.test(character)) break;
      if (ARABIC.test(character)) {
        end = cursor + 1;
        cursor += 1;
        continue;
      }
      let look = cursor;
      let seenArabic = false;
      while (look < text.length && !LATIN.test(text[look] ?? '')) {
        if (ARABIC.test(text[look] ?? '')) {
          seenArabic = true;
          break;
        }
        look += 1;
      }
      if (!seenArabic) break;
      cursor += 1;
    }
    for (let mark = index; mark < end; mark += 1) languages[mark] = 'ar';
    index = end - 1;
  }
}

function compressRuns(text: string, languages: readonly string[], base: string): QuotationRun[] {
  const raw: QuotationRun[] = [];
  let start = 0;
  for (let index = 1; index <= languages.length; index += 1) {
    if (index === languages.length || languages[index] !== languages[start]) {
      raw.push({ text: text.slice(start, index), language: languages[start] ?? base, start, end: index });
      start = index;
    }
  }
  const merged: QuotationRun[] = [];
  let pending = '';
  let pendingStart = 0;
  for (const run of raw) {
    if (!LETTER.test(run.text)) {
      if (merged.length === 0) {
        if (!pending) pendingStart = run.start;
        pending += run.text;
        continue;
      }
      const previous = merged[merged.length - 1]!;
      previous.text += run.text;
      previous.end = run.end;
      continue;
    }
    if (pending) {
      merged.push({ text: pending + run.text, language: run.language, start: pendingStart, end: run.end });
      pending = '';
      continue;
    }
    merged.push({ ...run });
  }
  if (pending && merged.length > 0) {
    const last = merged[merged.length - 1]!;
    last.text += pending;
    last.end = text.length;
  } else if (pending) {
    merged.push({ text, language: base, start: 0, end: text.length });
  }
  return merged.length > 0 ? merged : [{ text, language: base, start: 0, end: text.length }];
}

/**
 * Splits one sentence into the languages it should be spoken in.
 * The pieces join back to the original text. A quotation in English, French,
 * or Arabic changes language. Arabic script changes language even outside quotes.
 * Anything else stays in the document language, so a one-language sentence is one run.
 */
export function quotationRuns(text: string, documentLanguage: string | null | undefined): QuotationRun[] {
  const base = quotationBaseLanguage(documentLanguage);
  if (!text) return [];
  const languages = Array<string>(text.length).fill(base);
  applyArabicIslands(text, languages, base);
  const offered = offeredLanguage(base);
  if (offered) {
    for (const quote of findQuotes(text)) {
      const language = classifyQuotation(text.slice(quote.innerStart, quote.innerEnd), offered);
      if (language === base) continue;
      for (let index = quote.start; index < quote.end; index += 1) {
        if (language !== 'ar' && ARABIC.test(text[index] ?? '')) continue;
        languages[index] = language;
      }
    }
  }
  return compressRuns(text, languages, base);
}

/** Runs that leave the document language. Null when the sentence stays in one language. */
export function quotationSpeechRuns(text: string, documentLanguage: string | null | undefined): QuotationRun[] | null {
  const runs = quotationRuns(text, documentLanguage);
  const base = toBaseLanguageCode(quotationBaseLanguage(documentLanguage));
  if (runs.length === 0 || runs.every((run) => toBaseLanguageCode(run.language) === base)) return null;
  return runs;
}

export type QuotationPieceTiming = {
  text: string;
  language: string;
  durationSec: number;
  /** Word times within this piece. Null spreads the piece's words across its duration. */
  words: ReadonlyArray<{ word: string; start: number; end: number }> | null;
};

/** One timeline of word times for pieces that were spoken separately and then joined. */
export function stitchQuotationWords(pieces: readonly QuotationPieceTiming[]): Array<{ word: string; start: number; end: number }> {
  const heard: Array<{ word: string; start: number; end: number }> = [];
  let offset = 0;
  for (const piece of pieces) {
    const duration = Number.isFinite(piece.durationSec) && piece.durationSec > 0 ? piece.durationSec : 0;
    if (piece.words && piece.words.length > 0) {
      for (const word of piece.words) {
        if (!word.word.trim()) continue;
        heard.push({ word: word.word, start: word.start + offset, end: word.end + offset });
      }
    } else if (piece.text.trim() && duration > 0) {
      const tokens = segmentWords(piece.text, piece.language);
      const count = tokens.length;
      tokens.forEach((token, index) => {
        heard.push({
          word: token.text,
          start: offset + (duration * index) / count,
          end: offset + (duration * (index + 1)) / count,
        });
      });
    }
    offset += duration;
  }
  return heard;
}
