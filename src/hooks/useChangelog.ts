'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/client/query-keys';
import { fetchChangelog } from '@/lib/client/changelog';

// GitHub allows 60 unauthenticated requests an hour per address.
const CHANGELOG_STALE_TIME = 10 * 60 * 1000;

export function useChangelog() {
  return useQuery({
    queryKey: queryKeys.changelog(),
    queryFn: ({ signal }) => fetchChangelog(signal),
    staleTime: CHANGELOG_STALE_TIME,
    retry: false,
  });
}
