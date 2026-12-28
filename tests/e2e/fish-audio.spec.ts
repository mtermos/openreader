import { expect, test } from '@playwright/test';
import { savedByChoosing, saveTyped } from './support/preferences';
import { openNewLibrary } from './support/onboarding';
import { addProvider } from './support/providers';

test('Fish Audio offers named voices for every model and preserves voice references', async ({ page }, testInfo) => {
  await openNewLibrary(page);
  await page.goto('/app/settings?section=providers');
  await page.getByRole('button', { name: 'Add provider', exact: true }).click();
  await page.getByRole('button', { name: /Fish Audio S2/ }).click();
  const editor = page.getByRole('dialog', { name: 'Add Fish Audio', exact: true });
  await expect(editor.getByRole('button', { name: 'Default model', exact: true })).toContainText('S2.1 Pro Free');
  await expect(editor.getByRole('textbox', { name: 'TTS instructions', exact: true })).toBeVisible();
  await editor.getByText('Advanced', { exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Slug', exact: true })).toHaveValue('fish-audio-2');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  const name = `Fish Audio ${testInfo.project.name}`;
  const provider = await addProvider(page, {
    slug: `fish-${testInfo.project.name}`, displayName: name, providerType: 'fish-audio',
    defaultModel: 's2.1-pro-free',
  });
  try {
    await page.goto('/app/settings?section=api');
    await page.getByRole('button', { name: 'Provider', exact: true }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Model', exact: true })).toContainText('S2.1 Pro Free');
    await expect(page.getByRole('slider', { name: 'Model speed', exact: true })).toHaveAttribute('max', '2');
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await expect(page.getByRole('option', { name: 'S2.1 Pro', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Other', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'S1', exact: true })).toHaveCount(0);
    await page.getByRole('option', { name: 'S2.1 Pro Free', exact: true }).click();
    for (const model of ['S2.1 Pro', 'S2 Pro', 'Drama 3', 'S2.1 Pro Free']) {
      await page.getByRole('button', { name: 'Model', exact: true }).click();
      await page.getByRole('option', { name: model, exact: true }).click();
      for (const voice of ['Sarah', 'Energetic Male', 'Adrian', 'Delia', 'Sheila', 'default']) {
        await expect(page.getByRole('button', { name: voice, exact: true })).toBeVisible();
      }
    }
    await page.getByRole('button', { name: 'Sarah', exact: true }).click();
    await page.getByRole('textbox', { name: 'Voice instructions', exact: true }).fill('Warm, calm narration');
    await saveTyped(page);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sarah', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Voices', exact: true }).getByRole('button', { pressed: false, name: 'default', exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search voices', exact: true }).fill('sarah');
    await expect(page.getByRole('button', { name: 'Sheila', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sarah', exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search voices', exact: true }).clear();
    await page.getByRole('button', { name: 'Sheila', exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('fish-voices.png') });
    await page.getByText('Custom voice ID', { exact: true }).click();
    await page.getByRole('textbox', { name: 'Custom voice ID', exact: true }).fill('fish-reference-check');
    await savedByChoosing(page, () => page.getByRole('button', { name: 'Use voice', exact: true }).click());
    await page.reload();
    await expect(page.getByRole('button', { name: 'fish-reference-check', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Model', exact: true })).toContainText('S2.1 Pro Free');
    await expect(page.getByRole('textbox', { name: 'Voice instructions', exact: true })).toHaveValue('Warm, calm narration');
    await page.screenshot({ path: test.info().outputPath('fish-audio.png') });
  } finally {
    await provider.remove();
  }
});
