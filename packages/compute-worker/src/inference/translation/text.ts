/**
 * The pure parts of the built-in translator: which models a language pair goes
 * through, how a passage is cut into sentences the models handle well, and how
 * generated tokens become text.
 */

export type TranslationLanguage = 'en' | 'fr' | 'ar';

export const OPUS_MT_PAIRS = ['en-fr', 'fr-en', 'en-ar', 'ar-en'] as const;
export type OpusMtPair = (typeof OPUS_MT_PAIRS)[number];

/** The offline translators to choose from: small and quick, or a larger model where it is better. */
export const OFFLINE_TRANSLATORS = ['opus-mt', 'nllb-200'] as const;
export type OfflineTranslator = (typeof OFFLINE_TRANSLATORS)[number];
/** One downloaded model. */
export type TranslatorModelId = OpusMtPair | 'nllb-200';
/** One run of one model. */
export interface TranslationStep {
  model: TranslatorModelId;
  source: TranslationLanguage;
  target: TranslationLanguage;
}

/** A request translates at most this much. */
export const TRANSLATION_TEXT_MAX_CHARS = 2_000;
/** Longest piece sent to the model at once; a longer sentence is cut at a clause or a space. */
export const TRANSLATION_PIECE_MAX_CHARS = 400;
/** The models' position limit, counting the end-of-sentence token. */
export const MODEL_MAX_TOKENS = 512;

/**
 * The directions NLLB-200 translates better than Opus-MT. Between English and
 * French, and from Arabic to English, Opus-MT is as good or better and about
 * six times as fast (measured in knowledge-docs/LANGUAGE_STUDY.md).
 */
const NLLB_DIRECTIONS = ['fr-ar', 'ar-fr', 'en-ar'];

/**
 * The model runs a translation goes through, in order. Opus-MT has no French
 * to Arabic model in either direction, so with it those go through English.
 */
export function translationSteps(translator: OfflineTranslator, source: TranslationLanguage, target: TranslationLanguage): TranslationStep[] {
  if (source === target) return [];
  if (translator === 'nllb-200' && NLLB_DIRECTIONS.includes(`${source}-${target}`)) return [{ model: 'nllb-200', source, target }];
  const direct = OPUS_MT_PAIRS.find((pair) => pair === `${source}-${target}`);
  if (direct) return [{ model: direct, source, target }];
  return [...translationSteps(translator, source, 'en'), ...translationSteps(translator, 'en', target)];
}

const NLLB_LANGUAGES: Record<TranslationLanguage, string> = { en: 'eng_Latn', fr: 'fra_Latn', ar: 'arb_Arab' };

/**
 * The tokens that name a step's languages: `source` starts the input, `target`
 * is the first token of the answer. NLLB-200 needs both. The Tatoeba English to
 * Arabic model reads its target at the start of the input.
 */
export function languageTokens({ model, source, target }: TranslationStep): { source: string | null; target: string | null } {
  if (model === 'nllb-200') return { source: NLLB_LANGUAGES[source], target: NLLB_LANGUAGES[target] };
  return { source: model === 'en-ar' ? '>>ara<<' : null, target: null };
}

// After the end mark and any closing quote (French sets « » off with spaces),
// before anything but another closing mark. A title or an initial ("M. Dupont",
// "J. K. Rowling") does not end one, and neither does an exclamation or a
// closing quote that a lowercase word carries on from (« Entrez ! » dit-il).
const SENTENCE_END = /(?<!(?<![\p{L}\p{N}])(?:MM?|Mmes?|Mlles?|Mr|Mrs|Ms|Dr|Prof|Pr|St|Ste|vs|cf|\p{Lu})\.)(?<=[.!?…؟。](?:\s?["'”’»)\]]+)?)\s+(?=[^\s"'”’»)\]])(?!(?<=["'”’»)\]!?…]\s+)\p{Ll})/u;
const CLAUSE_END = /(?<=[,;:،؛])\s+/u;

function cutLong(piece: string, max: number): string[] {
  if (piece.length <= max) return [piece];
  const out: string[] = [];
  let current = '';
  const push = () => {
    if (current) out.push(current);
    current = '';
  };
  for (const clause of piece.split(CLAUSE_END)) {
    if (clause.length > max) {
      push();
      let rest = clause;
      while (rest.length > max) {
        const space = rest.lastIndexOf(' ', max);
        const at = space > max / 2 ? space : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      current = rest;
      continue;
    }
    if (current && current.length + 1 + clause.length > max) push();
    current = current ? `${current} ${clause}` : clause;
  }
  push();
  return out.filter(Boolean);
}

/**
 * Paragraphs (one per non-empty line) of sentence pieces. The models translate a
 * sentence at a time best, and a long run-on sentence is cut so it stays well
 * inside the model's 512 positions.
 */
export function splitTranslationText(text: string, max = TRANSLATION_PIECE_MAX_CHARS): string[][] {
  return text.replace(/\r\n?/gu, '\n').split('\n')
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .map((line) => line.split(SENTENCE_END).map((sentence) => sentence.trim()).filter(Boolean)
      .flatMap((sentence) => cutLong(sentence, max)));
}

/** Pieces are joined with a space, paragraphs with a line break. */
export function joinTranslation(paragraphs: readonly (readonly string[])[]): string {
  return paragraphs.map((pieces) => pieces.filter(Boolean).join(' ')).filter(Boolean).join('\n');
}

/**
 * A piece as the models were trained to read it. They saw plain apostrophes
 * and quotes: a book's typographic ones are unknown pieces to them, which
 * turns "Il s\u2019appelle Yann" into "Call Yann".
 */
export function normalizeSourcePiece(piece: string): string {
  return piece
    .replace(/[\u2018\u2019\u201B\u02BC]/gu, "'")
    .replace(/[\u00AB\u201C\u201E]\s*/gu, '"')
    .replace(/\s*[\u00BB\u201D]/gu, '"')
    .replace(/\s+/gu, ' ')
    .trim();
}

const END_MARK = /([.!?\u2026\u061F\u3002])["'\u2019\u201D\u00BB)\]]*$/u;
/** Vowel marks the model adds to a word here and there. The usual final fathatan stays. */
const ARABIC_MARKS = /[\u064C-\u0652\u0670\u0640]/gu;

/**
 * Repairs what the models drop or add: the end mark of the sentence, which
 * speech and the next sentence need, and in Arabic the odd vowel mark, the
 * spaces around a comma, and the brackets that subtitles put around names.
 */
export function finishTranslatedPiece(source: string, translated: string, target: TranslationLanguage): string {
  let text = cleanTranslation(translated);
  if (!text) return '';
  if (target === 'ar') {
    text = text.replace(ARABIC_MARKS, '').replace(/\s+([\u060C\u061B\u061F.!:])/gu, '$1').replace(/([\u060C\u061B\u061F])(?=\p{L})/gu, '$1 ');
  }
  if (target === 'ar' && !/[()]/u.test(source)) text = text.replace(/[()]/gu, '');
  const mark = END_MARK.exec(source)?.[1];
  if (!mark || END_MARK.test(text)) return text;
  const wanted = mark === '\u3002' ? '.' : target === 'ar' && mark === '?' ? '\u061F' : target !== 'ar' && mark === '\u061F' ? '?' : mark;
  return `${text.replace(/[,;:\u060C\u061B]$/u, '')}${wanted}`;
}

/** Decoding stops here even without an end token: a little longer than the input. */
export function maxNewTokens(inputTokens: number): number {
  return Math.min(MODEL_MAX_TOKENS, Math.max(16, Math.ceil(inputTokens * 1.5) + 10));
}

/** The tokens to turn into text: up to the end token, with padding and unknown pieces dropped. */
export function outputTokenIds(
  generated: readonly number[],
  special: { eos: number; pad: number; unk: number | null },
): number[] {
  const out: number[] = [];
  for (const id of generated) {
    if (id === special.eos) break;
    if (id === special.pad || id === special.unk) continue;
    out.push(id);
  }
  return out;
}

/** Decoded text without a stray language token, extra spaces or leftover word markers. */
export function cleanTranslation(text: string): string {
  return text.replace(/>>[A-Za-z_]+<</gu, ' ').replace(/▁/gu, ' ').replace(/\s+/gu, ' ').trim();
}
