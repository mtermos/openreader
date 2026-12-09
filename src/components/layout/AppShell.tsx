'use client';

import { useEffect, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

export function AppShell({ children, className }: { children: ReactNode; className?: string }) {
  const { language, direction, text } = useInterfaceLanguage();
  useEffect(() => {
    const root = document.documentElement;
    const previousLang = root.lang;
    const previousDir = root.dir;
    root.lang = language;
    root.dir = direction;
    return () => {
      root.lang = previousLang;
      root.dir = previousDir;
    };
  }, [direction, language]);
  return (
    <div lang={language} dir={direction} className={cn('app-shell h-dvh flex flex-col bg-background overflow-hidden', className)}>
      <a href="#main-content" className="skip-link">{text('skipToContent')}</a>
      {children}
    </div>
  );
}

export function AppMain({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn('flex-1 min-h-0 flex flex-col', className)}>{children}</main>;
}
