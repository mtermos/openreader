import {
  bilingualExportIdentity,
  bilingualExportPieces,
  normalizeBilingualExport,
  type BilingualExport,
  type BilingualExportClip,
  type BilingualExportPiece,
} from '@openreader/tts/bilingual-export';
import { sentenceTranslationFor, type SentenceTranslation } from '@/lib/shared/sentence-translation';

export {
  bilingualExportIdentity,
  bilingualExportPieces,
  normalizeBilingualExport,
  type BilingualExport,
  type BilingualExportClip,
  type BilingualExportPiece,
};

type ExportSentence = {
  ordinal: number;
  text: string;
  ownerSourceKey: string;
};

function paragraphGroups(sentences: readonly ExportSentence[]): ExportSentence[][] {
  const ordered = [...sentences].sort((left, right) => left.ordinal - right.ordinal);
  const groups: ExportSentence[][] = [];
  let index = 0;
  while (index < ordered.length) {
    const key = ordered[index].ownerSourceKey;
    if (!key) {
      groups.push([ordered[index]]);
      index += 1;
      continue;
    }
    let end = index;
    while (end + 1 < ordered.length && ordered[end + 1].ownerSourceKey === key) end += 1;
    groups.push(ordered.slice(index, end + 1));
    index = end + 1;
  }
  return groups;
}

function spokenText(sentences: readonly ExportSentence[]): string {
  return sentences.map((sentence) => sentence.text.replace(/\s+/gu, ' ').trim()).filter(Boolean).join(' ');
}

/**
 * One clip after the last sentence of each paragraph that has a saved
 * translation. A paragraph with a missing sentence stays in the source voice.
 */
export function bilingualExportClips(
  sentences: readonly ExportSentence[],
  translations: readonly SentenceTranslation[],
  documentId: string,
  target: string,
  limit = 120,
): BilingualExportClip[] {
  if (target !== 'en' && target !== 'fr' && target !== 'ar') return [];
  const clips: BilingualExportClip[] = [];
  for (const group of paragraphGroups(sentences)) {
    if (clips.length >= limit) break;
    const whole = sentenceTranslationFor(translations, documentId, target, spokenText(group));
    let text = whole?.translation ?? '';
    if (!text) {
      const parts: string[] = [];
      let complete = true;
      for (const sentence of group) {
        const saved = sentenceTranslationFor(translations, documentId, target, sentence.text);
        if (!saved) {
          complete = false;
          break;
        }
        parts.push(saved.translation);
      }
      text = complete ? parts.join(' ').trim() : '';
    }
    text = text.replace(/\s+/gu, ' ').trim().slice(0, 400);
    if (!text) continue;
    clips.push({ afterOrdinal: group[group.length - 1].ordinal, text });
  }
  return clips;
}
