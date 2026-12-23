import { stat } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';
import { createAccount, signInAdmin } from './support/admin';
import { declineOptionalCookies, closeChangelog } from './support/onboarding';
import { selectPassage } from './support/selection';
import { startSpeechServer } from './support/speech-server';
import { uploadLibraryFiles } from './support/upload';

const PARAGRAPHS = [
  'The river runs past the old mill.',
  'A heron waits beside the bridge.',
  'In the evening the water turns gold.',
];
const TRANSLATION = 'La rivière passe devant le vieux moulin.';
const EDITED_TRANSLATION = 'La rivière longe le vieux moulin.';
const SENTENCE_SECONDS = 3;
const TRANSLATION_SECONDS = 5;

async function signIn(page: Page, account: { email: string; password: string }) {
  await page.goto('/signin');
  await declineOptionalCookies(page);
  await page.getByPlaceholder('me@example.com').fill(account.email);
  await page.getByPlaceholder('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const privacy = page.getByRole('dialog', { name: 'Privacy & Data Usage', exact: true });
  await privacy.getByRole('checkbox', { name: 'I have read and agree to the', exact: true }).check();
  await privacy.getByRole('button', { name: 'Continue', exact: true }).click();
  await closeChangelog(page);
}

async function playbackSeconds(page: Page) {
  return Number(await page.getByRole('slider', { name: 'Playback position', exact: true }).inputValue());
}

test('reader translates a paragraph, repeats it aloud, hears both languages and downloads a bilingual audiobook', async ({ page, playwright }, testInfo) => {
  test.setTimeout(180_000);
  const speech = await startSpeechServer({
    secondsFor: (text) => text === EDITED_TRANSLATION ? TRANSLATION_SECONDS : SENTENCE_SECONDS,
    translate: () => TRANSLATION,
  });
  const admin = await signInAdmin(playwright);
  const run = `${testInfo.project.name}-${testInfo.repeatEachIndex}`;
  const providerName = `Study voice ${run}`;
  const provider = await admin.createProvider({
    slug: `study-voice-${run}`, displayName: providerName, providerType: 'custom-openai',
    baseUrl: speech.baseUrl, apiKey: 'study-journey', defaultModel: 'tts-1',
  });
  const account = await createAccount(playwright, `study-${run}`);
  try {
    await signIn(page, account);

    await test.step('choose the voice and the translation model', async () => {
      await page.goto('/app/settings?section=api');
      await page.getByRole('button', { name: 'Provider', exact: true }).click();
      await page.getByRole('option', { name: providerName, exact: true }).click();
      await page.getByRole('region', { name: 'Unsaved changes', exact: true }).getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Voice settings saved', { exact: true })).toBeVisible();

      // The server's own machine is an administrator's choice, not this reader's.
      await expect(page.getByRole('radio', { name: 'This machine', exact: true })).toHaveCount(0);
      await page.getByRole('textbox', { name: 'Translation model', exact: true }).fill('chat-model');
      await page.getByRole('button', { name: 'Translation provider', exact: true }).click();
      await page.getByRole('option', { name: providerName, exact: true }).click();
      await page.getByRole('button', { name: 'Save translation model', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
    });

    await test.step('set the study languages and a daily goal', async () => {
      await page.getByRole('button', { name: 'Word bank', exact: true }).first().click();
      await page.getByRole('radiogroup', { name: 'Source language', exact: true }).getByRole('radio', { name: 'English', exact: true }).click();
      await expect(page.getByRole('switch', { name: 'French', exact: true })).toBeChecked();
      await page.getByRole('radiogroup', { name: 'Daily listening goal', exact: true }).getByRole('radio', { name: '10', exact: true }).click();
      await expect(page.getByText('0 of 10 min today', { exact: true })).toBeVisible();
      await page.getByRole('link', { name: 'Close settings', exact: true }).click();
    });

    await uploadLibraryFiles(page, { name: 'river.txt', mimeType: 'text/plain', buffer: Buffer.from(PARAGRAPHS.join('\n\n')) });
    await page.getByRole('link', { name: 'river.txt', exact: true }).click();
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const study = page.getByRole('button', { name: 'Study tools', exact: true });
    const tools = page.getByRole('group', { name: 'Study tools', exact: true });
    await expect(play).toBeEnabled({ timeout: 30_000 });

    await test.step('correct and save the suggested translation of a paragraph', async () => {
      const form = page.getByRole('form', { name: 'Translate the selection', exact: true });
      const french = form.getByRole('textbox', { name: 'French', exact: true });
      await selectPassage(page, page.getByTestId('text-reader'), PARAGRAPHS[0]);
      await page.getByRole('button', { name: 'Translate', exact: true }).click();
      await expect(form.getByText(PARAGRAPHS[0], { exact: true })).toBeVisible();
      await expect(french).toHaveValue(TRANSLATION);
      // Writing clears the page's selection; the form stays with its passage.
      await french.click();
      await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeHidden();
      await french.fill(EDITED_TRANSLATION);
      await form.getByRole('button', { name: 'Save translation', exact: true }).click();
      await expect(form).toBeHidden();
    });

    await test.step('repeat each sentence aloud', async () => {
      await study.click();
      await tools.getByRole('button', { name: 'Pause after each sentence so you can say it', exact: true }).click();
      await page.keyboard.press('Escape');
      await play.click();
      // The first sentence ends, the player waits for the reader, then goes on by itself.
      await expect(page.getByText('Your turn', { exact: true })).toBeVisible({ timeout: 60_000 });
      await expect(play).toBeVisible();
      const heldAt = await playbackSeconds(page);
      await expect(pause).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('Your turn', { exact: true })).toHaveCount(0);
      await expect.poll(() => playbackSeconds(page)).toBeGreaterThan(heldAt);
      await study.click();
      await tools.getByRole('button', { name: 'Pause after each sentence so you can say it', exact: true }).click();
      await page.keyboard.press('Escape');
      await pause.click();
      await expect(play).toBeVisible();
    });

    await test.step('hear the translation beside the paragraph', async () => {
      await page.getByRole('button', { name: 'Skip backward', exact: true }).click();
      await study.click();
      await tools.getByRole('button', { name: 'Side by side', exact: true }).click();
      const columns = page.getByRole('group', { name: 'Side by side', exact: true });
      const translated = columns.getByRole('button', { name: EDITED_TRANSLATION, exact: true });
      await expect(translated).toBeVisible();
      expect(speech.spoken).not.toContain(EDITED_TRANSLATION);
      await translated.click();
      await expect(columns.getByRole('button', { name: 'French', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => speech.spoken).toContain(EDITED_TRANSLATION);
      await expect(play).toBeVisible();
      await columns.getByRole('button', { name: 'Close: Side by side', exact: true }).click();
    });

    await test.step('download a bilingual audiobook', async () => {
      await page.getByRole('button', { name: 'Open audiobook export', exact: true }).click();
      const panel = page.getByRole('dialog', { name: 'Export audiobook', exact: true });
      await panel.getByRole('checkbox', { name: 'Then speak each paragraph in French', exact: true }).check();
      await panel.getByRole('button', { name: /^(Generate|Resume|Build file)$/ }).click();
      await expect(panel.getByText('Ready', { exact: true })).toBeVisible({ timeout: 60_000 });
      const downloading = page.waitForEvent('download');
      await panel.getByRole('button', { name: 'Download', exact: true }).click();
      const { size } = await stat(await (await downloading).path());
      // 128 kbps: three sentences and the one saved translation, nothing twice.
      const seconds = size / 16_000;
      const expected = PARAGRAPHS.length * SENTENCE_SECONDS + TRANSLATION_SECONDS;
      expect(Math.abs(seconds - expected), `${seconds}s of audio`).toBeLessThan(1.5);
      expect(speech.spoken.filter((text) => text === PARAGRAPHS[1])).toHaveLength(1);
      await panel.getByRole('button', { name: 'Close', exact: true }).click();
    });

    await test.step('the library counts today', async () => {
      await page.getByRole('link', { name: 'Back to documents', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'of 10 min today' })).toBeVisible();
      await expect(page.getByText(/1 day/)).toBeVisible();
    });
  } finally {
    await account.remove();
    await admin.deleteProvider(provider.id);
    await speech.stop();
  }
});
