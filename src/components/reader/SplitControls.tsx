'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevronUpDownIcon, HeadphonesIcon, PauseIcon, XIcon } from '@/components/icons/Icons';
import { PopoverRoot, PopoverSurface, PopoverTrigger, Tooltip, cn, focusRing, motionColors } from '@/components/ui';
import { useSplitReading } from '@/contexts/SplitReadingContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { EDITION_LANGUAGE_NAMES } from '@/lib/shared/language-editions';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** Speaking the translated sentence the reader is on. */
export type SplitHear = { speaking: boolean; disabled: boolean; onHear: () => void; onStop: () => void };

export const splitRowClass = cn(
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm text-foreground hover:bg-accent-wash hover:text-accent',
  'focus:outline-hidden focus-visible:bg-accent-wash focus-visible:text-accent disabled:pointer-events-none disabled:text-faint',
);

/**
 * The split reading view's controls, in the reader's own top bar: the two
 * texts then start level, with nothing above either. A phone keeps only the
 * language button there, and the rest moves into its panel.
 */
export function SplitControls({ targets, target, onTarget, hear, keep, onClose }: {
  targets: readonly TranslationLanguage[];
  target: TranslationLanguage | null;
  onTarget: (target: TranslationLanguage) => void;
  hear: SplitHear | null;
  /** The row that makes a translated copy of the whole book, when there is none. */
  keep: ReactNode;
  onClose: () => void;
}) {
  const { controlsHost } = useSplitReading();
  const { text, direction, language } = useInterfaceLanguage();
  if (!controlsHost) return null;
  const hearLabel = text(hear?.speaking ? 'stopHearing' : 'hearTranslation');
  const HearIcon = hear?.speaking ? PauseIcon : HeadphonesIcon;
  const onHear = hear?.speaking ? hear.onStop : hear?.onHear;
  const hearDisabled = !hear || (hear.disabled && !hear.speaking);
  const closeLabel = `${text('close')}: ${text('sideBySide')}`;
  const cell = cn('h-7 items-center justify-center px-2 text-foreground hover:bg-accent-wash hover:text-accent disabled:pointer-events-none disabled:text-faint', focusRing, motionColors);
  return createPortal(
    <div role="group" aria-label={text('sideBySide')} lang={language} dir={direction} className="flex shrink-0 items-center overflow-hidden rounded-md border border-line bg-surface text-xs">
      <Tooltip label={hearLabel} side="bottom">
        <button type="button" aria-label={hearLabel} disabled={hearDisabled} className={cn(cell, 'hidden sm:flex')} onClick={onHear}>
          <HearIcon aria-hidden className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
      {target ? (
        <PopoverRoot className="relative">
          {({ close }) => (
            <>
              <PopoverTrigger aria-label={`${text('yourTranslation')}: ${EDITION_LANGUAGE_NAMES[target]}`} className={cn(cell, 'flex gap-1 rounded-none font-medium sm:border-x sm:border-line')}>
                <span lang={target}>{EDITION_LANGUAGE_NAMES[target]}</span>
                <ChevronUpDownIcon aria-hidden className="h-3 w-3 text-soft" />
              </PopoverTrigger>
              <PopoverSurface flush anchor={{ to: 'bottom end', gap: 6 }} className="w-60">
                <div lang={language} dir={direction} className="divide-y divide-line-soft">
                <div role="radiogroup" aria-label={text('translateTo')} className="p-1">
                  {targets.map((value) => (
                    <button key={value} type="button" role="radio" aria-checked={value === target} className={cn(splitRowClass, value === target && 'text-accent')} onClick={() => { onTarget(value); close(); }}>
                      <span lang={value} className="min-w-0 flex-1">{EDITION_LANGUAGE_NAMES[value]}</span>
                      {value === target ? <CheckIcon aria-hidden className="h-4 w-4 shrink-0" /> : null}
                    </button>
                  ))}
                </div>
                {keep}
                <div className="p-1 sm:hidden">
                  <button type="button" disabled={hearDisabled} className={splitRowClass} onClick={() => { onHear?.(); close(); }}>
                    <HearIcon aria-hidden className="h-4 w-4" />{hearLabel}
                  </button>
                  <button type="button" className={splitRowClass} onClick={onClose}>
                    <XIcon aria-hidden className="h-4 w-4" />{closeLabel}
                  </button>
                </div>
                </div>
              </PopoverSurface>
            </>
          )}
        </PopoverRoot>
      ) : null}
      <Tooltip label={closeLabel} side="bottom">
        <button type="button" aria-label={closeLabel} className={cn(cell, target ? 'hidden sm:flex' : 'flex')} onClick={onClose}>
          <XIcon aria-hidden className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
    </div>,
    controlsHost,
  );
}
