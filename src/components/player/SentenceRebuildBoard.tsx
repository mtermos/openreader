'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/components/ui';
import {
  sentenceRebuildDirection,
  sentenceTiles,
  shuffledTiles,
  tilesMatchSentence,
  type SentenceTile,
} from '@/lib/client/tts/sentence-rebuild';

const tileClass = 'rounded-md border border-line-soft bg-surface px-2 py-1 text-sm text-foreground hover:border-accent hover:text-accent';

/**
 * The sentence already on the timeline, split into tiles. Placing them does
 * not seek, pause, or start a new playback session.
 */
export function SentenceRebuildBoard({ text, onClose }: { text: string; onClose: () => void }) {
  const original = useMemo(() => sentenceTiles(text), [text]);
  const [bank, setBank] = useState<SentenceTile[]>(() => shuffledTiles(sentenceTiles(text)));
  const [placed, setPlaced] = useState<SentenceTile[]>([]);
  const complete = placed.length === original.length && original.length > 1;
  const solved = complete && tilesMatchSentence(original, placed);
  const direction = sentenceRebuildDirection(text);

  const place = (tile: SentenceTile) => {
    setBank((current) => current.filter((entry) => entry.id !== tile.id));
    setPlaced((current) => [...current, tile]);
  };
  const restore = (tile: SentenceTile) => {
    setPlaced((current) => current.filter((entry) => entry.id !== tile.id));
    setBank((current) => [...current, tile]);
  };
  const deal = () => {
    setBank(shuffledTiles(original));
    setPlaced([]);
  };

  return (
    <div role="group" aria-label="Rebuild the sentence" dir={direction} className="border-t border-line-soft px-3 py-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm text-foreground">Put the words back in order.</p>
        <button type="button" className="text-xs text-soft hover:text-foreground" onClick={onClose}>
          Close
        </button>
      </div>
      <div aria-label="Your sentence" className="flex min-h-9 flex-wrap gap-1">
        {placed.length === 0 ? <span className="text-xs text-soft">Choose a word.</span> : null}
        {placed.map((tile) => (
          <button key={tile.id} type="button" className={tileClass} onClick={() => restore(tile)}>
            {tile.text}
          </button>
        ))}
      </div>
      <div aria-label="Words" className="mt-2 flex flex-wrap gap-1">
        {bank.map((tile) => (
          <button key={tile.id} type="button" className={cn(tileClass, 'bg-accent-wash')} onClick={() => place(tile)}>
            {tile.text}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <p role="status" className="text-xs text-soft">
          {solved ? 'In order.' : complete ? 'Not the original order.' : ''}
        </p>
        {complete && !solved ? (
          <button type="button" className="text-xs text-accent" onClick={deal}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}
