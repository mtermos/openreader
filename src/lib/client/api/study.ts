import type { StudyEntry, StudyMoment, StudySummary } from '@/lib/shared/study-progress';

export async function getStudySummary(today: string, options?: { signal?: AbortSignal }): Promise<StudySummary> {
  const response = await fetch(`/api/user/study?today=${today}`, { signal: options?.signal });
  if (!response.ok) throw new Error('Failed to load study progress');
  return ((await response.json()) as { summary: StudySummary }).summary;
}

/** `keepalive` lets the last seconds of a closing page arrive. */
export async function postStudyEntries(
  today: string,
  entries: readonly StudyEntry[],
  options?: { keepalive?: boolean },
): Promise<{ summary: StudySummary; moments: StudyMoment[] }> {
  const response = await fetch('/api/user/study', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ today, entries }),
    keepalive: options?.keepalive,
  });
  if (!response.ok) throw new Error('Failed to save study progress');
  return await response.json() as { summary: StudySummary; moments: StudyMoment[] };
}
