'use client';

import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

export function AppShell({ children, className }: { children: ReactNode; className?: string }) {
  const { text } = useInterfaceLanguage();
  return (
    <div className={cn('app-shell h-dvh flex flex-col bg-background overflow-hidden', className)}>
      <a href="#main-content" className="skip-link">{text('skipToContent')}</a>
      {children}
    </div>
  );
}

export function AppMain({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn('flex-1 min-h-0 flex flex-col', className)}>{children}</main>;
}
