import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { openNewLibrary } from './support/onboarding';
import { savedByChoosing } from './support/preferences';
import { addProvider } from './support/providers';
import { startSpeechServer } from './support/speech-server';
import { uploadLibraryFiles } from './support/upload';

test('custom voice IDs persist in defaults and apply to one book in the reader', async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  // A book's voice is saved only once its provider has answered. This one names
  // no voices, so any ID may be right.
  const speech = await startSpeechServer({ secondsFor: () => 1, translate: (text) => text });
  await openNewLibrary(page);
  const providerName = `Custom voices ${testInfo.project.name}-${testInfo.repeatEachIndex}`;
  const provider = await addProvider(page, { slug: `custom-voices-${testInfo.project.name}-${testInfo.repeatEachIndex}`,
    displayName: providerName, providerType: 'custom-openai', baseUrl: speech.baseUrl, apiKey: 'custom-voice-journey', defaultModel: 'tts-1' });
  try {
    await page.goto('/app/settings?section=api');
    await page.getByRole('button', { name: 'Provider', exact: true }).click();
    await savedByChoosing(page, () => page.getByRole('option', { name: providerName, exact: true }).click());
    const originalVoice = (await page.getByRole('button', { name: /^Favorite / }).first()
      .getAttribute('aria-label'))!.slice('Favorite '.length);
    const customVoice = 'custom-voice-check';
    await page.getByText('Custom voice ID', { exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Custom voice ID', exact: true });
    await field.fill('');
    await expect(page.getByRole('button', { name: 'Use voice', exact: true })).toBeDisabled();
    await field.fill(customVoice);
    await savedByChoosing(page, () => page.getByRole('button', { name: 'Use voice', exact: true }).click());
    await page.reload();
    await expect(page.getByRole('button', { name: customVoice, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByText('Custom voice ID', { exact: true }).click();
    await expect(field).toHaveValue(customVoice);
    await page.setViewportSize({ width: 390, height: 844 });
    await field.scrollIntoViewIfNeeded();
    const useVoice = page.getByRole('button', { name: 'Use voice', exact: true });
    const buttonBox = (await useVoice.boundingBox())!;
    const inputBox = (await field.boundingBox())!;
    expect(buttonBox.x).toBeGreaterThan(inputBox.x + inputBox.width);
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(390);
    await page.screenshot({ path: test.info().outputPath('web-custom-voice.png') });
    await field.fill(originalVoice);
    // Closing Settings at once keeps the choice.
    await savedByChoosing(page, async () => {
      await useVoice.click();
      await page.getByRole('link', { name: 'Close settings', exact: true }).click();
    });
    await uploadLibraryFiles(page, resolve('tests/files/sample.md'));
    await page.getByRole('link', { name: 'sample.md', exact: true }).click();
    const dockVoice = page.getByRole('button', { name: /^Voice:/ }).first();
    await expect(dockVoice).toHaveAttribute('aria-label', `Voice: ${originalVoice}`);
    await dockVoice.click();
    const panel = page.getByRole('dialog', { name: 'Voice', exact: true });
    await panel.getByText('Custom voice ID', { exact: true }).click();
    await panel.getByRole('textbox', { name: 'Custom voice ID', exact: true }).fill(customVoice);
    await panel.getByRole('button', { name: 'Use voice', exact: true }).click();
    await expect(dockVoice).toHaveAttribute('aria-label', `Voice: ${customVoice}`);
    await panel.getByRole('button', { name: 'Use default', exact: true }).click();
    await expect(dockVoice).toHaveAttribute('aria-label', `Voice: ${originalVoice}`);
    await expect(panel.getByRole('button', { name: originalVoice, exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await provider.remove();
    await speech.stop();
  }
});

test('a voice picked while the last choice is still saving is kept', async ({ page }) => {
  await openNewLibrary(page);
  await page.goto('/app/settings?section=api');
  const favorites = page.getByRole('button', { name: /^Favorite / });
  await expect(favorites.nth(2)).toBeVisible();
  const [first, second] = await Promise.all([1, 2].map(async (index) => (
    (await favorites.nth(index).getAttribute('aria-label'))!.slice('Favorite '.length)
  )));

  const preferences = '**/api/user/state/preferences';
  let finishFirstSave!: () => void;
  const firstSaveMayFinish = new Promise<void>((resolve) => { finishFirstSave = resolve; });
  await page.route(preferences, async (route) => {
    if (route.request().method() === 'PUT') await firstSaveMayFinish;
    await route.continue();
  });
  const saving = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/user/state/preferences'));
  await page.getByRole('button', { name: first, exact: true }).click();
  await saving;
  await page.getByRole('button', { name: second, exact: true }).click();
  const secondSaved = page.waitForResponse((response) => response.request().method() === 'PUT'
    && response.url().endsWith('/api/user/state/preferences') && response.request().postDataJSON().patch.voice === second);
  finishFirstSave();
  await secondSaved;
  await page.reload();
  await expect(page.getByRole('button', { name: second, exact: true })).toHaveAttribute('aria-pressed', 'true');
});
