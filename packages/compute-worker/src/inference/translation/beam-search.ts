/** Beam bookkeeping, apart from the model so it can be tested without one. */

interface Beam {
  tokens: number[];
  /** Sum of the tokens' log probabilities. */
  score: number;
}

export interface KeptBeam {
  /** The row of the last step this beam continues. */
  parent: number;
  token: number;
}

/** The `count` best continuations of one row, as log probabilities, best first. */
function bestTokens(logits: Float32Array, count: number): { token: number; score: number }[] {
  let max = Number.NEGATIVE_INFINITY;
  for (const value of logits) if (value > max) max = value;
  let sum = 0;
  for (const value of logits) sum += Math.exp(value - max);
  const norm = max + Math.log(sum);
  const best: { token: number; score: number }[] = [];
  for (let token = 0; token < logits.length; token += 1) {
    const score = logits[token]! - norm;
    if (score === Number.NEGATIVE_INFINITY) continue;
    if (best.length === count && score <= best[count - 1]!.score) continue;
    let at = best.length;
    while (at > 0 && best[at - 1]!.score < score) at -= 1;
    best.splice(at, 0, { token, score });
    if (best.length > count) best.pop();
  }
  return best;
}

/**
 * Finished translations compete on their mean log probability, so a longer one
 * is not penalised for its length. The search ends once no running beam can
 * still beat the finished ones, or at `limit` tokens.
 */
export function createBeamSearch({ beams, eos, limit }: { beams: number; eos: number; limit: number }) {
  let running: Beam[] = [{ tokens: [], score: 0 }];
  let finished: Beam[] = [];
  const mean = (beam: Beam) => beam.score / Math.max(1, beam.tokens.length);

  return {
    /** Takes one row of logits per running beam; returns the rows to run next, or null when done. */
    advance(rows: readonly Float32Array[]): KeptBeam[] | null {
      const candidates = running.flatMap((beam, parent) => bestTokens(rows[parent]!, beams + 1)
        .map(({ token, score }) => ({ parent, token, score: beam.score + score })))
        .sort((a, b) => b.score - a.score);
      const kept: KeptBeam[] = [];
      const next: Beam[] = [];
      for (const candidate of candidates) {
        if (next.length === beams) break;
        const beam = { tokens: [...running[candidate.parent]!.tokens, candidate.token], score: candidate.score };
        if (candidate.token === eos) {
          finished.push(beam);
          continue;
        }
        next.push(beam);
        kept.push({ parent: candidate.parent, token: candidate.token });
      }
      finished = finished.sort((a, b) => mean(b) - mean(a)).slice(0, beams);
      running = next;
      if (running.length === 0 || running[0]!.tokens.length >= limit) return null;
      const worst = finished.length === beams ? mean(finished[beams - 1]!) : Number.NEGATIVE_INFINITY;
      // The best a running beam could still reach is its present mean.
      return worst >= running[0]!.score / running[0]!.tokens.length ? null : kept;
    },
    /** The best finished translation, or the best unfinished one if none ended in time. */
    best(): number[] {
      return [...(finished.length > 0 ? finished : running)].sort((a, b) => mean(b) - mean(a))[0]?.tokens ?? [];
    },
  };
}
