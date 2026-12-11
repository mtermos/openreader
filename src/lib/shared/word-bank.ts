import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';

export const WORD_BANK_LIMIT = 400;

export type WordBankLanguage = 'en' | 'fr' | 'ar';
export type WordKnowledge = 'new' | 'learning' | 'mastered';

export type WordBankPlace = {
  documentId: string;
  readerType: 'pdf' | 'epub' | 'html';
  segmentKey: string;
};

export type WordBankEntry = {
  id: string;
  sourceLanguage: WordBankLanguage;
  targetLanguage: WordBankLanguage;
  word: string;
  translation: string;
  sentence: string;
  score: number;
  reviewOn: string | null;
  knowledge: WordKnowledge;
  place: WordBankPlace | null;
};

const LANGUAGES = new Set<string>(READER_LANGUAGES.map((language) => language.value));
const KNOWLEDGE = new Set<WordKnowledge>(['new', 'learning', 'mastered']);

function language(value: unknown): WordBankLanguage | null {
  return typeof value === 'string' && LANGUAGES.has(value) ? value as WordBankLanguage : null;
}

function fold(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

function reviewDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== (month ?? 1) - 1 || date.getUTCDate() !== day) return null;
  return value;
}

function entryFrom(value: unknown): WordBankEntry | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const sourceLanguage = language(record.sourceLanguage);
  const targetLanguage = language(record.targetLanguage);
  const word = typeof record.word === 'string' ? record.word.trim().slice(0, 80) : '';
  const translation = typeof record.translation === 'string' ? record.translation.trim().slice(0, 120) : '';
  const id = typeof record.id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(record.id) ? record.id : '';
  if (!id || !sourceLanguage || !targetLanguage || sourceLanguage === targetLanguage || !word || !translation) return null;
  const knowledge = typeof record.knowledge === 'string' && KNOWLEDGE.has(record.knowledge as WordKnowledge)
    ? record.knowledge as WordKnowledge
    : 'new';
  const score = typeof record.score === 'number' && Number.isFinite(record.score)
    ? Math.min(100, Math.max(0, Math.round(record.score)))
    : 0;
  return {
    id,
    sourceLanguage,
    targetLanguage,
    word,
    translation,
    sentence: typeof record.sentence === 'string' ? record.sentence.trim().slice(0, 400) : '',
    score,
    reviewOn: reviewDate(record.reviewOn),
    knowledge,
    place: wordPlace(record.place),
  };
}

function wordPlace(value: unknown): WordBankPlace | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const documentId = typeof record.documentId === 'string' && /^[a-f0-9]{64}$/i.test(record.documentId)
    ? record.documentId.toLowerCase()
    : '';
  const readerType = record.readerType === 'pdf' || record.readerType === 'epub' || record.readerType === 'html'
    ? record.readerType
    : null;
  const segmentKey = typeof record.segmentKey === 'string' ? record.segmentKey.trim() : '';
  if (!documentId || !readerType || !segmentKey || segmentKey.length > 512) return null;
  return { documentId, readerType, segmentKey };
}

/** The reader URL that opens this sentence and plays it. */
export function wordPlacePath(place: WordBankPlace): string {
  return `/${place.readerType}/${place.documentId}?at=${encodeURIComponent(place.segmentKey)}&hear=1`;
}

/** The first word of spoken text, keeping French apostrophes and Arabic letters. */
export function wordFromSpeech(text: string): string {
  return text.match(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*/u)?.[0]?.slice(0, 80) ?? '';
}

/** The saved copy of this word for one language pair. */
export function savedWordMatch(
  entries: readonly WordBankEntry[],
  sourceLanguage: string,
  targetLanguage: string,
  word: string,
): WordBankEntry | null {
  const key = fold(word);
  return entries.find((entry) => entry.sourceLanguage === sourceLanguage && entry.targetLanguage === targetLanguage && fold(entry.word) === key) ?? null;
}

/** Saved words for this account. The same word in one language pair is kept once. */
export function normalizeWordBank(value: unknown): WordBankEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const entries: WordBankEntry[] = [];
  for (const item of value) {
    const entry = entryFrom(item);
    if (!entry) continue;
    const key = `${entry.sourceLanguage}:${entry.targetLanguage}:${fold(entry.word)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
    if (entries.length >= WORD_BANK_LIMIT) break;
  }
  return entries;
}

export type GlossaryGloss = {
  word: string;
  translations: Array<{ language: WordBankLanguage; translation: string }>;
  sentence: string;
};

const KNOWLEDGE_RANK: Record<WordKnowledge, number> = { new: 0, learning: 1, mastered: 2 };

/** The least-settled saved knowledge for a word in the book's language. */
export function knowledgeForWord(
  entries: readonly WordBankEntry[],
  word: string,
  sourceLanguage: string | null | undefined,
): WordKnowledge | null {
  const source = offerReaderLanguage(sourceLanguage);
  if (!source) return null;
  const key = fold(word);
  let best: WordKnowledge | null = null;
  for (const entry of entries) {
    if (entry.sourceLanguage !== source || fold(entry.word) !== key) continue;
    if (!best || KNOWLEDGE_RANK[entry.knowledge] < KNOWLEDGE_RANK[best]) best = entry.knowledge;
  }
  return best;
}

/** The saved translation for a word in the book's language, including its sentence. */
export function glossaryGloss(
  entries: readonly WordBankEntry[],
  word: string,
  sourceLanguage: string | null | undefined,
): GlossaryGloss | null {
  const source = offerReaderLanguage(sourceLanguage);
  if (!source) return null;
  const key = fold(word);
  const matches = entries.filter((entry) => entry.sourceLanguage === source && fold(entry.word) === key);
  if (matches.length === 0) return null;
  return {
    word: matches[0]?.word ?? word,
    translations: matches.map((entry) => ({ language: entry.targetLanguage, translation: entry.translation })),
    sentence: matches.find((entry) => entry.sentence)?.sentence ?? '',
  };
}

/** A text file of the bank: word, translation, and sentence. */
export function wordBankText(entries: readonly WordBankEntry[]): string {
  const lines = ['word\ttranslation\tsentence'];
  for (const entry of entries) {
    lines.push([entry.word, entry.translation, entry.sentence].map((field) => field.replace(/[\t\r\n]+/g, ' ')).join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

/** Up to four words around the spoken word, so a phrase can be saved with its sentence. */
export function phraseAroundSpeech(sentence: string, word: string): string {
  const tokens = sentence.match(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*/gu) ?? [];
  const target = fold(word);
  const index = tokens.findIndex((token) => fold(token) === target);
  if (index < 0) return word.slice(0, 80);
  const start = Math.max(0, index - 1);
  const end = Math.min(tokens.length, start + 4);
  return tokens.slice(start, end).join(' ').slice(0, 80);
}

function blankWord(sentence: string, word: string): string {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'iu');
  return pattern.test(sentence) ? sentence.replace(pattern, '_____') : `${sentence} (_____)`;
}

/** A worksheet with the saved word removed, and the answers after the sentences. */
export function clozeWorksheet(entries: readonly WordBankEntry[]): string {
  const prompts = entries.map((entry, index) => {
    const sentence = entry.sentence.trim();
    const line = sentence ? blankWord(sentence, entry.word) : '_____';
    return `${index + 1}. ${line}`;
  });
  const answers = entries.map((entry, index) => `${index + 1}. ${entry.word} — ${entry.translation}`);
  return `${prompts.join('\n')}\n\nAnswers\n${answers.join('\n')}\n`;
}

export type WordBankSummary = {
  total: number;
  new: number;
  learning: number;
  mastered: number;
  /** Words with no review date, or a date that has arrived. */
  due: number;
};

/** How the saved words divide by knowledge, and how many are due on `today` (YYYY-MM-DD). */
export function wordBankSummary(entries: readonly WordBankEntry[], today: string): WordBankSummary {
  const summary: WordBankSummary = { total: entries.length, new: 0, learning: 0, mastered: 0, due: 0 };
  for (const entry of entries) {
    summary[entry.knowledge] += 1;
    if (entry.reviewOn === null || entry.reviewOn <= today) summary.due += 1;
  }
  return summary;
}

/** Words whose word, translation, or sentence contains the query, ignoring case and accents. */
export function filterWordBank(
  entries: readonly WordBankEntry[],
  query: string,
  knowledge: WordKnowledge | 'all',
): WordBankEntry[] {
  const needle = fold(query.trim());
  return entries.filter((entry) => (
    (knowledge === 'all' || entry.knowledge === knowledge)
    && (!needle || [entry.word, entry.translation, entry.sentence].some((field) => fold(field).includes(needle)))
  ));
}

/** New, then learning, then mastered, then new again. */
export function nextWordKnowledge(knowledge: WordKnowledge): WordKnowledge {
  return knowledge === 'new' ? 'learning' : knowledge === 'learning' ? 'mastered' : 'new';
}

function ankiField(value: string): string {
  return value.replace(/[\t\r\n]+/g, ' ').trim();
}

/**
 * A tab-separated deck Anki imports as it is: the word in front, the
 * translation behind, the sentence as a third field, and the pair as a tag.
 */
export function ankiDeckText(entries: readonly WordBankEntry[]): string {
  const lines = ['#separator:tab', '#html:false', '#columns:Front\tBack\tSentence\tTags', '#tags column:4'];
  for (const entry of entries) {
    lines.push([
      ankiField(entry.word),
      ankiField(entry.translation),
      ankiField(entry.sentence),
      `openreader ${entry.sourceLanguage}-${entry.targetLanguage}`,
    ].join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Adds a word list to the bank for one language pair. A word already saved for
 * that pair keeps its score and review date, and counts as skipped. So does
 * anything that does not fit once the bank is full.
 */
export function importWordList(
  bank: readonly WordBankEntry[],
  pairs: readonly { word: string; translation: string; sentence: string }[],
  sourceLanguage: WordBankLanguage,
  targetLanguage: WordBankLanguage,
  newId: () => string,
): { entries: WordBankEntry[]; added: number; skipped: number } {
  const incoming = pairs.map((pair) => ({
    id: newId(),
    sourceLanguage,
    targetLanguage,
    word: pair.word,
    translation: pair.translation,
    sentence: pair.sentence,
    score: 0,
    reviewOn: null,
    knowledge: 'new',
    place: null,
  }));
  const kept = new Set(bank.map((entry) => entry.id));
  // The bank goes first, so its copy of a repeated word is the one that stays.
  const entries = normalizeWordBank([...bank, ...incoming]);
  const added = entries.filter((entry) => !kept.has(entry.id)).length;
  return { entries, added, skipped: pairs.length - added };
}
