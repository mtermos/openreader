/**
 * The text of a translated copy. Every paragraph of the source plan becomes
 * exactly one block of the copy, in order, so paragraph N lines up across the
 * source and each of its copies. A paragraph that opens a chapter of the
 * source's outline stays a Markdown heading, so the copy's chapters line up too.
 */
import { createHash } from 'node:crypto';
import { deriveChapters, type OutlineEntry } from '@openreader/tts/chapters';
import { parseHtmlBlocks } from '@openreader/tts/html-blocks';
import { planParagraphs } from '@openreader/tts/paragraphs';
import type { TTSSegmentLocator } from '@openreader/tts/types';
import { splitTranslationText, TRANSLATION_TEXT_MAX_CHARS } from '../inference/translation/text';

export type CopyParagraph = {
  text: string;
  /** Markdown heading level, or null for an ordinary paragraph. */
  heading: number | null;
};

export type CopyFormat = 'md' | 'txt';

type PlanSegment = { ordinal: number; text: string; locator: TTSSegmentLocator | null };

/** A heading longer than this is prose that happens to open a chapter. */
const HEADING_MAX_CHARS = 160;

const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim();
const comparable = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function namesChapter(text: string, title: string): boolean {
  if (text.length > HEADING_MAX_CHARS) return false;
  const a = comparable(text);
  const b = comparable(title);
  return a.length > 0 && b.length > 0 && (a === b || a.includes(b) || b.includes(a));
}

/** The source plan as paragraphs, headings marked where its outline names a chapter. */
export function sourceParagraphs(
  segments: readonly PlanSegment[],
  outline: readonly OutlineEntry[],
  title: string,
): CopyParagraph[] {
  const paragraphs = planParagraphs(segments);
  const headings = new Map<number, { title: string; depth: number }>();
  if (outline.length > 0) {
    const chapters = deriveChapters(segments.map((segment) => ({
      ordinal: segment.ordinal,
      text: segment.text,
      ownerLocator: segment.locator,
    })), outline, title);
    for (const chapter of chapters) headings.set(chapter.startOrdinal, { title: chapter.title, depth: chapter.depth });
  }
  return paragraphs.map((paragraph) => {
    const text = oneLine(paragraph.map((segment) => segment.text).join(' '));
    const chapter = headings.get(paragraph[0].ordinal);
    return {
      text,
      heading: chapter && namesChapter(text, chapter.title) ? Math.min(6, chapter.depth + 1) : null,
    };
  });
}

/** Only text with letters goes to the translator; a scene break or a number is kept as it is. */
export function isTranslatable(text: string): boolean {
  return /\p{L}/u.test(text);
}

/**
 * Pieces of at most one translator request. A paragraph longer than that is
 * cut between sentences (or, for a run-on sentence, at a clause or a space).
 */
export function translationChunks(text: string, max = TRANSLATION_TEXT_MAX_CHARS): string[] {
  const line = oneLine(text);
  if (line.length <= max) return line ? [line] : [];
  const chunks: string[] = [];
  let current = '';
  for (const piece of splitTranslationText(line).flat()) {
    if (current && current.length + 1 + piece.length > max) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current} ${piece}` : piece;
  }
  if (current) chunks.push(current);
  return chunks;
}

// A line opening with one of these would become a list, quote, rule, table
// or heading instead of a paragraph. An invisible word joiner keeps it a paragraph.
const BLOCK_MARKER = /^(?:[#>*+\-=_|~`]|\d+[.)](?:\s|$))/u;
const WORD_JOINER = '⁠';

function markdownLine(paragraph: CopyParagraph): string {
  const text = oneLine(paragraph.text);
  if (paragraph.heading) return `${'#'.repeat(paragraph.heading)} ${text}`;
  return BLOCK_MARKER.test(text) ? `${WORD_JOINER}${text}` : text;
}

export function copyText(paragraphs: readonly CopyParagraph[], format: CopyFormat): string {
  const lines = paragraphs.map((paragraph) => (format === 'md' ? markdownLine(paragraph) : oneLine(paragraph.text)));
  return `${lines.join('\n\n')}\n`;
}

/** The blocks the reader will read from this text, which become the copy's paragraphs. */
export function copyBlockCount(text: string, format: CopyFormat): number {
  return parseHtmlBlocks(text, format === 'txt').filter((block) => block.plainText.trim()).length;
}

/**
 * The copy's file. Markdown when the source has chapter headings, plain text
 * otherwise. Should Markdown ever read the text as a different number of
 * blocks, plain text is used, which splits only at blank lines.
 */
export function buildTranslatedCopy(paragraphs: readonly CopyParagraph[]): {
  format: CopyFormat;
  text: string;
  bytes: Buffer;
  documentId: string;
} {
  if (paragraphs.length === 0) throw new Error('A translated copy needs at least one paragraph');
  if (paragraphs.some((paragraph) => !oneLine(paragraph.text))) throw new Error('A translated paragraph is empty');
  const formats: CopyFormat[] = paragraphs.some((paragraph) => paragraph.heading) ? ['md', 'txt'] : ['txt'];
  for (const format of formats) {
    const text = copyText(paragraphs, format);
    if (copyBlockCount(text, format) !== paragraphs.length) continue;
    const bytes = Buffer.from(text, 'utf8');
    return { format, text, bytes, documentId: createHash('sha256').update(bytes).digest('hex') };
  }
  throw new Error('The translated copy does not keep one block per paragraph');
}
