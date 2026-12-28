'use client';

import { useMemo, useRef, useState } from 'react';
import { Button, cn } from '@/components/ui';
import { StudyTray } from '@/components/player/StudyMenu';
import { useProgressText } from '@/hooks/useProgressText';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import {
  sentenceRebuildDirection,
  sentenceTiles,
  shuffledTiles,
  tilesMatchSentence,
  type SentenceTile,
} from '@/lib/client/tts/sentence-rebuild';

const tileClass = 'rounded-md border border-line bg-surface-solid px-2 py-1 text-sm text-foreground transition-colors duration-fast hover:border-accent hover:text-accent';

/**
 * The sentence already on the timeline, split into tiles. Placing them does
 * not seek, pause, or start a new playback session.
 */
export function SentenceRebuildBoard({ text, onClose, onAnswer }: {
  text: string;
  onClose: () => void;
  /** The first full try at the sentence. */
  onAnswer: (correct: boolean) => void;
}) {
  const original = useMemo(() => sentenceTiles(text), [text]);
  const [bank, setBank] = useState<SentenceTile[]>(() => shuffledTiles(sentenceTiles(text)));
  const [placed, setPlaced] = useState<SentenceTile[]>([]);
  const complete = placed.length === original.length && original.length > 1;
  const solved = complete && tilesMatchSentence(original, placed);
  const direction = sentenceRebuildDirection(text);

  const answeredRef = useRef(false);
  const place = (tile: SentenceTile) => {
    const next = [...placed, tile];
    setBank((current) => current.filter((entry) => entry.id !== tile.id));
    setPlaced(next);
    if (original.length > 1 && next.length === original.length && !answeredRef.current) {
      answeredRef.current = true;
      onAnswer(tilesMatchSentence(original, next));
    }
  };
  const restore = (tile: SentenceTile) => {
    setPlaced((current) => current.filter((entry) => entry.id !== tile.id));
    setBank((current) => [...current, tile]);
  };
  const deal = () => {
    setBank(shuffledTiles(original));
    setPlaced([]);
  };

  const { text: menuText } = useInterfaceLanguage();
  const progress = useProgressText().text;
  return (
    <StudyTray label={menuText('rebuildLabel')} closeLabel={`${menuText('close')}: ${menuText('rebuild')}`} onClose={onClose} dir={direction}>
      <div
        aria-label={progress('yourSentence')}
        className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-line bg-surface-sunken p-1.5"
      >
        {placed.length === 0 ? <span className="px-1.5 text-sm text-soft">{menuText('rebuildHint')}</span> : null}
        {placed.map((tile) => (
          <button key={tile.id} type="button" className={tileClass} onClick={() => restore(tile)}>
            {tile.text}
          </button>
        ))}
      </div>
      <div aria-label={progress('words')} className="mt-2 flex min-h-8 flex-wrap gap-1.5">
        {bank.map((tile) => (
          <button key={tile.id} type="button" className={cn(tileClass, 'border-accent-line bg-accent-wash')} onClick={() => place(tile)}>
            {tile.text}
          </button>
        ))}
        {complete ? (
          <p role="status" className={cn('text-sm', solved ? 'text-accent' : 'text-foreground')}>
            {progress(solved ? 'inOrder' : 'notInOrder')}
          </p>
        ) : null}
        {complete && !solved ? <Button size="sm" onClick={deal}>{progress('retry')}</Button> : null}
      </div>
    </StudyTray>
  );
}
