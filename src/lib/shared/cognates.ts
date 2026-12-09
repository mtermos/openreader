import { falseFriend, foldFalseFriend } from '@/lib/shared/false-friends';

export type Cognate = {
  word: string;
  sense: string;
};

const COGNATES: readonly Cognate[] = [
  { word: 'information', sense: 'Information' },
  { word: 'important', sense: 'Important' },
  { word: 'possible', sense: 'Possible' },
  { word: 'impossible', sense: 'Impossible' },
  { word: 'culture', sense: 'Culture' },
  { word: 'nation', sense: 'A nation' },
  { word: 'musique', sense: 'Music' },
  { word: 'music', sense: 'Music' },
  { word: 'animal', sense: 'An animal' },
  { word: 'restaurant', sense: 'A restaurant' },
  { word: 'police', sense: 'The police' },
  { word: 'taxi', sense: 'A taxi' },
  { word: 'radio', sense: 'Radio' },
  { word: 'message', sense: 'A message' },
  { word: 'problème', sense: 'A problem' },
  { word: 'problem', sense: 'A problem' },
  { word: 'question', sense: 'A question' },
  { word: 'simple', sense: 'Simple' },
  { word: 'différent', sense: 'Different' },
  { word: 'different', sense: 'Different' },
  { word: 'famille', sense: 'A family' },
  { word: 'family', sense: 'A family' },
  { word: 'histoire', sense: 'History' },
  { word: 'history', sense: 'History' },
  { word: 'science', sense: 'Science' },
  { word: 'art', sense: 'Art' },
  { word: 'docteur', sense: 'A doctor' },
  { word: 'doctor', sense: 'A doctor' },
  { word: 'hôpital', sense: 'A hospital' },
  { word: 'hospital', sense: 'A hospital' },
  { word: 'minute', sense: 'A minute' },
  { word: 'page', sense: 'A page' },
  { word: 'photo', sense: 'A photo' },
  { word: 'téléphone', sense: 'A telephone' },
  { word: 'telephone', sense: 'A telephone' },
  { word: 'train', sense: 'A train' },
  { word: 'station', sense: 'A station' },
  { word: 'service', sense: 'Service' },
  { word: 'nature', sense: 'Nature' },
  { word: 'film', sense: 'A film' },
  { word: 'table', sense: 'A table' },
  { word: 'orange', sense: 'An orange' },
];

const BY_FOLD = new Map(COGNATES.map((entry) => [foldFalseFriend(entry.word), entry]));

/** A French or English word that looks like its twin and means the same thing. False friends are not cognates. */
export function cognate(word: string): Cognate | null {
  if (falseFriend(word)) return null;
  return BY_FOLD.get(foldFalseFriend(word)) ?? null;
}
