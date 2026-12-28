'use client';

import { useEffect, ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthConfig } from '@/contexts/AuthRateLimitContext';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useSessionQueryReset } from '@/hooks/useSessionQueryReset';
import { getAuthClient } from '@/lib/client/auth-client';
import { signInPathFor } from '@/lib/shared/sign-in-return';

export function AuthLoader({ children }: { children: ReactNode }) {
  const { baseUrl } = useAuthConfig();
  const { data: session, isPending, error: sessionError, refetch: refetchSession } = useAuthSession();
  // Evict a previous session's user-scoped query cache when the active user changes.
  useSessionQueryReset();
  const router = useRouter();
  const pathname = usePathname();
  const isAuthPage = pathname === '/signin'
    // These explain signing in themselves and keep the request in their link.
    || pathname.startsWith('/oauth/')
    || pathname.startsWith('/audiobooks/');

  useEffect(() => {
    if (isPending) return;

    if (session || isAuthPage) return;

    // The session hook can still report `null` just after a sign-in in this tab
    // navigates here, so ask the server before sending anyone back to sign in.
    let cancelled = false;
    void getAuthClient(baseUrl).getSession()
      .then((existing) => existing.data?.session ?? null)
      .catch(() => null)
      .then((existing) => {
        if (cancelled) return;
        if (existing) void refetchSession();
        else router.replace(signInPathFor(pathname));
      });
    return () => { cancelled = true; };
  }, [session, isPending, isAuthPage, baseUrl, pathname, refetchSession, router]);

  useEffect(() => {
    if (sessionError) {
      console.warn('[AuthLoader] useSession error', sessionError);
    }
  }, [sessionError]);

  if (!isAuthPage && !session) return null;

  return <>{children}</>;
}
