import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAdminContext: vi.fn(),
  listTasks: vi.fn(),
  runDueTasks: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock('@/lib/server/auth/admin', () => ({
  requireAdminContext: mocks.requireAdminContext,
}));
vi.mock('@/lib/server/tasks/engine', () => ({
  listTasks: mocks.listTasks,
  runDueTasks: mocks.runDueTasks,
  updateTask: mocks.updateTask,
}));

describe('scheduled task routes', () => {
  beforeEach(() => {
    mocks.requireAdminContext.mockReset();
    mocks.requireAdminContext.mockResolvedValue({ userId: 'admin-1' });
    mocks.listTasks.mockReset();
    mocks.listTasks.mockResolvedValue([]);
    mocks.runDueTasks.mockReset();
    mocks.runDueTasks.mockResolvedValue(undefined);
    mocks.updateTask.mockReset();
    mocks.updateTask.mockResolvedValue(undefined);
  });

  test('admin task list enforces admin authorization', async () => {
    const denied = new Response('Forbidden', { status: 403 });
    mocks.requireAdminContext.mockResolvedValue(denied);
    const { GET } = await import('../../src/app/api/admin/tasks/route');

    const response = await GET(new NextRequest('http://localhost/api/admin/tasks'));

    expect(response).toBe(denied);
    expect(mocks.listTasks).not.toHaveBeenCalled();
  });

  test('clamps intervals to the scheduler tick and rejects shorter ones', async () => {
    mocks.listTasks.mockResolvedValue([{
      key: 'cleanup-temp-uploads',
      intervalMs: 1_000,
    }]);
    const { GET } = await import('../../src/app/api/admin/tasks/route');
    const listResponse = await GET(new NextRequest('http://localhost/api/admin/tasks'));
    await expect(listResponse.json()).resolves.toMatchObject({
      tasks: [{ intervalMs: 60_000 }],
      minimumIntervalMs: 60_000,
    });

    const { PATCH } = await import('../../src/app/api/admin/tasks/[key]/route');
    const patchResponse = await PATCH(new NextRequest('http://localhost/api/admin/tasks/cleanup-temp-uploads', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ intervalMs: 59_000 }),
    }), { params: Promise.resolve({ key: 'cleanup-temp-uploads' }) });

    expect(patchResponse.status).toBe(400);
    expect(mocks.updateTask).not.toHaveBeenCalled();
  });
});
