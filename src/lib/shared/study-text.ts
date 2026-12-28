export type StudyPair = {
  word: string;
  translation: string;
  sentence: string;
};

const HEADER = 'word\ttranslation\tsentence';

function listLine(line: string): StudyPair | null {
  const stripped = line.replace(/^(?:[-*]|\d+\.)\s+/u, '');
  const fields = stripped.split('\t').map((field) => field.trim());
  if (fields.length === 2 || fields.length === 3) {
    const [word, translation, sentence = ''] = fields;
    if (!word || !translation || word.length > 80 || translation.length > 120 || sentence.length > 400) return null;
    return { word, translation, sentence };
  }
  const separated = stripped.match(/^(.{1,80}?)\s+(?:[-–—|]|:)\s+(.{1,200})$/u);
  if (!separated?.[1] || !separated[2]) return null;
  return { word: separated[1].trim(), translation: separated[2].trim(), sentence: '' };
}

function pairFromLines(sourceLine: string, targetLine: string): StudyPair | null {
  const word = sourceLine.trim();
  const translation = targetLine.trim();
  if (!word || !translation || word.length > 400 || translation.length > 120) return null;
  return {
    word: word.slice(0, 80),
    translation,
    sentence: word.length > 80 ? word.slice(0, 400) : '',
  };
}

/**
 * A learning file is either a word list (`word - translation`, or the bank's
 * tab file) or a parallel text (a source line, then the target line).
 * Ordinary prose does not match.
 */
export function studyPairs(source: string): StudyPair[] | null {
  const normalized = source.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return null;
  const lines = normalized.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines[0] === HEADER) lines.shift();
  if (lines.length === 0) return null;
  const listed = lines.map(listLine);
  if (listed.every((pair): pair is StudyPair => pair !== null)) return listed;
  if (lines.length < 2) return null;

  const groups = normalized.split(/\n{2,}/u).map((group) => group.split('\n').map((line) => line.trim()).filter(Boolean));
  if (groups.length >= 2 && groups.every((group) => group.length === 2)) {
    const pairs = groups.map((group) => pairFromLines(group[0] ?? '', group[1] ?? ''));
    return pairs.every((pair): pair is StudyPair => pair !== null) ? pairs : null;
  }
  if (lines.length >= 4 && lines.length % 2 === 0 && lines.every((line) => line.length <= 160 && !line.startsWith('#'))) {
    const pairs: StudyPair[] = [];
    for (let index = 0; index < lines.length; index += 2) {
      const pair = pairFromLines(lines[index] ?? '', lines[index + 1] ?? '');
      if (!pair) return null;
      pairs.push(pair);
    }
    return pairs;
  }
  return null;
}

/** A word or short phrase on a line of its own, waiting for a translation. */
function bareWord(line: string): string | null {
  const word = line.replace(/^(?:[-*]|\d+\.)\s+/u, '').trim();
  if (!word || word.length > 80 || word.includes('\t') || word.startsWith('#')) return null;
  if (word.split(/\s+/u).length > 6 || /[.!?…؟]$/u.test(word)) return null;
  return word;
}

/**
 * A word list to import. A line may be a word with its translation, as
 * `studyPairs` reads it, or a word or short phrase alone; the importer fills
 * in the missing translations (an empty `translation` here). A file of
 * short lines with no separators is a list of words, not a parallel text,
 * unless its lines come in blank-line-separated pairs. Anything else is read
 * as `studyPairs` reads it.
 */
export function wordListImport(source: string): StudyPair[] | null {
  const normalized = source.replace(/\r\n?/g, '\n').trim();
  const lines = normalized.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines[0] === HEADER) lines.shift();
  const pairedGroups = /\n\s*\n/u.test(normalized)
    && normalized.split(/\n{2,}/u).every((group) => group.split('\n').filter((line) => line.trim()).length === 2);
  if (lines.length > 0 && !pairedGroups) {
    const read = lines.map((line) => {
      const pair = listLine(line);
      if (pair) return pair;
      const word = bareWord(line);
      return word ? { word, translation: '', sentence: '' } : null;
    });
    if (read.every((pair): pair is StudyPair => pair !== null)) return read;
  }
  return studyPairs(source);
}
