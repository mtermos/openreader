import { expect, type Page } from '@playwright/test';
import { openAsNewOwner } from './owner';

export async function closeChangelog(page: Page) {
  const changelogDialog = page.getByRole('dialog', { name: 'Changelog', exact: true });
  const changelogPanel = page.getByTestId('changelog-modal');
  const closeButton = changelogDialog.getByRole('button', { name: 'Close changelog', exact: true });
  await expect(changelogPanel).toBeVisible();
  await expect(closeButton).toBeVisible();

  const [panelBox, closeBox] = await Promise.all([
    changelogPanel.boundingBox(),
    closeButton.boundingBox(),
  ]);
  expect(panelBox).not.toBeNull();
  expect(closeBox).not.toBeNull();
  expect(closeBox!.x).toBeGreaterThan(panelBox!.x + panelBox!.width / 2);

  await closeButton.click();
  await expect.poll(() => changelogDialog.evaluateAll((dialogs) => (
    dialogs.length === 0 || getComputedStyle(dialogs[0]).pointerEvents === 'none'
  ))).toBe(true);
}

/** A browser that has never opened the app, to its owner's empty library. */
export async function openNewLibrary(page: Page) {
  await openAsNewOwner(page, '/app');
  await closeChangelog(page);
  await expect(
    page.getByText('Drop your file(s) here, or click to select', { exact: true }),
  ).toBeVisible();
}
