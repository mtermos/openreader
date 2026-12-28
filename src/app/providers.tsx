'use client';

import { ReactNode, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AuthSessionProvider, type AuthSessionData } from '@/contexts/AuthSessionContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthRateLimitProvider } from '@/contexts/AuthRateLimitContext';
import { RuntimeConfigProvider } from '@/contexts/RuntimeConfigContext';
import { AuthLoader } from '@/components/auth/AuthLoader';
import { DesktopTitleBarColors } from '@/components/layout/DesktopTitleBarColors';

interface ProvidersProps {
  children: ReactNode;
  authBaseUrl: string | null;
  initialSession: AuthSessionData | null;
}

export function Providers({ children, authBaseUrl, initialSession }: ProvidersProps) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  }));

  return (
    <QueryClientProvider client={queryClient}>
      <RuntimeConfigProvider>
        <AuthSessionProvider authBaseUrl={authBaseUrl} initialSession={initialSession}>
          <AuthRateLimitProvider authBaseUrl={authBaseUrl}>
            <ThemeProvider>
              <DesktopTitleBarColors />
              <AuthLoader>
                {children}
              </AuthLoader>
            </ThemeProvider>
          </AuthRateLimitProvider>
        </AuthSessionProvider>
      </RuntimeConfigProvider>
    </QueryClientProvider>
  );
}
