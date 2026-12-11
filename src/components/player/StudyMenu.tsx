'use client';

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLatestRef } from '@/hooks/useLatestRef';
import { createPortal } from 'react-dom';
import { BookIcon, CheckIcon, XIcon } from '@/components/icons/Icons';
import { IconButton, Tooltip, cn, focusRing, motionColors } from '@/components/ui';

const StudyMenuCloseContext = createContext<() => void>(() => undefined);

/**
 * Where study panels open: one element above the transport controls, and the
 * one panel that currently owns it. Opening a panel closes the one before it.
 */
export const StudyTrayContext = createContext<{
  host: HTMLElement | null;
  open: string | null;
  claim: (id: string) => void;
  release: (id: string) => void;
}>({ host: null, open: null, claim: () => undefined, release: () => undefined });

/**
 * One player-bar button for every study tool. The menu is hidden, never
 * unmounted, while it is closed: several tools keep following playback, or hold
 * a draft, after their row is chosen.
 */
export function StudyMenu({
  label,
  menuLabel,
  active,
  children,
}: {
  label: string;
  menuLabel: string;
  /** A study tool is running, so the button shows it while the menu is closed. */
  active: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Tooltip label={menuLabel} side="top">
        <button
          ref={triggerRef}
          type="button"
          aria-label={menuLabel}
          aria-haspopup="true"
          aria-expanded={open}
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs hover:bg-accent-wash hover:text-accent sm:px-2 sm:py-1 sm:text-sm',
            focusRing,
            motionColors,
            active || open ? 'text-accent' : 'text-soft',
            open && 'bg-accent-wash',
          )}
          onClick={() => setOpen((value) => !value)}
        >
          <BookIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          <span>{label}</span>
        </button>
      </Tooltip>
      <div
        hidden={!open}
        role="group"
        aria-label={menuLabel}
        className="absolute bottom-full start-0 z-50 mb-2 max-h-[min(70vh,32rem)] w-64 divide-y divide-line-soft overflow-y-auto overscroll-contain rounded-md border border-line bg-surface-solid shadow-elev-2 sm:start-auto sm:end-0"
      >
        <StudyMenuCloseContext.Provider value={close}>{children}</StudyMenuCloseContext.Provider>
      </div>
    </div>
  );
}

export function StudySection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="p-1">
      <p className="px-2 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
      {children}
    </div>
  );
}

/** A menu row. A toggle keeps the menu open unless it opens a panel; anything else closes it. */
export function StudyRow({
  label,
  hint,
  pressed,
  disabled = false,
  opensPanel = false,
  onClick,
}: {
  label: string;
  /** Why the row is unavailable, or what it will do. */
  hint?: string;
  /** Set for a toggle: true while the tool is on. */
  pressed?: boolean;
  disabled?: boolean;
  /** The row shows a panel above the controls, which the open menu would cover. */
  opensPanel?: boolean;
  onClick: () => void;
}) {
  const close = useContext(StudyMenuCloseContext);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-accent-wash hover:text-accent',
        'focus:outline-hidden focus-visible:bg-accent-wash focus-visible:text-accent disabled:pointer-events-none disabled:text-faint',
        pressed ? 'text-accent' : 'text-foreground',
      )}
      onClick={() => {
        onClick();
        if (pressed === undefined || opensPanel) close();
      }}
    >
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {hint ? <span className="block text-[11px] leading-4 text-soft">{hint}</span> : null}
      </span>
      {pressed ? <CheckIcon aria-hidden className="h-4 w-4 shrink-0" /> : null}
    </button>
  );
}

/** A study panel, shown above the transport controls so the book stays visible. */
export function StudyTray({
  label,
  closeLabel,
  onClose,
  dir,
  action,
  children,
}: {
  label: string;
  closeLabel: string;
  onClose: () => void;
  dir?: 'ltr' | 'rtl';
  /** Sits beside the title, such as a mode switch. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const { host, open, claim, release } = useContext(StudyTrayContext);
  const id = useId();
  const closeRef = useLatestRef(onClose);
  const ownedRef = useRef(false);
  useEffect(() => {
    claim(id);
    return () => release(id);
  }, [claim, id, release]);
  useEffect(() => {
    if (open === id) ownedRef.current = true;
    else if (ownedRef.current) closeRef.current();
  }, [closeRef, id, open]);
  if (!host || open !== id) return null;
  return createPortal(
    <div role="group" aria-label={label} className="border-b border-line-soft">
      <div className="mx-auto max-w-5xl px-3 pb-3 pt-2.5">
        <div className="mb-2 flex min-h-7 items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
          {action}
          <IconButton size="sm" aria-label={closeLabel} onClick={onClose}>
            <XIcon className="h-4 w-4" />
          </IconButton>
        </div>
        <div dir={dir}>{children}</div>
      </div>
    </div>,
    host,
  );
}

const STUDY_NOTE_MS = 5_000;

/** A one-line note from a study tool that has no panel open. It leaves by itself. */
export function StudyNote({ children }: { children: string }) {
  const { host, open } = useContext(StudyTrayContext);
  const [expired, setExpired] = useState('');
  useEffect(() => {
    if (!children) return undefined;
    const timer = window.setTimeout(() => setExpired(children), STUDY_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [children]);
  if (!host || !children || open !== null || expired === children) return null;
  return createPortal(
    <p role="status" className="border-b border-line-soft px-3 py-1.5 text-center text-xs text-soft">{children}</p>,
    host,
  );
}
