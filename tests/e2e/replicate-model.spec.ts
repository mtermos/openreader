import { expect, test } from '@playwright/test';
import { openNewLibrary } from './support/onboarding';
import { addProvider } from './support/providers';

test('Replicate offers the current Inworld model and its voices', async ({ page }, testInfo) => {
  await openNewLibrary(page);
  const name = `Inworld catalog ${testInfo.project.name}`;
  const provider = await addProvider(page, {
    slug: `inworld-catalog-${testInfo.project.name}`, displayName: name, providerType: 'replicate',
    defaultModel: 'inworld/realtime-tts-1.5-mini',
  });
  try {
    await page.goto('/app/settings?section=api');
    await page.getByRole('button', { name: 'Provider', exact: true }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Model', exact: true })).toContainText('inworld/realtime-tts-1.5-mini');
    await expect(page.getByRole('button', { name: 'Ashley', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await expect(page.getByRole('option', { name: 'inworld/realtime-tts-1.5-mini', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'inworld/tts-1.5-mini', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: /alphanumericuser\/kokoro-82m/ })).toHaveCount(0);
  } finally {
    await provider.remove();
  }
});
