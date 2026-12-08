'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { DrawerFrame } from '@/components/ui';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

const NARROW_QUERY = '(max-width: 767px)';

export function useIsNarrow(): boolean {
  const [isNarrow, setIsNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const update = () => setIsNarrow(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return isNarrow;
}

export function LibraryFrame({
  toolbar,
  banner,
  sidebar,
  children,
  sidebarOpen,
  onRequestSidebarClose,
  className,
}: {
  toolbar: ReactNode;
  /** Full-width strip between the toolbar and the sidebar/content panes. */
  banner?: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
  sidebarOpen: boolean;
  onRequestSidebarClose?: () => void;
  className?: string;
}) {
  const isNarrow = useIsNarrow();
  const { language, direction } = useInterfaceLanguage();

  return (
    <div lang={language} dir={direction} className={cn('flex h-full w-full flex-col overflow-hidden bg-surface-sunken', className)}>
      {toolbar}
      {banner}
      <div className="flex flex-1 min-h-0">
        {!isNarrow && sidebarOpen && <div className="h-full">{sidebar}</div>}
        <div id="main-content" tabIndex={-1} className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">{children}</div>
      </div>
      {isNarrow && (
        <LibrarySidebarDrawer open={sidebarOpen} onClose={onRequestSidebarClose}>
          {sidebar}
        </LibrarySidebarDrawer>
      )}
    </div>
  );
}

function LibrarySidebarDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
}) {
  const { direction } = useInterfaceLanguage();
  return (
    <div className="md:hidden">
      <DrawerFrame open={open} onClose={onClose ?? (() => undefined)} side={direction === 'rtl' ? 'right' : 'left'} className="w-[80vw] max-w-[280px]">
        {children}
      </DrawerFrame>
    </div>
  );
}
