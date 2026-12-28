import type { TranslationLanguage } from '@/lib/shared/translation-model';

export type TranslationAnswer =
  | { kind: 'translated'; translation: string }
  /** A first use is still downloading the built-in translator. */
  | { kind: 'downloading'; downloadedBytes: number; totalBytes: number }
  /** `reason` is the server's own wording, such as a limit, when it gave one. */
  | { kind: 'failed'; reason?: string };

export type TranslationQuery = { text: string; source: TranslationLanguage; target: TranslationLanguage };

/** The server's limit for one passage. */
export const TRANSLATION_TEXT_MAX_CHARS = 2_000;

// The same sentence is asked for again as panels open and close; keep recent answers for the page.
const CACHE_MAX = 500;
const cache = new Map<string, string>();
const cacheKey = (query: TranslationQuery) => `${query.source}>${query.target}\u0000${query.text.trim()}`;

export function cachedTranslation(query: TranslationQuery): string | null {
  return cache.get(cacheKey(query)) ?? null;
}

/** Another translation model answers differently, so its choice starts afresh. */
export function forgetTranslations(): void {
  cache.clear();
}

/** Translates one passage with the owner's translation model (the built-in one by default). */
export async function fetchTranslation(query: TranslationQuery, signal?: AbortSignal): Promise<TranslationAnswer> {
  const text = query.text.trim();
  if (!text || text.length > TRANSLATION_TEXT_MAX_CHARS || query.source === query.target) return { kind: 'failed' };
  const key = cacheKey(query);
  const cached = cache.get(key);
  if (cached) return { kind: 'translated', translation: cached };
  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source: query.source, target: query.target }),
      signal,
    });
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (response.status === 503 && body?.code === 'TRANSLATOR_DOWNLOADING') {
      return {
        kind: 'downloading',
        downloadedBytes: Number(body.downloadedBytes) || 0,
        totalBytes: Number(body.totalBytes) || 0,
      };
    }
    const translation = typeof body?.translation === 'string' ? body.translation.trim() : '';
    if (!response.ok || !translation) {
      return typeof body?.error === 'string' ? { kind: 'failed', reason: body.error } : { kind: 'failed' };
    }
    cache.delete(key);
    cache.set(key, translation);
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    return { kind: 'translated', translation };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { kind: 'failed' };
  }
}

/** "Downloading the translator… 40 of 113 MB" while a first use downloads. */
export function translatorDownloadNote(answer: { downloadedBytes: number; totalBytes: number }): string {
  const mb = (bytes: number) => Math.round(bytes / 1_048_576);
  return answer.totalBytes > 0
    ? `Downloading the translator… ${mb(answer.downloadedBytes)} of ${mb(answer.totalBytes)} MB`
    : 'Downloading the translator…';
}
