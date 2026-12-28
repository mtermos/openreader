'use client';

import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '@/hooks/useAuthSession';
import { requestJson } from '@/lib/client/api/http';
import { subscribeOperationEvents } from '@/lib/client/api/operation-events';
import { queryKeys } from '@/lib/client/query-keys';
import type { EditionLanguage, EditionTranslation, LanguageEditionsStatus } from '@/lib/shared/language-editions';

type Snapshot = {
  opId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  progress?: Partial<Pick<EditionTranslation, 'completedParagraphs' | 'totalParagraphs' | 'downloadedBytes' | 'totalBytes'>> & { phase?: EditionTranslation['phase'] };
  error?: { message?: string; code?: string };
};

const statusUrl = (documentId: string) => `/api/documents/${encodeURIComponent(documentId)}/translations`;
const isActive = (translation: EditionTranslation | null | undefined) =>
  translation?.status === 'queued' || translation?.status === 'running';

/**
 * This book's languages: which have a document, and the translated copies
 * being made. A copy's progress comes from its operation's own event stream,
 * never from polling; when it ends, the status and the stored language
 * groups are read again so the new copy can be opened.
 */
export function useLanguageEditions(documentId: string | null) {
  const { data: session } = useAuthSession();
  const sessionId = session?.user?.id ?? 'no-session';
  const queryClient = useQueryClient();
  const queryKey = queryKeys.languageEditions(sessionId, documentId ?? '');
  const query = useQuery({
    queryKey,
    enabled: Boolean(documentId),
    queryFn: ({ signal }) => requestJson<LanguageEditionsStatus>(statusUrl(documentId!), { signal, cache: 'no-store' }, 'Could not load this book\'s languages'),
  });
  const [live, setLive] = useState<Record<string, Snapshot>>({});

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: queryKeys.preferences(sessionId) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, sessionId, documentId]);

  const followed = (query.data?.slots ?? [])
    .map((slot) => slot.translation)
    .filter((translation): translation is EditionTranslation => isActive(translation))
    .map((translation) => translation.operationId)
    .sort()
    .join(',');

  useEffect(() => {
    if (!documentId || !followed) return undefined;
    const stops = followed.split(',').map((operationId) => subscribeOperationEvents(
      `${statusUrl(documentId)}/event-ticket?opId=${encodeURIComponent(operationId)}`,
      {
        operationId,
        onSnapshot: (event) => {
          const snapshot = (JSON.parse(event.data) as { snapshot: Snapshot }).snapshot;
          setLive((current) => ({ ...current, [operationId]: snapshot }));
          if (snapshot.status === 'succeeded' || snapshot.status === 'failed') refresh();
        },
        onError: () => refresh(),
      },
    ));
    return () => stops.forEach((stop) => stop());
  }, [documentId, followed, refresh]);

  const status = query.data ?? null;
  const slots = (status?.slots ?? []).map((slot) => {
    const snapshot = slot.translation ? live[slot.translation.operationId] : undefined;
    if (!slot.translation || !snapshot) return slot;
    const progress = snapshot.progress ?? {};
    return {
      ...slot,
      translation: {
        ...slot.translation,
        status: snapshot.status === 'succeeded' ? 'running' as const : snapshot.status,
        phase: progress.phase ?? slot.translation.phase,
        completedParagraphs: progress.completedParagraphs ?? slot.translation.completedParagraphs,
        totalParagraphs: progress.totalParagraphs ?? slot.translation.totalParagraphs,
        downloadedBytes: progress.downloadedBytes ?? slot.translation.downloadedBytes,
        totalBytes: progress.totalBytes ?? slot.translation.totalBytes,
        error: snapshot.status === 'failed' ? snapshot.error?.message ?? slot.translation.error : slot.translation.error,
      },
    };
  });

  const send = useCallback(async (method: 'POST' | 'DELETE', language: EditionLanguage) => {
    if (!documentId) return;
    const url = method === 'POST' ? statusUrl(documentId) : `${statusUrl(documentId)}?language=${language}`;
    const next = await requestJson<LanguageEditionsStatus>(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify({ language }) } : {}),
    }, method === 'POST' ? 'Could not start the translation' : 'Could not stop the translation');
    queryClient.setQueryData(queryKey, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, queryClient, sessionId]);

  return {
    status: status ? { ...status, slots } : null,
    error: query.error,
    translate: (language: EditionLanguage) => send('POST', language),
    stopTranslation: (language: EditionLanguage) => send('DELETE', language),
    refresh,
  };
}
