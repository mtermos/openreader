import type { Page } from '@playwright/test';

/** Choices in Model & Voice save by themselves; this waits for the save one causes and returns what it stored. */
export async function savedByChoosing(page: Page, choose: () => Promise<void>): Promise<Record<string, unknown>> {
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT'
    && response.url().endsWith('/api/user/state/preferences') && response.ok());
  await choose();
  return ((await saved).request().postDataJSON() as { patch: Record<string, unknown> }).patch;
}
