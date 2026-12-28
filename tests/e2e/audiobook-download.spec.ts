import { expect, test } from '@playwright/test';
import { asNewOwner, openAsNewOwner } from './support/owner';

const missingDocument = '0123456789abcdef'.repeat(4);

test('a download link opens for the owner, then explains an audiobook that is gone', async ({ page }) => {
  await page.goto('/audiobooks/0123456789abcdef/abcdef12');
  await expect(page.getByRole('heading', { name: 'Sign in to download this audiobook', exact: true })).toBeVisible();
  await asNewOwner(page.context(), () => page.getByRole('link', { name: 'Sign in', exact: true }).click());

  await expect(page.getByRole('heading', { name: 'Can’t open this audiobook', exact: true })).toBeVisible();
  await expect(page.getByText('It was deleted, or Owner doesn’t have access.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/audiobooks\/0123456789abcdef\/abcdef12$/);
});

test('a reader link keeps its place in a browser that has not opened the app', async ({ page }) => {
  await openAsNewOwner(page, `/pdf/${missingDocument}`);
  await expect(page).toHaveURL(new RegExp(`/pdf/${missingDocument}$`));
  await expect(page.getByRole('heading', { name: 'Can’t open this document', exact: true })).toBeVisible();
  await expect(page.getByText('It was deleted, or Owner doesn’t have access.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to library', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
});
