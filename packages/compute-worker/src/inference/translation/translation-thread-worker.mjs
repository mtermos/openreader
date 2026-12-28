// The built-in translator's models on their own thread (see translation-thread.ts):
// encoding and the token-by-token decoder run here, so none of it blocks the
// worker's event loop or playback.
import { workerData } from 'node:worker_threads';
import { configureComputeJobConcurrency } from '../../infrastructure/config.ts';
import { serveInferenceThread } from '../serve-inference-thread.mjs';
import { translatePiece } from './seq2seq.ts';

configureComputeJobConcurrency(workerData.jobConcurrency);
serveInferenceThread(() => undefined, (request) => translatePiece(request));
