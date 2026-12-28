import { getComputeJobConcurrency } from '../../infrastructure/config';
import { createInferenceThread } from '../inference-thread';
import type { TranslationPieceRequest } from './seq2seq';

const thread = createInferenceThread('inference/translation/translation-thread-worker',
  () => ({ jobConcurrency: getComputeJobConcurrency() }));

/** One sentence piece through one model, whose files must already be downloaded. */
export function translatePieceOnThread(request: TranslationPieceRequest): Promise<string> {
  return thread.call<string>(request);
}
