import { deriveChapters, type ChapterSegment, type OutlineEntry } from '@openreader/tts/chapters';
import { paragraphStart, type ParagraphSegment } from '@openreader/tts/paragraphs';
import type { ReadingPosition } from '@/lib/shared/reading-position';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';

/**
 * One book in up to three languages. Each member is a document of the
 * library; a translated copy names the document it was translated from, which
 * is what lets the reader move between copies paragraph by paragraph. A book
 * paired by hand keeps no such link and moves by chapter.
 */
export const EDITION_LANGUAGES = ['fr', 'en', 'ar'] as const;
export type EditionLanguage = (typeof EDITION_LANGUAGES)[number];

export type EditionMember = {
  documentId: string;
  /** Null for a book paired by hand: its document's own language decides. */
  language: EditionLanguage | null;
  /** The member this copy was translated from, or null. */
  translatedFrom: string | null;
};

export type LanguageEditionGroup = {
  id: string;
  members: EditionMember[];
};

const GROUP_LIMIT = 200;
const MEMBER_LIMIT = 3;

export function isEditionLanguage(value: unknown): value is EditionLanguage {
  return typeof value === 'string' && (EDITION_LANGUAGES as readonly string[]).includes(value);
}

function documentId(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : '';
}

function groupId(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(value) ? value : '';
}

/**
 * At most three members, a document in one group only (the first one listed
 * wins), each language at most once, and a copy's source inside its group. A
 * group left with one member is dropped.
 */
export function normalizeLanguageEditions(value: unknown): LanguageEditionGroup[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const groups: LanguageEditionGroup[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = groupId(record.id);
    if (!id || !Array.isArray(record.members)) continue;
    const members: EditionMember[] = [];
    const languages = new Set<EditionLanguage>();
    for (const raw of record.members) {
      if (!raw || typeof raw !== 'object' || members.length >= MEMBER_LIMIT) continue;
      const member = raw as Record<string, unknown>;
      const memberId = documentId(member.documentId);
      if (!memberId || seen.has(memberId)) continue;
      const language = isEditionLanguage(member.language) && !languages.has(member.language) ? member.language : null;
      if (language) languages.add(language);
      seen.add(memberId);
      members.push({ documentId: memberId, language, translatedFrom: documentId(member.translatedFrom) || null });
    }
    const ids = new Set(members.map((member) => member.documentId));
    for (const member of members) {
      if (member.translatedFrom && (!ids.has(member.translatedFrom) || member.translatedFrom === member.documentId)) member.translatedFrom = null;
    }
    if (members.length < 2) {
      for (const member of members) seen.delete(member.documentId);
      continue;
    }
    groups.push({ id, members });
    if (groups.length >= GROUP_LIMIT) break;
  }
  return groups;
}

/**
 * The `editionPairs` preference this replaced linked two books. Each pair
 * becomes a group whose languages come from the documents themselves, and
 * which moves by chapter, as the pair did.
 */
export function languageEditionsFromPairs(value: unknown): LanguageEditionGroup[] {
  if (!Array.isArray(value)) return [];
  return normalizeLanguageEditions(value.map((item) => {
    const record = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    return {
      id: record.id,
      members: [
        { documentId: record.documentId, language: null, translatedFrom: null },
        { documentId: record.pairedId, language: null, translatedFrom: null },
      ],
    };
  }));
}

export function editionGroupOf(groups: readonly LanguageEditionGroup[], id: string): LanguageEditionGroup | null {
  const key = documentId(id);
  return key ? groups.find((group) => group.members.some((member) => member.documentId === key)) ?? null : null;
}

/** A member's language: the one recorded, else its document's. */
export function memberLanguage(member: EditionMember, documentLanguage: string | null | undefined): EditionLanguage | null {
  if (member.language) return member.language;
  const offered = offerReaderLanguage(documentLanguage);
  return isEditionLanguage(offered) ? offered : null;
}

function withoutMember(groups: readonly LanguageEditionGroup[], id: string): LanguageEditionGroup[] {
  return groups.map((group) => ({
    ...group,
    members: group.members
      .filter((member) => member.documentId !== id)
      .map((member) => (member.translatedFrom === id ? { ...member, translatedFrom: null } : member)),
  }));
}

/**
 * Records a translated copy beside its source. A copy already recorded for
 * that language leaves the group; the source's group is created when needed.
 */
export function rememberTranslatedCopy(
  groups: readonly LanguageEditionGroup[],
  input: { sourceId: string; sourceLanguage: EditionLanguage; copyId: string; copyLanguage: EditionLanguage; newGroupId: string },
): LanguageEditionGroup[] {
  const sourceId = documentId(input.sourceId);
  const copyId = documentId(input.copyId);
  if (!sourceId || !copyId || sourceId === copyId) return normalizeLanguageEditions(groups);
  let next = withoutMember(groups, copyId);
  const existing = editionGroupOf(next, sourceId);
  if (!existing) {
    return normalizeLanguageEditions([{
      id: input.newGroupId,
      members: [
        { documentId: sourceId, language: input.sourceLanguage, translatedFrom: null },
        { documentId: copyId, language: input.copyLanguage, translatedFrom: sourceId },
      ],
    }, ...next]);
  }
  const replaced = existing.members.find((member) => member.documentId !== sourceId && member.language === input.copyLanguage);
  if (replaced) next = withoutMember(next, replaced.documentId);
  next = next.map((group) => (group.id !== existing.id ? group : {
    ...group,
    members: [
      ...group.members.map((member) => (member.documentId === sourceId && !member.language
        ? { ...member, language: input.sourceLanguage } : member)),
      { documentId: copyId, language: input.copyLanguage, translatedFrom: sourceId },
    ],
  }));
  return normalizeLanguageEditions(next);
}

/** Adds a book chosen by hand to this book's group. A full group keeps its members. */
export function rememberEditionPair(
  groups: readonly LanguageEditionGroup[],
  input: { documentId: string; pairedId: string; pairedLanguage: EditionLanguage | null; newGroupId: string },
): LanguageEditionGroup[] {
  const left = documentId(input.documentId);
  const right = documentId(input.pairedId);
  if (!left || !right || left === right) return normalizeLanguageEditions(groups);
  const current = editionGroupOf(groups, left);
  if (current && current.members.length >= MEMBER_LIMIT) return normalizeLanguageEditions(groups);
  const next = withoutMember(groups, right);
  const group = editionGroupOf(next, left);
  const paired: EditionMember = {
    documentId: right,
    language: input.pairedLanguage && !group?.members.some((member) => member.language === input.pairedLanguage) ? input.pairedLanguage : null,
    translatedFrom: null,
  };
  if (!group) {
    return normalizeLanguageEditions([{
      id: input.newGroupId,
      members: [{ documentId: left, language: null, translatedFrom: null }, paired],
    }, ...next]);
  }
  return normalizeLanguageEditions(next.map((item) => (item.id === group.id ? { ...item, members: [...item.members, paired] } : item)));
}

/** Takes a book out of its group. The rest of the group stays together. */
export function forgetEdition(groups: readonly LanguageEditionGroup[], id: string): LanguageEditionGroup[] {
  const key = documentId(id);
  return key ? normalizeLanguageEditions(withoutMember(groups, key)) : normalizeLanguageEditions(groups);
}

/** Copies of one source (or a copy and its source) line up paragraph by paragraph. */
export function editionsAlignByParagraph(group: LanguageEditionGroup, fromId: string, toId: string): boolean {
  const from = group.members.find((member) => member.documentId === fromId);
  const to = group.members.find((member) => member.documentId === toId);
  if (!from || !to || from === to) return false;
  return from.translatedFrom === to.documentId
    || to.translatedFrom === from.documentId
    || (from.translatedFrom !== null && from.translatedFrom === to.translatedFrom);
}

/** The chapter containing this sentence, or the first chapter. */
export function chapterIndexAt(
  chapters: readonly { startOrdinal: number; endOrdinal: number }[],
  ordinal: number,
): number {
  const index = chapters.findIndex((chapter) => ordinal >= chapter.startOrdinal && ordinal <= chapter.endOrdinal);
  return index >= 0 ? index : 0;
}

type PositionSegment = { ordinal: number; segmentKey: string | null; text: string; locator: ChapterSegment['ownerLocator'] };

/** The first sentence of a chapter, counted from zero. Null when the book has no such chapter. */
export function chapterStartPosition(
  segments: readonly PositionSegment[],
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

/** The first sentence of a paragraph, counted from zero; past the end, the last paragraph. */
export function paragraphStartPosition(
  segments: readonly (ParagraphSegment & { segmentKey: string | null })[],
  paragraphIndex: number,
): ReadingPosition | null {
  const segment = paragraphStart(segments, paragraphIndex);
  return segment ? { segmentKey: segment.segmentKey, segmentOrdinal: segment.ordinal } : null;
}

/**
 * Opens another edition at the same place: the same paragraph for a
 * translated copy, else the same chapter. `play` keeps narration going there.
 * Paragraph and chapter numbers in the URL start at 1.
 */
export function editionPath(
  document: { id: string; type: string },
  place: { paragraph: number } | { chapter: number },
  play = false,
): string | null {
  const reader = document.type === 'pdf' || document.type === 'epub' || document.type === 'html' ? document.type : null;
  if (!reader || !documentId(document.id)) return null;
  const params = new URLSearchParams();
  if ('paragraph' in place) params.set('paragraph', String(Math.max(0, Math.floor(place.paragraph)) + 1));
  else params.set('chapter', String(Math.max(0, Math.floor(place.chapter)) + 1));
  if (play) params.set('hear', '1');
  return `/${reader}/${document.id.toLowerCase()}?${params.toString()}`;
}

/** A translated copy being made: the worker operation's state, for the language switch. */
export type EditionTranslation = {
  operationId: string;
  status: 'queued' | 'running' | 'failed';
  phase: 'downloading_model' | 'translating' | 'saving' | null;
  completedParagraphs: number;
  totalParagraphs: number;
  downloadedBytes: number | null;
  totalBytes: number | null;
  error: string | null;
};

/** One language of the switch: its document when there is one, else a copy being made. */
export type EditionSlot = {
  language: EditionLanguage;
  document: { id: string; name: string; type: string } | null;
  /** Opening it lands on the same paragraph (a translated copy), else the same chapter. */
  aligned: boolean;
  translation: EditionTranslation | null;
};

export type LanguageEditionsStatus = {
  documentId: string;
  /** This document's language, or null when it is none of the three. */
  language: EditionLanguage | null;
  /** The language copies are translated from: the original's. */
  originalLanguage: EditionLanguage | null;
  slots: EditionSlot[];
  /** Editions paired by hand whose language is unknown or taken. They move by chapter. */
  others: { id: string; name: string; type: string }[];
};

/** A translated copy's text: paragraph N is the translation of the source's paragraph N. */
export type TranslatedCopyText = { documentId: string; paragraphs: string[] };

export const EDITION_LANGUAGE_NAMES: Record<EditionLanguage, string> = { en: 'English', fr: 'Français', ar: 'العربية' };

/** Percent of a copy translated, for "Translating… 34%". */
export function translationPercent(translation: Pick<EditionTranslation, 'completedParagraphs' | 'totalParagraphs'>): number {
  if (translation.totalParagraphs <= 0) return 0;
  return Math.min(100, Math.floor((translation.completedParagraphs / translation.totalParagraphs) * 100));
}
