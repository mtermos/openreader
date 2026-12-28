export type BilingualExportClip = {
  afterOrdinal: number;
  text: string;
};

export type BilingualExport = {
  target: 'en' | 'fr' | 'ar';
  clips: BilingualExportClip[];
};

export type BilingualExportPiece =
  | { kind: 'source'; ordinal: number }
  | { kind: 'translation'; afterOrdinal: number; text: string };

export const BILINGUAL_EXPORT_CLIP_LIMIT = 120;

const LANGUAGES = new Set<string>(['en', 'fr', 'ar']);

/** Stable identity for the translation track. Omitted from a normal audiobook. */
export function bilingualExportIdentity(request: BilingualExport): string {
  return `${request.target}\n${request.clips.map((clip) => `${clip.afterOrdinal}\t${clip.text}`).join('\n')}`;
}

/** Source audio, then that paragraph's translation, in plan order. */
export function bilingualExportPieces(
  ordinals: readonly number[],
  clips: readonly BilingualExportClip[],
): BilingualExportPiece[] {
  const byOrdinal = new Map<number, BilingualExportClip>();
  for (const clip of clips) {
    if (!byOrdinal.has(clip.afterOrdinal)) byOrdinal.set(clip.afterOrdinal, clip);
  }
  const pieces: BilingualExportPiece[] = [];
  for (const ordinal of ordinals) {
    pieces.push({ kind: 'source', ordinal });
    const clip = byOrdinal.get(ordinal);
    if (clip) pieces.push({ kind: 'translation', afterOrdinal: clip.afterOrdinal, text: clip.text });
  }
  return pieces;
}

/** Accepts a bilingual export, or null when the value is not one. */
export function normalizeBilingualExport(value: unknown): BilingualExport | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.target !== 'string' || !LANGUAGES.has(record.target)) return null;
  if (!Array.isArray(record.clips) || record.clips.length === 0 || record.clips.length > BILINGUAL_EXPORT_CLIP_LIMIT) return null;
  const clips: BilingualExportClip[] = [];
  const seen = new Set<number>();
  for (const clip of record.clips) {
    if (!clip || typeof clip !== 'object' || Array.isArray(clip)) return null;
    const row = clip as Record<string, unknown>;
    const afterOrdinal = row.afterOrdinal;
    const text = typeof row.text === 'string' ? row.text.replace(/\s+/gu, ' ').trim().slice(0, 1_000) : '';
    if (typeof afterOrdinal !== 'number' || !Number.isInteger(afterOrdinal) || afterOrdinal < 0 || afterOrdinal > 1_000_000) return null;
    if (!text || seen.has(afterOrdinal)) return null;
    seen.add(afterOrdinal);
    clips.push({ afterOrdinal, text });
  }
  return { target: record.target as BilingualExport['target'], clips };
}

/**
 * Reads the translation track from an export's settings. A normal export has
 * none. A present but unusable track is refused so the file cannot be the
 * source audio under a bilingual id.
 */
export function readBilingualExport(settingsJson: unknown): BilingualExport | null {
  let value: unknown = settingsJson;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = (value as Record<string, unknown>).bilingualExport;
  if (raw === undefined) return null;
  const parsed = normalizeBilingualExport(raw);
  if (!parsed) throw new Error('TTS playback export translation is invalid');
  return parsed;
}
