import { sentenceSpans } from '@openreader/tts/sentences';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';
import type { WordBankEntry, WordBankLanguage } from '@/lib/shared/word-bank';

export type SentenceTranslation = {
  id: string;
  documentId: string;
  segmentKey: string;
  source: WordBankLanguage;
  target: WordBankLanguage;
  text: string;
  translation: string;
};

/** The longest passage, or translation of one, that is kept. */
export const SENTENCE_TRANSLATION_MAX_CHARS = 1_000;

const LIMIT = 200;
const LANGUAGES = new Set<string>(['en', 'fr', 'ar']);

function language(value: unknown): WordBankLanguage | null {
  return typeof value === 'string' && LANGUAGES.has(value) ? value as WordBankLanguage : null;
}

function fold(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

function translationFrom(value: unknown): SentenceTranslation | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(record.id) ? record.id : '';
  const documentId = typeof record.documentId === 'string' && /^[a-f0-9]{64}$/i.test(record.documentId) ? record.documentId.toLowerCase() : '';
  const segmentKey = typeof record.segmentKey === 'string' ? record.segmentKey.trim().slice(0, 512) : '';
  const source = language(record.source);
  const target = language(record.target);
  const text = typeof record.text === 'string' ? record.text.trim().slice(0, SENTENCE_TRANSLATION_MAX_CHARS) : '';
  const translation = typeof record.translation === 'string' ? record.translation.trim().slice(0, SENTENCE_TRANSLATION_MAX_CHARS) : '';
  if (!id || !documentId || !segmentKey || !source || !target || source === target || !text || !translation) return null;
  return { id, documentId, segmentKey, source, target, text, translation };
}

/** Saved sentence translations. The same sentence in one target language is kept once. */
export function normalizeSentenceTranslations(value: unknown): SentenceTranslation[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const entries: SentenceTranslation[] = [];
  for (const item of value) {
    const entry = translationFrom(item);
    if (!entry) continue;
    const key = `${entry.documentId}:${entry.target}:${fold(entry.text)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
    if (entries.length >= LIMIT) break;
  }
  return entries;
}

export function sentenceTranslationFor(
  entries: readonly SentenceTranslation[],
  documentId: string,
  target: string,
  text: string,
): SentenceTranslation | null {
  const id = documentId.toLowerCase();
  const key = fold(text);
  return entries.find((entry) => entry.documentId === id && entry.target === target && fold(entry.text) === key) ?? null;
}

/**
 * The saved translation of a paragraph read as these segments: one saved for
 * all of it wins, then one for each segment, then one for each of its
 * sentences. Null when any part has none.
 */
export function savedParagraphTranslation(
  entries: readonly SentenceTranslation[],
  documentId: string,
  target: string,
  segments: readonly { text: string }[],
): string | null {
  const saved = (text: string) => sentenceTranslationFor(entries, documentId, target, text)?.translation ?? null;
  const all = (texts: readonly string[], read: (text: string) => string | null) => {
    const parts = texts.map(read);
    return parts.length > 0 && parts.every((part) => part !== null) ? parts.join(' ').trim() || null : null;
  };
  const texts = segments.map((segment) => segment.text);
  return saved(texts.map((text) => text.replace(/\s+/gu, ' ').trim()).filter(Boolean).join(' '))
    ?? all(texts, (text) => saved(text) ?? all(sentenceSpans(text).map((sentence) => sentence.text), saved));
}

/** Replace saved words with their translation. Unknown words stay, so the sentence can be edited. */
export function glossSentence(
  text: string,
  entries: readonly WordBankEntry[],
  source: string | null | undefined,
  target: string | null | undefined,
): string {
  const sourceLanguage = offerReaderLanguage(source);
  const targetLanguage = offerReaderLanguage(target);
  if (!sourceLanguage || !targetLanguage || sourceLanguage === targetLanguage) return '';
  const byWord = new Map<string, string>();
  for (const entry of entries) {
    if (entry.sourceLanguage !== sourceLanguage || entry.targetLanguage !== targetLanguage) continue;
    const key = fold(entry.word);
    if (!byWord.has(key)) byWord.set(key, entry.translation);
  }
  if (byWord.size === 0) return '';
  let replaced = 0;
  const gloss = text.replace(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*/gu, (token) => {
    const translation = byWord.get(fold(token));
    if (!translation) return token;
    replaced += 1;
    return translation;
  });
  return replaced > 0 ? gloss : '';
}
