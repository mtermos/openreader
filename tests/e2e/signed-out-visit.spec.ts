import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { openAsNewOwner } from './support/owner';

const missingDocument = '0123456789abcdef'.repeat(4);

test('opening the app starts the owner’s session without a sign-in form', async ({ page }) => {
  await openAsNewOwner(page, '/');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('dialog', { name: 'Changelog', exact: true })).toBeVisible();
});

test('a stale session cookie is replaced and the link still opens', async ({ page, context, baseURL }) => {
  const stale = { name: 'better-auth.session_token', value: 'stale', url: baseURL! };
  await context.addCookies([stale]);
  await page.goto(`/pdf/${missingDocument}`, { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Can’t open this document', exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/pdf/${missingDocument}$`));
  expect((await context.cookies()).find((cookie) => cookie.name === stale.name)?.value).not.toBe(stale.value);
});

test('a page of another site cannot start the owner’s session', async ({ page, context, baseURL }) => {
  // Another host name, so the browser treats the link as coming from another site.
  const site = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<a href="${baseURL}/api/auth/local/session">Open the reader</a>`);
  });
  await new Promise<void>((resolve) => { site.listen(0, '127.0.0.1', resolve); });
  try {
    await page.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`);
    const refused = page.waitForResponse((response) => response.url().endsWith('/api/auth/local/session'));
    await page.getByRole('link', { name: 'Open the reader', exact: true }).click();
    expect((await refused).status()).toBe(403);
    expect(await context.cookies(baseURL)).toEqual([]);
  } finally {
    site.closeAllConnections();
    await new Promise<void>((resolve) => { site.close(() => resolve()); });
  }
});
