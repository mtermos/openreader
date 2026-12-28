import { describe, expect, test } from 'vitest';
import { createBeamSearch } from '../../src/inference/translation/beam-search';

const EOS = 0;
const row = (...probabilities: number[]) => Float32Array.from(probabilities, (value) => Math.log(value));

describe('beam search', () => {
  test('finds a likelier sentence behind a less likely first word', () => {
    const search = createBeamSearch({ beams: 2, eos: EOS, limit: 5 });
    // Token 1 looks best at first, but nothing likely follows it.
    expect(search.advance([row(0.02, 0.5, 0.48)])).toEqual([{ parent: 0, token: 1 }, { parent: 0, token: 2 }]);
    expect(search.advance([row(0.34, 0.33, 0.33), row(0.98, 0.01, 0.01)])).toBeNull();
    expect(search.best()).toEqual([2, EOS]);
  });

  test('stops at the limit with the best unfinished sentence', () => {
    const search = createBeamSearch({ beams: 2, eos: EOS, limit: 2 });
    search.advance([row(0.01, 0.9, 0.09)]);
    expect(search.advance([row(0.01, 0.9, 0.09), row(0.01, 0.9, 0.09)])).toBeNull();
    expect(search.best()).toEqual([1, 1]);
  });

  test('never picks a suppressed token', () => {
    const search = createBeamSearch({ beams: 2, eos: EOS, limit: 3 });
    const kept = search.advance([Float32Array.from([0, Number.NEGATIVE_INFINITY, 0])]);
    expect(kept).toEqual([{ parent: 0, token: 2 }]);
  });
});
