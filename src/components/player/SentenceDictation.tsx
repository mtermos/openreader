'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from '@/components/icons/Icons';
import { Button, IconButton, Textarea } from '@/components/ui';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { sentenceRebuildDirection } from '@/lib/client/tts/sentence-rebuild';
import { dictationAnswer, dictationMatches } from '@/lib/client/tts/dictation';

/**
 * Covers the book while the current sentence stays on the same playback
 * timeline. The player bar remains usable underneath the cover.
 */
export function SentenceDictation({ text: text_, onClose }: { text: string; onClose: () => void }) {
  const { text } = useInterfaceLanguage();
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(false);
  const [bottom, setBottom] = useState(0);
  const direction = sentenceRebuildDirection(text_);
  const matches = checked && dictationMatches(text_, typed);

  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('[data-app-ttsbar]');
    if (!bar) return undefined;
    const sync = () => setBottom(bar.getBoundingClientRect().height);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // Opened from a player button, so it never renders on the server.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="group"
      aria-label="Dictation"
      className="fixed inset-x-0 top-0 z-40 flex items-center justify-center bg-background p-4"
      style={{ bottom }}
    >
      <div className="w-full max-w-xl rounded-xl border border-line bg-surface-solid p-4 shadow-elev-2 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">{text('dictateLabel')}</h2>
            <p className="mt-0.5 text-sm text-soft">Type the sentence you just heard. Replay it as often as you like.</p>
          </div>
          <IconButton size="sm" aria-label={`${text('close')}: ${text('dictate')}`} onClick={onClose}>
            <XIcon className="h-4 w-4" />
          </IconButton>
        </div>
        <Textarea
          value={typed}
          dir={direction}
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="Type what you heard"
          controlSize="lg"
          className="mt-3 h-28 resize-none text-base"
          onChange={(event) => {
            setTyped(event.target.value);
            setChecked(false);
          }}
        />
        <div className="mt-3 flex min-h-8 items-center gap-3">
          <Button variant="primary" disabled={!dictationAnswer(typed)} onClick={() => setChecked(true)}>Check</Button>
          <p role="status" className={checked && matches ? 'text-sm text-accent' : 'text-sm text-foreground'}>
            {checked ? (matches ? 'Matches.' : 'Not yet. Accents and Arabic letters count.') : ''}
          </p>
        </div>
        {checked && !matches ? (
          <details className="mt-2 text-sm text-soft">
            <summary className="cursor-pointer select-none hover:text-foreground">Show the sentence</summary>
            <p dir={direction} className="mt-1 text-foreground">{text_}</p>
          </details>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
