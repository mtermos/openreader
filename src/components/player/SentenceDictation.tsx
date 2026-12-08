'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { sentenceRebuildDirection } from '@/lib/client/tts/sentence-rebuild';
import { dictationAnswer, dictationMatches } from '@/lib/client/tts/dictation';

/**
 * Covers the book while the current sentence stays on the same playback
 * timeline. The player bar remains usable underneath the cover.
 */
export function SentenceDictation({ text, onClose }: { text: string; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(false);
  const [bottom, setBottom] = useState(0);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const direction = sentenceRebuildDirection(text);
  const matches = checked && dictationMatches(text, typed);

  useEffect(() => {
    setBody(document.body);
    const bar = document.querySelector<HTMLElement>('[data-app-ttsbar]');
    if (!bar) return undefined;
    const sync = () => setBottom(bar.getBoundingClientRect().height);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  if (!body) return null;

  return createPortal(
    <div
      role="group"
      aria-label="Dictation"
      className="fixed inset-x-0 top-0 z-40 flex items-center justify-center bg-surface-solid p-4"
      style={{ bottom }}
    >
      <div dir={direction} className="w-full max-w-xl">
        <p className="text-sm text-foreground">Type the sentence you just heard.</p>
        <textarea
          value={typed}
          dir={direction}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="Type what you heard"
          className="mt-3 h-28 w-full resize-none rounded-md border border-line-soft bg-surface p-3 text-base text-foreground"
          onChange={(event) => {
            setTyped(event.target.value);
            setChecked(false);
          }}
        />
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            className="rounded-md bg-accent px-3 py-1.5 text-sm text-background disabled:opacity-40"
            disabled={!dictationAnswer(typed)}
            onClick={() => setChecked(true)}
          >
            Check
          </button>
          <button type="button" className="text-sm text-soft hover:text-foreground" onClick={onClose}>
            Close
          </button>
          <p role="status" className="text-sm text-soft">
            {checked ? (matches ? 'Matches.' : 'Not yet. Accents and Arabic letters count.') : ''}
          </p>
        </div>
      </div>
    </div>,
    body,
  );
}
