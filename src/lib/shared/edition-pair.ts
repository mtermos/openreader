import { deriveChapters, type ChapterSegment, type OutlineEntry } from '@openreader/tts/chapters';
import type { ReadingPosition } from '@/lib/shared/reading-position';

export type EditionPair = {
  id: string;
  documentId: string;
  pairedId: string;
};

const PAIR_LIMIT = 40;

function documentId(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : '';
}

function pairFrom(value: unknown): EditionPair | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(record.id) ? record.id : '';
  const left = documentId(record.documentId);
  const right = documentId(record.pairedId);
  if (!id || !left || !right || left === right) return null;
  return { id, documentId: left, pairedId: right };
}

/** One partner for a book. A book is only in one pair. */
export function normalizeEditionPairs(value: unknown): EditionPair[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const pairs: EditionPair[] = [];
  for (const item of value) {
    const pair = pairFrom(item);
    if (!pair || seen.has(pair.documentId) || seen.has(pair.pairedId)) continue;
    seen.add(pair.documentId);
    seen.add(pair.pairedId);
    pairs.push(pair);
    if (pairs.length >= PAIR_LIMIT) break;
  }
  return pairs;
}

export function pairedDocumentId(pairs: readonly EditionPair[], documentIdValue: string): string | null {
  const id = documentId(documentIdValue);
  if (!id) return null;
  const pair = pairs.find((item) => item.documentId === id || item.pairedId === id);
  if (!pair) return null;
  return pair.documentId === id ? pair.pairedId : pair.documentId;
}

export function rememberEditionPair(pairs: readonly EditionPair[], documentIdValue: string, pairedIdValue: string, id: string): EditionPair[] {
  const left = documentId(documentIdValue);
  const right = documentId(pairedIdValue);
  if (!left || !right || left === right) return normalizeEditionPairs(pairs);
  const kept = pairs.filter((pair) => pair.documentId !== left && pair.pairedId !== left && pair.documentId !== right && pair.pairedId !== right);
  return normalizeEditionPairs([{ id, documentId: left, pairedId: right }, ...kept]);
}

export function forgetEditionPair(pairs: readonly EditionPair[], documentIdValue: string): EditionPair[] {
  const id = documentId(documentIdValue);
  return pairs.filter((pair) => pair.documentId !== id && pair.pairedId !== id);
}

/** The chapter containing this sentence, or the first chapter. */
export function chapterIndexAt(
  chapters: readonly { startOrdinal: number; endOrdinal: number }[],
  ordinal: number,
): number {
  const index = chapters.findIndex((chapter) => ordinal >= chapter.startOrdinal && ordinal <= chapter.endOrdinal);
  return index >= 0 ? index : 0;
}

/** The first sentence of a chapter, counted from zero. Null when the book has no such chapter. */
export function chapterStartPosition(
  segments: readonly { ordinal: number; segmentKey: string | null; text: string; locator: ChapterSegment['ownerLocator'] }[],
  outline: readonly OutlineEntry[],
  title: string,
  chapterIndex: number,
): ReadingPosition | null {
  if (!Number.isInteger(chapterIndex) || chapterIndex < 0 || segments.length === 0) return null;
  const chapters = deriveChapters(segments.map((segment) => ({
    ordinal: segment.ordinal,
    text: segment.text,
    ownerLocator: segment.locator,
  })), outline, title);
  const chapter = chapters[chapterIndex];
  const segment = chapter ? segments.find((item) => item.ordinal === chapter.startOrdinal) : undefined;
  return segment ? { segmentKey: segment.segmentKey, segmentOrdinal: segment.ordinal } : null;
}

/** Opens the paired book at the same chapter. The chapter number in the URL starts at 1. */
export function editionChapterPath(document: { id: string; type: string }, chapterIndex: number): string | null {
  const reader = document.type === 'pdf' || document.type === 'epub' || document.type === 'html' ? document.type : null;
  if (!reader || !documentId(document.id)) return null;
  return `/${reader}/${document.id.toLowerCase()}?chapter=${Math.max(0, Math.floor(chapterIndex)) + 1}`;
}
