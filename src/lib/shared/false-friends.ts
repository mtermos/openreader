export type FalseFriend = {
  word: string;
  sense: string;
  not: string;
};

const FALSE_FRIENDS: readonly FalseFriend[] = [
  { word: 'actuellement', sense: 'Currently', not: 'actually' },
  { word: 'éventuellement', sense: 'Possibly', not: 'eventually' },
  { word: 'sensible', sense: 'Sensitive', not: 'sensible' },
  { word: 'librairie', sense: 'A bookshop', not: 'a library' },
  { word: 'monnaie', sense: 'Change, or currency', not: 'money in general' },
  { word: 'déception', sense: 'Disappointment', not: 'deception' },
  { word: 'attendre', sense: 'To wait', not: 'to attend' },
  { word: 'assister', sense: 'To attend', not: 'to help' },
  { word: 'journal', sense: 'A newspaper', not: 'a diary' },
  { word: 'lecture', sense: 'Reading', not: 'a lecture' },
  { word: 'stage', sense: 'An internship', not: 'a stage' },
  { word: 'rester', sense: 'To stay', not: 'to rest' },
  { word: 'blesser', sense: 'To injure', not: 'to bless' },
  { word: 'supplier', sense: 'To beg', not: 'to supply' },
  { word: 'store', sense: 'A window blind', not: 'a shop' },
  { word: 'caution', sense: 'A deposit', not: 'caution' },
  { word: 'location', sense: 'A rental', not: 'a place' },
  { word: 'habit', sense: 'Clothes', not: 'a habit' },
  { word: 'chance', sense: 'Luck', not: 'an opportunity' },
  { word: 'figure', sense: 'A face', not: 'a diagram' },
  { word: 'ancien', sense: 'Former, or ancient', not: 'ancient only' },
  { word: 'avertissement', sense: 'A warning', not: 'an advertisement' },
  { word: 'affluence', sense: 'A crowd', not: 'wealth' },
  { word: 'entrée', sense: 'The first course, or an entrance', not: 'the main course' },
  { word: 'agenda', sense: 'A diary', not: 'a meeting agenda' },
  { word: 'conférence', sense: 'A lecture', not: 'a conference' },
  { word: 'formidable', sense: 'Wonderful', not: 'frightening' },
  { word: 'bras', sense: 'An arm', not: 'a bra' },
  { word: 'pain', sense: 'Bread', not: 'pain' },
  { word: 'chair', sense: 'Flesh', not: 'a chair' },
  { word: 'coin', sense: 'A corner', not: 'a coin' },
];

const WORD_CHAR = /[\p{L}\p{M}]/u;

export function foldFalseFriend(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

const BY_FOLD = new Map(FALSE_FRIENDS.map((entry) => [foldFalseFriend(entry.word), entry]));

export function falseFriend(word: string): FalseFriend | null {
  return BY_FOLD.get(foldFalseFriend(word)) ?? null;
}

/** The word around a character, with punctuation left outside it. */
export function wordSpanAt(text: string, index: number): { text: string; start: number; end: number } | null {
  if (text.length === 0 || index < 0 || index > text.length) return null;
  const cursor = Math.min(index, text.length - 1);
  if (!WORD_CHAR.test(text[cursor] ?? '')) return null;
  let start = cursor;
  let end = cursor + 1;
  while (start > 0 && WORD_CHAR.test(text[start - 1] ?? '')) start -= 1;
  while (end < text.length && WORD_CHAR.test(text[end] ?? '')) end += 1;
  return { text: text.slice(start, end), start, end };
}
