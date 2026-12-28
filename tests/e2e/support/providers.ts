import { expect, type Page } from '@playwright/test';

/** Adds a shared provider through the admin API, for a journey that only uses one. */
export async function addProvider(page: Page, data: Record<string, unknown>) {
  const created = await page.request.post('/api/admin/providers', { data });
  expect(created.status(), await created.text()).toBe(201);
  const { provider } = await created.json() as { provider: { id: string; slug: string } };
  return {
    ...provider,
    remove: async () => {
      expect((await page.request.delete(`/api/admin/providers/${provider.id}`)).ok()).toBe(true);
    },
  };
}
