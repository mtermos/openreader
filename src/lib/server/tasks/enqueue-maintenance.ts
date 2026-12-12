import { getComputeWorkerClient, isComputeWorkerAvailable } from '@/lib/server/compute-worker/client';
import { isS3Configured } from '@/lib/server/storage/s3';
import type { MaintenanceRequest } from '@/lib/server/compute-worker/protocol';
import type { TaskContext, TaskResult } from './types';

export async function enqueueMaintenanceTask(task: MaintenanceRequest['task'], context: TaskContext): Promise<TaskResult> {
  if (!isS3Configured()) return { summary: 'Skipped: object storage not configured' };
  if (!isComputeWorkerAvailable()) throw new Error('Compute worker is required for maintenance');
  const operation = await getComputeWorkerClient().createMaintenanceOperation({
    task, runId: context.runId,
    ...(task === 'repair-storage-usage' ? { activeSince: context.cursor ? Date.now() - 7 * 86_400_000 : 0 } : {}),
  });
  return { operationId: operation.opId, summary: 'Queued for cleanup' };
}
