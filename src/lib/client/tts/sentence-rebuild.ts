export type SentenceTile = {
  id: number;
  text: string;
};

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’\-]*/gu;

/** Words of one sentence, in reading order. Punctuation stays off the tiles. */
export function sentenceTiles(text: string): SentenceTile[] {
  const tiles: SentenceTile[] = [];
  for (const match of text.matchAll(WORD)) {
    tiles.push({ id: tiles.length, text: match[0] });
  }
  return tiles;
}

function sameWords(left: readonly SentenceTile[], right: readonly SentenceTile[]): boolean {
  return left.length === right.length && left.every((tile, index) => tile.text === right[index]?.text);
}

/**
 * A different visible order when one exists. Words that are all the same
 * stay as they are, because every order already matches.
 */
export function shuffledTiles(tiles: readonly SentenceTile[], random: () => number = Math.random): SentenceTile[] {
  const next = tiles.slice();
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.min(index, Math.floor(random() * (index + 1)));
    const current = next[index];
    const other = next[swap];
    if (current && other) {
      next[index] = other;
      next[swap] = current;
    }
  }
  if (next.length > 1 && sameWords(next, tiles)) {
    const different = next.findIndex((tile) => tile.text !== next[0]?.text);
    const first = next[0];
    const other = next[different];
    if (different > 0 && first && other) {
      next[0] = other;
      next[different] = first;
    }
  }
  return next;
}

export function tilesMatchSentence(original: readonly SentenceTile[], placed: readonly SentenceTile[]): boolean {
  return sameWords(original, placed);
}

export function sentenceRebuildDirection(text: string): 'ltr' | 'rtl' {
  const arabic = text.match(/[\u0600-\u06FF]/gu)?.length ?? 0;
  const latin = text.match(/[A-Za-z\u00C0-\u024F]/gu)?.length ?? 0;
  return arabic > latin ? 'rtl' : 'ltr';
}
