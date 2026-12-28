'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useConfig } from '@/contexts/ConfigContext';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useToday } from '@/hooks/useToday';
import { getStudySummary, postStudyEntries } from '@/lib/client/api/study';
import { queryKeys } from '@/lib/client/query-keys';
import { StudyRecorder } from '@/lib/client/study/study-recorder';
import { studyMomentText } from '@/lib/shared/progress-text';
import type { StudySummary } from '@/lib/shared/study-progress';

type StudyProgressContextValue = {
  today: string;
  /** Undefined until the first load. */
  summary: StudySummary | undefined;
  failed: boolean;
  retry: () => void;
  goalMinutes: number;
  /** Takes listening time and answers. Send with `flush`. */
  recorder: StudyRecorder;
};

const StudyProgressContext = createContext<StudyProgressContextValue | null>(null);

/**
 * The one owner of study progress on a page: what the server has, what is
 * waiting to be sent, and the note when a goal or milestone is reached.
 */
export function StudyProgressProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useAuthSession();
  const sessionId = session?.user?.id ?? null;
  const today = useToday();
  const queryClient = useQueryClient();
  const { listeningGoalMinutes } = useConfig();
  const { language } = useInterfaceLanguage();

  const query = useQuery({
    queryKey: queryKeys.studyProgress(sessionId ?? 'no-session', today),
    queryFn: ({ signal }) => getStudySummary(today, { signal }),
    enabled: !isPending && sessionId !== null,
    placeholderData: keepPreviousData,
    // Another tab may have been playing.
    refetchOnWindowFocus: true,
  });

  const send = async (day: string, entries: Parameters<typeof postStudyEntries>[1], options: { keepalive: boolean }) => {
    const { summary, moments } = await postStudyEntries(day, entries, options);
    const key = queryKeys.studyProgress(sessionId ?? 'no-session', day);
    // A load that began before this write would put the older numbers back.
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, summary);
    for (const moment of moments) toast.success(studyMomentText(language, moment), { duration: 5000 });
  };
  const [recorder] = useState(() => new StudyRecorder());
  useEffect(() => { recorder.connect(send); });

  useEffect(() => {
    const flush = () => { void recorder.flush({ keepalive: true }); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [recorder]);

  const { refetch } = query;
  const retry = useCallback(() => { void refetch(); }, [refetch]);
  const summary = query.data;
  const failed = query.isError && summary === undefined;
  const value = useMemo(() => ({ today, summary, failed, retry, goalMinutes: listeningGoalMinutes, recorder }), [
    failed, listeningGoalMinutes, recorder, retry, summary, today,
  ]);
  return <StudyProgressContext.Provider value={value}>{children}</StudyProgressContext.Provider>;
}

export function useStudyProgress(): StudyProgressContextValue {
  const value = useContext(StudyProgressContext);
  if (!value) throw new Error('useStudyProgress must be used within a StudyProgressProvider');
  return value;
}
