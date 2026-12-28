import { hashOpKey } from '../../infrastructure/nats-adapters';
import { TranslatorDownloadingError, translateText } from '../../inference/translation/translator';
import type { WorkerOperationRequest } from '../../operations/contracts';
import { buildDocumentTranslationOperationKey } from '../../operations/keys';
import { documentTranslationArtifactPrefix } from '../../storage/artifact-addressing';
import { toComputeOperation } from '../compute-operation';
import type { ComputeWorkerRouteContext } from '../route-context';
import {
  apiErrorResponseSchema,
  computeOperationSchema,
  documentTranslationCancelResultSchema,
  documentTranslationCreateSchema,
  documentTranslationStatusSchema,
  documentTranslationSubjectSchema,
  jsonSchema,
  translationDownloadingSchema,
  translationRequestSchema,
  translationResponseSchema,
} from '../schemas';

const errorResponseSchema = jsonSchema(apiErrorResponseSchema);

/** Long enough for a fast connection to finish a first download inside the request. */
const DOWNLOAD_WAIT_MS = 30_000;

/**
 * The built-in offline translator. It uses local models only: no provider,
 * key or account is involved, and nothing is stored. A first use downloads
 * the model; if that takes longer than the wait, the answer is 503
 * with the download's progress and the download carries on.
 */
export function registerTranslationRoutes(context: ComputeWorkerRouteContext): void {
  const { app } = context;
  app.post('/v1/translations', {
    schema: {
      body: jsonSchema(translationRequestSchema),
      response: {
        200: jsonSchema(translationResponseSchema),
        400: errorResponseSchema,
        500: errorResponseSchema,
        503: jsonSchema(translationDownloadingSchema),
      },
    },
  }, async (request, reply) => {
    const parsed = translationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'Invalid request body' };
    }
    // The app drops a superseded request; stop between sentences instead of finishing it.
    const controller = new AbortController();
    reply.raw.once('close', () => {
      if (!reply.raw.writableEnded) controller.abort(new Error('Translation request closed'));
    });
    const startedAt = Date.now();
    try {
      const translation = await translateText({
        ...parsed.data,
        downloadWaitMs: DOWNLOAD_WAIT_MS,
        signal: controller.signal,
      });
      app.log.info({
        translator: parsed.data.translator,
        source: parsed.data.source,
        target: parsed.data.target,
        characters: parsed.data.text.length,
        durationMs: Date.now() - startedAt,
      }, 'translation.completed');
      return { translation };
    } catch (error) {
      if (controller.signal.aborted) return reply;
      if (error instanceof TranslatorDownloadingError) {
        reply.code(503);
        reply.header('Retry-After', '10');
        return { error: error.message, code: error.code, ...error.progress };
      }
      app.log.warn({
        translator: parsed.data.translator,
        source: parsed.data.source,
        target: parsed.data.target,
        name: error instanceof Error ? error.name : 'Error',
        message: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startedAt,
      }, 'translation.failed');
      reply.code(500);
      return { error: 'Translation failed' };
    }
  });
}

/**
 * Translated copies of a whole document, made in the background by the
 * `document_translation` operation. One operation per owner, document and
 * language: asking again joins the one already running.
 */
export function registerDocumentTranslationRoutes(context: ComputeWorkerRouteContext): void {
  const { app, deps, ensureOrphanedOpRecovery } = context;

  const current = async (subject: { storageUserId: string; sourceDocumentId: string; targetLanguage: string }) => {
    const index = await deps.operationStateStore.getOpIndex?.(buildDocumentTranslationOperationKey(subject));
    return index?.opId ? deps.operationStateStore.getOpState(index.opId) : null;
  };

  app.post('/v1/translations/documents', {
    schema: {
      body: jsonSchema(documentTranslationCreateSchema),
      response: { 202: jsonSchema(computeOperationSchema), 400: errorResponseSchema },
    },
  }, async (request, reply) => {
    const parsed = documentTranslationCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'Invalid request body' };
    }
    const operation: WorkerOperationRequest = {
      kind: 'document_translation',
      opKey: buildDocumentTranslationOperationKey(parsed.data),
      payload: parsed.data,
    };
    await ensureOrphanedOpRecovery();
    const state = await deps.orchestrator.enqueueOrReuse(operation);
    app.log.info({
      kind: operation.kind,
      opId: state.opId,
      jobId: state.jobId,
      status: state.status,
      opKeyHash: hashOpKey(operation.opKey).slice(0, 16),
    }, 'op.accepted');
    reply.code(202);
    return toComputeOperation(state);
  });

  app.post('/v1/translations/documents/status', {
    schema: {
      body: jsonSchema(documentTranslationSubjectSchema),
      response: { 200: jsonSchema(documentTranslationStatusSchema), 400: errorResponseSchema },
    },
  }, async (request, reply) => {
    const parsed = documentTranslationSubjectSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'Invalid request body' };
    }
    const operation = await current(parsed.data);
    return { operation: operation ? toComputeOperation(operation) : null };
  });

  app.post('/v1/translations/documents/cancel', {
    schema: {
      body: jsonSchema(documentTranslationSubjectSchema),
      response: { 200: jsonSchema(documentTranslationCancelResultSchema), 400: errorResponseSchema },
    },
  }, async (request, reply) => {
    const parsed = documentTranslationSubjectSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'Invalid request body' };
    }
    const index = await deps.operationStateStore.getOpIndex?.(buildDocumentTranslationOperationKey(parsed.data));
    let cancelled = false;
    // Failing the operation ends a running job at its next heartbeat.
    if (index?.opId && deps.orchestrator.markFailedIfUnchanged && deps.operationStateStore.getOpStateRecord) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const record = await deps.operationStateStore.getOpStateRecord(index.opId);
        if (!record || (record.state.status !== 'queued' && record.state.status !== 'running')) break;
        const settled = await deps.orchestrator.markFailedIfUnchanged({
          current: record.state, expectedRevision: record.revision,
          error: { code: 'TRANSLATION_CANCELLED', message: 'The translation was stopped.' },
        });
        if (settled) {
          cancelled = true;
          break;
        }
      }
    }
    if (cancelled) {
      // A stopped copy starts again from its first paragraph.
      const prefix = documentTranslationArtifactPrefix({ ...parsed.data, prefix: context.s3Prefix });
      const keys = await context.storage.listPrefix(prefix).catch(() => [] as string[]);
      await Promise.all(keys.map((key) => context.storage.deleteObject(key).catch(() => undefined)));
    }
    return { cancelled };
  });
}
