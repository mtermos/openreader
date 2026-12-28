import { expect, type Page } from '@playwright/test';

/**
 * Choices in Model & Voice save by themselves; this waits for the save one causes
 * and returns what it stored. Wait for an earlier choice's save first, or this
 * can return that one.
 */
export async function savedByChoosing(page: Page, choose: () => Promise<void>): Promise<Record<string, unknown>> {
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT'
    && response.url().endsWith('/api/user/state/preferences') && response.ok());
  await choose();
  return ((await saved).request().postDataJSON() as { patch: Record<string, unknown> }).patch;
}

/** Saves what was typed in Model & Voice, which waits for Save. */
export async function saveTyped(page: Page) {
  const unsaved = page.getByRole('region', { name: 'Unsaved changes', exact: true });
  // The bar is hidden while an earlier choice is being saved.
  await expect(unsaved).toBeVisible();
  await savedByChoosing(page, () => unsaved.getByRole('button', { name: 'Save', exact: true }).click());
  await expect(unsaved).toBeHidden();
}
