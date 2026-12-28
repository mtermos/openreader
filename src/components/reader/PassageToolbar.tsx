'use client';

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { GlobeIcon, PlayIcon } from '@/components/icons/Icons';
import { Button } from '@/components/ui';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { placeBeside, type Bounds } from '@/lib/client/place-beside';
import { EDITION_LANGUAGE_NAMES } from '@/lib/shared/language-editions';
import type { WordBankLanguage } from '@/lib/shared/word-bank';

/**
 * What can be done with one passage, just above its line: read from it, or
 * translate it with one press. A selection and a hovered sentence share it.
 */
export function PassageToolbar({
  bounds,
  x,
  targets,
  onRead,
  onTranslate,
  onDismiss,
  onPointerEnter,
  onPointerLeave,
  children,
}: {
  bounds: Bounds;
  /** Where to centre it along the line. */
  x: number;
  targets: readonly WordBankLanguage[];
  onRead: () => void;
  onTranslate: (target: WordBankLanguage) => void;
  onDismiss: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  children?: ReactNode;
}) {
  const { direction, text } = useInterfaceLanguage();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) placeBeside(ref.current, bounds, { x, prefer: 'above', gap: 6 });
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return (
    <div
      ref={ref}
      role="toolbar"
      dir={direction}
      aria-label={`${text('readFromHere')} · ${text('translate')}`}
      className="fixed z-40 flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-0.5 rounded-lg border border-line bg-surface-solid p-1 shadow-elev-2"
      // Keep the selection: a press here must not collapse it first.
      onPointerDown={(event) => event.preventDefault()}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <Button size="sm" variant="ghost" className="gap-1.5" onClick={onRead}>
        <PlayIcon aria-hidden="true" className="h-3.5 w-3.5" />
        {text('readFromHere')}
      </Button>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-line" />
      <span aria-hidden="true" className="inline-flex items-center gap-1 ps-1.5 text-xs text-soft">
        <GlobeIcon className="h-3.5 w-3.5" />
        {text('translate')}
      </span>
      {targets.map((target) => (
        <Button
          key={target}
          size="sm"
          variant="ghost"
          lang={target}
          aria-label={`${text('translate')}: ${EDITION_LANGUAGE_NAMES[target]}`}
          onClick={() => onTranslate(target)}
        >
          {EDITION_LANGUAGE_NAMES[target]}
        </Button>
      ))}
      {children}
    </div>
  );
}
