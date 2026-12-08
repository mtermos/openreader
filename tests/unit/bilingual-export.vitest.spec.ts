import { describe, expect, test } from 'vitest';
import { buildTtsPlaybackExportArtifactId } from '@openreader/tts/playback-scope';
import {
  bilingualExportIdentity,
  bilingualExportPieces,
  normalizeBilingualExport,
  readBilingualExport,
} from '@openreader/tts/bilingual-export';
import { bilingualExportClips } from '@/lib/shared/bilingual-export';
import type { SentenceTranslation } from '@/lib/shared/sentence-translation';

const documentId = 'c'.repeat(64);
const sentences = [
  { ordinal: 0, text: 'Première phrase.', ownerSourceKey: 'p1' },
  { ordinal: 1, text: 'Deuxième phrase.', ownerSourceKey: 'p1' },
  { ordinal: 2, text: 'Seule.', ownerSourceKey: 'p2' },
];

function saved(text: string, translation: string): SentenceTranslation {
  return {
    id: `sentence-${translation.length}-en`,
    documentId,
    segmentKey: 'sentence/1',
    source: 'fr',
    target: 'en',
    text,
    translation,
  };
}

const scope = {
  storageUserId: 'user',
  documentId,
  documentVersion: 1,
  readerType: 'html' as const,
  settingsHash: 'hash',
  planObjectKey: 'plans/book.json',
  format: 'mp3' as const,
  speed: 1,
};

describe('bilingual audiobook export', () => {
  test('speaks the source paragraph, then its saved translation', () => {
    const clips = bilingualExportClips(sentences, [
      saved('Première phrase.', 'First sentence.'),
      saved('Deuxième phrase.', 'Second sentence.'),
    ], documentId, 'en');
    expect(clips).toEqual([{ afterOrdinal: 1, text: 'First sentence. Second sentence.' }]);
    expect(bilingualExportPieces([0, 1, 2], clips)).toEqual([
      { kind: 'source', ordinal: 0 },
      { kind: 'source', ordinal: 1 },
      { kind: 'translation', afterOrdinal: 1, text: 'First sentence. Second sentence.' },
      { kind: 'source', ordinal: 2 },
    ]);
  });

  test('keeps a paragraph in the source voice when a sentence has no translation', () => {
    expect(bilingualExportClips(sentences, [
      saved('Première phrase.', 'First sentence.'),
    ], documentId, 'en')).toEqual([]);
  });

  test('a normal audiobook id stays stable, and a translation track gets its own', () => {
    const plain = buildTtsPlaybackExportArtifactId(scope);
    expect(buildTtsPlaybackExportArtifactId({ ...scope })).toBe(plain);
    expect(buildTtsPlaybackExportArtifactId({ ...scope, chapterIndex: 2 })).not.toBe(plain);
    const bilingual = { target: 'en' as const, clips: [{ afterOrdinal: 1, text: 'Hello' }] };
    const withTranslation = buildTtsPlaybackExportArtifactId({
      ...scope,
      bilingualKey: bilingualExportIdentity(bilingual),
    });
    expect(withTranslation).not.toBe(plain);
    expect(buildTtsPlaybackExportArtifactId({
      ...scope,
      bilingualKey: bilingualExportIdentity({ target: 'en', clips: [{ afterOrdinal: 1, text: 'Hello again' }] }),
    })).not.toBe(withTranslation);
  });

  test('refuses a translation track that is not a list of paragraphs', () => {
    expect(normalizeBilingualExport({ target: 'en', clips: [] })).toBeNull();
    expect(normalizeBilingualExport({ target: 'de', clips: [{ afterOrdinal: 0, text: 'Hi' }] })).toBeNull();
    expect(normalizeBilingualExport({
      target: 'en',
      clips: [{ afterOrdinal: 1, text: 'Hi' }, { afterOrdinal: 1, text: 'Again' }],
    })).toBeNull();
    expect(readBilingualExport('{"voice":"af_heart"}')).toBeNull();
    expect(() => readBilingualExport('{"bilingualExport":{"target":"en","clips":[]}}')).toThrow(/invalid/);
  });
});
