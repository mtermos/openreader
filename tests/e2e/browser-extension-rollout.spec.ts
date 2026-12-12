import { expect, test } from '@playwright/test';
import { enterAnonymousLibrary } from './support/onboarding';

const RELEASES = 'https://github.com/richardr1126/openreader/releases';

test('library offers the browser extension and retains its dismissal', async ({ page }) => {
  await enterAnonymousLibrary(page);
  const banner = page.getByRole('complementary', { name: 'OpenReader Browser Extension beta' });
  await expect(banner.getByRole('link', { name: 'Get the extension' })).toHaveAttribute('href', RELEASES);
  await banner.getByRole('button', { name: 'Dismiss browser extension banner' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Add Documents', exact: true })).toBeVisible();
  await expect(banner).toBeHidden();
});

test('a blocked URL import offers the extension and pasting into a new document', async ({ page }) => {
  await enterAnonymousLibrary(page);
  await page.route('**/api/v1/documents', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({ status: 422, json: { error: { code: 'URL_IMPORT_FAILED', message: 'Failed to fetch the link (status 403)' } } });
  });
  await page.getByRole('button', { name: 'Add Documents', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add Documents' });
  await dialog.getByRole('button', { name: 'Import from Web', exact: true }).click();
  await expect(dialog.getByRole('link', { name: 'Get the browser extension' })).toHaveAttribute('href', RELEASES);
  await dialog.getByLabel('Source Web URL').fill('https://example.org/chapter');
  await dialog.getByLabel('Document Title (Optional)').fill('A chapter');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Try Again' })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Get the browser extension' })).toHaveAttribute('href', RELEASES);
  await dialog.getByRole('button', { name: 'Paste the text instead' }).click();
  await expect(dialog.getByPlaceholder('Document title (e.g. notes)')).toHaveValue('A chapter');
});
