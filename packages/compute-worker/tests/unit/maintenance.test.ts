import { describe, expect, test, vi } from 'vitest';
import { createMaintenanceHandler } from '../../src/jobs/maintenance';
import type { ArtifactStorage, StoredObjectSummary } from '../../src/infrastructure/storage';
import type { registerCleanupRoutes } from '../../src/api/routes/cleanup';
import { maintenanceOperationCreateSchema } from '../../src/api/schemas';
import { deletePrefix } from '../../src/storage/prefix-cleanup';

const documentId = 'a'.repeat(64);
const otherDocumentId = 'b'.repeat(64);
const measurements = vi.hoisted(() => ({ measure: vi.fn(async () => undefined), scopes: [] as string[] }));
vi.mock('../../src/storage/audio-usage', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/storage/audio-usage')>(),
  createDocumentAudioReporter: (input: { documentId: string }) => {
    measurements.scopes.push(input.documentId);
    return { measure: measurements.measure };
  },
}));

function setup(objects: StoredObjectSummary[] = []) {
  const deleted: string[] = [];
  const storage = {
    async *listPrefixPages(prefix: string) { yield objects.filter((object) => object.key.startsWith(prefix)); },
    listPrefix: vi.fn(async () => []),
    listChildPrefixes: vi.fn(async () => []),
    deleteObject: vi.fn(async (key: string) => { deleted.push(key); }),
  } as unknown as ArtifactStorage;
  const cleanup = {
    cleanupUserStorage: vi.fn(async () => ({ deletedObjects: 0, deletedDocumentArtifacts: 0 })),
    clearPlaybackScope: vi.fn(async () => ({})),
  } as unknown as ReturnType<typeof registerCleanupRoutes>;
  const step = vi.fn(async (_body: Record<string, unknown>): Promise<unknown> => ({ ok: true }));
  const progress = vi.fn(async () => undefined);
  const run = createMaintenanceHandler({
    storage, s3Prefix: 'test', cleanup,
    databaseStep: step as Parameters<typeof createMaintenanceHandler>[0]['databaseStep'],
    logger: { warn: vi.fn() },
  });
  return { storage, cleanup, step, progress, deleted, run };
}

const cleanupRow = (userId: string, rowDocumentId: string | null) =>
  ({ id: `${userId}-row`, userId, documentId: rowDocumentId, notBeforeMs: 0, attempts: 0 });

/** Database steps for one due page of queued cleanups, then an empty one. */
const cleanupQueue = (rows: ReturnType<typeof cleanupRow>[]) => async (body: Record<string, unknown>) => (
  body.action === 'cleanup-next'
    ? body.after === null ? { rows, after: 'last', done: false } : { rows: [], after: null, done: true }
    : { ok: true });

describe('durable maintenance execution', () => {
  test('backfills discovered audio and repairs ledger-only documents through the worker', async () => {
    measurements.scopes.length = 0;
    const { run, step } = setup([{ key: `test/tts_playback_segments_audio_v1/users/reader/docs/${documentId}/1/hash/segment.mp3`, size: 10, lastModifiedMs: 1 }]);
    step.mockImplementation(async (body) => {
      if (body.action === 'storage-users') return { userIds: body.after ? [] : ['reader'] };
      if (body.action === 'storage-documents') return { documentIds: [otherDocumentId] };
      throw new Error('Unexpected database step');
    });
    expect(await run({ task: 'repair-storage-usage', runId: 'repair', activeSince: 0 }, 0)).toMatchObject({ completed: 1, failed: 0 });
    expect(measurements.scopes.sort()).toEqual([documentId, otherDocumentId].sort());
    expect(measurements.measure).toHaveBeenCalledWith(true, true);
  });
  test('a repair that fails for one user still repairs the others', async () => {
    measurements.scopes.length = 0;
    const { run, step } = setup();
    step.mockImplementation(async (body) => {
      if (body.action === 'storage-users') return { userIds: body.after ? [] : ['broken', 'healthy'] };
      if (body.action === 'storage-documents') {
        if (body.userId === 'broken') throw new Error('broker unavailable');
        return { documentIds: [documentId] };
      }
      throw new Error('Unexpected database step');
    });
    expect(await run({ task: 'repair-storage-usage', runId: 'repair', activeSince: 0 }, 0)).toMatchObject({ completed: 1, failed: 1 });
    expect(measurements.scopes).toEqual([documentId]);
  });

  test('queued cleanup deletes storage before settling its row and publishes progress', async () => {
    const { run, step, cleanup, progress } = setup();
    // An earlier version queued a whole account's storage as a row without a document.
    const rows = [cleanupRow('reader', documentId), cleanupRow('gone', null)];
    step.mockImplementation(cleanupQueue(rows));
    const result = await run({ task: 'retry-storage-cleanups', runId: 'run' }, 0, { onProgress: progress });
    expect(result).toEqual({ summary: 'Cleared 2 storage scope(s); 0 failed', completed: 2, failed: 0 });
    expect(cleanup.clearPlaybackScope).toHaveBeenCalledExactlyOnceWith({ storageUserId: 'reader', documentId });
    expect(cleanup.cleanupUserStorage).toHaveBeenCalledExactlyOnceWith({ storageUserId: 'gone', namespace: null, documentIds: [] });
    expect(step.mock.calls.map(([body]) => body)).toEqual([
      { action: 'cleanup-next', after: null },
      { action: 'cleanup-settle', row: rows[0] }, { action: 'cleanup-settle', row: rows[1] },
      { action: 'cleanup-next', after: 'last' },
    ]);
    expect(vi.mocked(cleanup.clearPlaybackScope).mock.invocationCallOrder[0]).toBeLessThan(step.mock.invocationCallOrder[1]);
    expect(progress).toHaveBeenLastCalledWith({ phase: 'Clearing queued storage', completed: 2, failed: 0 });
  });

  test('retries transient failures, backs off persistent failures and keeps clearing the rest', async () => {
    const { run, step, cleanup } = setup();
    const rows = ['broken', 'transient', 'healthy'].map((userId) => cleanupRow(userId, documentId));
    step.mockImplementation(cleanupQueue(rows));
    const tries = new Map<string, number>();
    vi.mocked(cleanup.clearPlaybackScope).mockImplementation(async ({ storageUserId }) => {
      const attempt = (tries.get(storageUserId) ?? 0) + 1;
      tries.set(storageUserId, attempt);
      if (storageUserId === 'broken' || (storageUserId === 'transient' && attempt === 1)) throw new Error('storage unavailable');
      return {} as Awaited<ReturnType<typeof cleanup.clearPlaybackScope>>;
    });
    expect(await run({ task: 'retry-storage-cleanups', runId: 'run' }, 0)).toMatchObject({ completed: 2, failed: 1 });
    expect(step).toHaveBeenCalledWith({ action: 'cleanup-settle', row: rows[0], failed: true });
    expect(step).not.toHaveBeenCalledWith({ action: 'cleanup-settle', row: rows[0] });
    expect(step).toHaveBeenCalledWith({ action: 'cleanup-settle', row: rows[2] });
    expect(tries.get('broken')).toBe(3);
  });

  test('a failed settle is retried after storage has already been removed', async () => {
    const { run, step, cleanup } = setup();
    const queue = cleanupQueue([cleanupRow('reader', documentId)]);
    let settles = 0;
    step.mockImplementation(async (body) => {
      if (body.action === 'cleanup-settle' && ++settles === 1) throw new Error('database unavailable');
      return queue(body);
    });
    expect(await run({ task: 'retry-storage-cleanups', runId: 'run' }, 0)).toMatchObject({ completed: 1, failed: 0 });
    expect(cleanup.clearPlaybackScope).toHaveBeenCalledTimes(2);
    expect(settles).toBe(2);
  });

  test('a replacement delivery can finish the cleanup after the first loses ownership', async () => {
    const { run, step, cleanup } = setup();
    const row = cleanupRow('reader', documentId);
    step.mockImplementation(cleanupQueue([row]));
    const controller = new AbortController();
    vi.mocked(cleanup.clearPlaybackScope).mockImplementationOnce(async () => {
      controller.abort(new Error('Delivery superseded'));
      return {} as Awaited<ReturnType<typeof cleanup.clearPlaybackScope>>;
    });
    const request = { task: 'retry-storage-cleanups' as const, runId: 'run' };
    await expect(run(request, 0, { signal: controller.signal })).rejects.toThrow('Delivery superseded');
    expect(step.mock.calls.map(([body]) => body.action)).toEqual(['cleanup-next']);
    await expect(run(request, 0)).resolves.toMatchObject({ completed: 1, failed: 0 });
    expect(step).toHaveBeenCalledWith({ action: 'cleanup-settle', row });
  });

  test('reaper preserves young and owned blobs and deletes source objects last', async () => {
    const now = Date.now();
    const young = 'c'.repeat(64);
    const { run, step, storage, deleted } = setup([
      { key: `test/documents_v1/${documentId}`, lastModifiedMs: now - 7_200_000, size: 1 },
      { key: `test/documents_v1/${otherDocumentId}`, lastModifiedMs: now - 7_200_000, size: 1 },
      { key: `test/documents_v1/${young}`, lastModifiedMs: now, size: 1 },
    ]);
    // More than one 32-key batch per cleaner, so a held lease must not stop early.
    vi.mocked(storage.listPrefix).mockImplementation(async (prefix) => Array.from({ length: 40 }, (_, index) => `${prefix}k${index}`));
    step.mockImplementation(async (body) => body.action === 'reap-claim'
      ? { owner: body.documentId === documentId ? 'lease' : null } : { ok: true, renewed: true });
    const result = await run({ task: 'reap-orphaned-blobs', runId: 'run' }, 0);
    expect(result.completed).toBe(1);
    expect(deleted).toHaveLength(3 * 40 + 1);
    expect(deleted.at(-1)).toBe(`test/documents_v1/${documentId}`);
    expect(deleted).not.toContain(`test/documents_v1/${otherDocumentId}`);
    expect(step).not.toHaveBeenCalledWith({ action: 'reap-claim', documentId: young });
    expect(step).toHaveBeenCalledWith({ action: 'reap-release', documentId, owner: 'lease' });
  });

  test('expired-file cleanup removes stale uploads and account ZIPs and preserves audiobook storage', async () => {
    const stale = Date.now() - 8 * 86_400_000;
    const { run, deleted } = setup([
      { key: 'test/document_uploads_temp_v1/upload', lastModifiedMs: stale, size: 1 },
      { key: 'test/document_uploads_temp_v1/fresh', lastModifiedMs: Date.now(), size: 1 },
      { key: 'test/account_exports_v1/users/u/export/archive.zip', lastModifiedMs: stale, size: 1 },
      { key: 'test/tts_playback_exports_v1/users/u/book.m4b', lastModifiedMs: stale, size: 1 },
    ]);
    const result = await run({ task: 'cleanup-temp-uploads', runId: 'run' }, 0);
    expect(result).toMatchObject({ completed: 2, failed: 0 });
    expect(result.summary).toContain('1 account export(s)');
    expect(deleted).toEqual(['test/document_uploads_temp_v1/upload', 'test/account_exports_v1/users/u/export/archive.zip']);
  });

  test('accepts only the maintenance tasks the worker runs', () => {
    const runId = '00000000-0000-4000-8000-000000000000';
    expect(maintenanceOperationCreateSchema.safeParse({ task: 'expire-anonymous-users', runId }).success).toBe(false);
    expect(maintenanceOperationCreateSchema.safeParse({ task: 'delete-users', runId }).success).toBe(false);
    expect(maintenanceOperationCreateSchema.safeParse({ task: 'retry-storage-cleanups', runId, userIds: ['u1'] }).success).toBe(false);
    expect(maintenanceOperationCreateSchema.safeParse({ task: 'retry-storage-cleanups', runId }).success).toBe(true);
  });

  test('prefix deletion stops between batches once asked to', async () => {
    const { storage, deleted } = setup();
    vi.mocked(storage.listPrefix).mockResolvedValue(Array.from({ length: 40 }, (_, index) => `p/${index}`));
    let stop = false;
    vi.mocked(storage.deleteObject).mockImplementation(async (key: string) => { deleted.push(key); stop = true; });
    await expect(deletePrefix(storage, 'p/', () => stop)).rejects.toThrow('stopped');
    expect(deleted).toHaveLength(32);
  });

  test('reaper stops deleting derived artifacts once its lease renewal is refused', async () => {
    // Only the renewal interval is faked; the retry backoff stays real.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { run, step, storage, deleted } = setup([
        { key: `test/documents_v1/${documentId}`, lastModifiedMs: Date.now() - 7_200_000, size: 1 },
      ]);
      vi.mocked(storage.listPrefix).mockImplementation(async (prefix) => Array.from({ length: 40 }, (_, index) => `${prefix}k${index}`));
      vi.mocked(storage.deleteObject).mockImplementation(async (key: string) => {
        deleted.push(key);
        await vi.advanceTimersByTimeAsync(30_000);
      });
      step.mockImplementation(async (body) => body.action === 'reap-claim'
        ? { owner: 'lease' } : body.action === 'reap-renew' ? { renewed: false } : { ok: true });
      const result = await run({ task: 'reap-orphaned-blobs', runId: 'run' }, 0);
      expect(result).toMatchObject({ completed: 0, failed: 1 });
      // Each cleaner stops after its first batch; the source blob is never removed.
      expect(deleted.filter((key) => /k(3[2-9])$/.test(key))).toEqual([]);
      expect(deleted).not.toContain(`test/documents_v1/${documentId}`);
    } finally {
      vi.useRealTimers();
    }
  });
});
