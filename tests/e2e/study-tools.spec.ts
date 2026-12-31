import { resolve } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { openNewLibrary } from './support/onboarding';
import { uploadLibraryFiles } from './support/upload';

const FIRST_SENTENCE = 'La vieille maison se trouvait au bout du chemin, et le soir la lumière de ses fenêtres tombait sur le jardin.';

async function openFrenchSample(page: Page) {
  await openNewLibrary(page);
  await uploadLibraryFiles(page, resolve('tests/files/french-sample.txt'));
  await page.getByRole('link', { name: 'french-sample.txt', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Playback position', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/La vieille maison se trouvait au bout du chemin/)).toBeVisible();
}

async function chooseStudyTool(page: Page, name: string) {
  await page.getByRole('button', { name: 'Study tools', exact: true }).click();
  await page.getByRole('group', { name: 'Study tools', exact: true }).getByRole('button', { name, exact: true }).click();
}

test('reader keeps every study tool in one menu and one panel at a time', async ({ page }) => {
  test.setTimeout(60_000);
  await openFrenchSample(page);

  const controls = page.getByRole('region', { name: 'Playback controls', exact: true });
  const menu = page.getByRole('group', { name: 'Study tools', exact: true });
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Study tools', exact: true }).click();
  await expect(menu.getByRole('group', { name: 'Listen', exact: true })).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Practice', exact: true })).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Words', exact: true })).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Editions', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: 'Study tools', exact: true })).toBeFocused();

  // The segment holds three sentences; the board rebuilds only the first.
  await chooseStudyTool(page, 'Rebuild this sentence');
  const board = controls.getByRole('group', { name: 'Rebuild this sentence', exact: true });
  await expect(board).toBeVisible();
  await expect(menu).toBeHidden();
  const words = FIRST_SENTENCE.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? [];
  await expect(board.getByLabel('Words', { exact: true }).getByRole('button')).toHaveCount(words.length);
  for (const word of words) {
    await board.getByLabel('Words', { exact: true }).getByRole('button', { name: word, exact: true }).first().click();
  }
  await expect(board.getByRole('status')).toHaveText('In order.');

  // Opening another panel replaces the board instead of stacking under it.
  await chooseStudyTool(page, 'Pair another edition');
  const pairing = controls.getByRole('group', { name: 'Pair another edition', exact: true });
  await expect(pairing.getByText('No other book in the library yet.', { exact: true })).toBeVisible();
  await expect(board).toHaveCount(0);
  await pairing.getByRole('button', { name: 'Close: Pair another edition', exact: true }).click();
  await expect(pairing).toHaveCount(0);

  await chooseStudyTool(page, 'Dictate this sentence');
  const dictation = page.getByRole('group', { name: 'Dictation', exact: true });
  await dictation.getByRole('textbox', { name: 'Type what you heard', exact: true }).fill('la vieille maison');
  await dictation.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(dictation.getByRole('status')).toHaveText('Not yet. Accents and Arabic letters count.');
  await dictation.getByRole('textbox', { name: 'Type what you heard', exact: true }).fill(FIRST_SENTENCE);
  await dictation.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(dictation.getByRole('status')).toHaveText('Matches.');
  await dictation.getByRole('button', { name: 'Close: Dictate', exact: true }).click();
  await expect(dictation).toHaveCount(0);

  // A phone keeps the transport controls clear of the study tools.
  await page.setViewportSize({ width: 390, height: 844 });
  const study = await page.getByRole('button', { name: 'Study tools', exact: true }).boundingBox();
  const play = await controls.getByRole('button', { name: 'Play', exact: true }).boundingBox();
  expect(study).not.toBeNull();
  expect(play).not.toBeNull();
  expect(study!.y + study!.height).toBeLessThanOrEqual(play!.y);
  const overflows = await controls.evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(overflows).toBe(false);
});

test('reader reads a French book beside its Arabic translation, one sentence at a time', async ({ page }) => {
  test.setTimeout(60_000);
  // The built-in translator is a large download; its answers are not what this journey is about.
  await page.route('**/api/translate', async (route) => {
    const { text, target } = route.request().postDataJSON() as { text: string; target: string };
    await route.fulfill({ json: { translation: `${target} ${text}` } });
  });
  await openFrenchSample(page);
  await chooseStudyTool(page, 'Side by side');

  const split = page.getByRole('region', { name: 'Side by side', exact: true });
  const translation = split.getByRole('region', { name: 'Translation', exact: true });
  const sentences = translation.getByRole('button');
  await expect(sentences).toHaveCount(3);
  await expect(sentences.first()).toHaveText(`en ${FIRST_SENTENCE}`);

  // Every other language is offered, whichever one is being studied.
  await page.getByRole('button', { name: 'Translation: English', exact: true }).click();
  const languages = page.getByRole('radiogroup', { name: 'To', exact: true });
  await expect(languages.getByRole('radio')).toHaveText(['English', 'العربية']);
  await languages.getByRole('radio', { name: 'العربية', exact: true }).click();
  await expect(sentences.first()).toHaveText(`ar ${FIRST_SENTENCE}`);

  // One recording holds all three sentences; only the one about to be spoken is lit, on both sides.
  await expect(page.locator('.openreader-html-highlight-sentence')).toHaveText(FIRST_SENTENCE);
  await expect(translation.locator('[aria-current="true"]')).toHaveText(`ar ${FIRST_SENTENCE}`);

  // The two texts start at the same height.
  const [book, beside] = await Promise.all([page.getByRole('region', { name: 'Document text', exact: true }).boundingBox(), translation.boundingBox()]);
  expect(beside!.y).toBe(book!.y);

  const painted = (name: string) => page.evaluate((key) => {
    const { highlights } = CSS as unknown as { highlights: Map<string, Iterable<Range>> };
    return Array.from(highlights.get(key) ?? []).map((range) => range.toString()).join('');
  }, name);
  await sentences.nth(1).hover();
  await expect(sentences.nth(1)).toHaveAttribute('data-lit', '');
  await expect.poll(() => painted('openreader-split-pair')).toMatch(/^C’est là .*\.$/);

  // Pointing at the book takes one sentence too, on the space between two words as on a word. A click moves there.
  const gap = await page.getByText(/La vieille maison se trouvait au bout du chemin/).first().evaluate((element) => {
    const walker = document.createTreeWalker(element.closest('p') ?? element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(' grande partie');
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const box = range.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }
    throw new Error('The second sentence is not on the page');
  });
  await page.mouse.move(gap.x, gap.y);
  await expect.poll(() => painted('openreader-seek-hover')).toMatch(/^C’est là .*\.$/);
  await expect(sentences.nth(1)).toHaveAttribute('data-lit', '');
  await page.mouse.click(gap.x, gap.y);
  await expect(page.locator('.openreader-html-highlight-sentence')).toHaveText(/^C’est là .*\.$/);
  await expect(translation.locator('[aria-current="true"]')).toHaveText(/^ar C’est là .*\.$/);

  await page.getByRole('button', { name: 'Close: Side by side', exact: true }).click();
  await expect(split).toHaveCount(0);
});

test('reader saves a spoken word and the word bank reviews, filters and downloads it', async ({ page }) => {
  test.setTimeout(90_000);
  await openFrenchSample(page);

  const controls = page.getByRole('region', { name: 'Playback controls', exact: true });
  await chooseStudyTool(page, 'Save word');
  const saveWord = controls.getByRole('group', { name: 'Save word', exact: true });
  await expect(saveWord.getByRole('textbox', { name: 'Word or phrase', exact: true })).toHaveValue('La');
  await saveWord.getByRole('textbox', { name: 'Word or phrase', exact: true }).fill('maison');
  await saveWord.getByRole('textbox', { name: 'Translation', exact: true }).fill('casa');
  await saveWord.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(controls.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect(saveWord).toHaveCount(0);

  await page.getByRole('link', { name: 'Back to documents', exact: true }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Word bank', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Word bank', exact: true })).toBeVisible();

  // The book is French, so its word is filed under French.
  await page.getByRole('radiogroup', { name: 'Source language', exact: true }).getByRole('radio', { name: 'French', exact: true }).click();
  const saved = page.getByRole('region', { name: 'Saved words', exact: true });
  await expect(saved.getByRole('listitem')).toHaveCount(1);
  await expect(saved.getByRole('listitem')).toContainText('maison');
  await expect(saved.getByRole('listitem')).toContainText('casa');
  await expect(saved.getByRole('link', { name: 'Play the sentence for maison', exact: true })).toHaveAttribute('href', /\/html\/[a-f0-9]+\?at=.+&hear=1$/);

  await page.getByRole('textbox', { name: /^Word \(French\)$/ }).fill('clé');
  await page.getByRole('textbox', { name: /^Translation \(/ }).fill('key');
  await page.getByRole('button', { name: 'Save word', exact: true }).click();
  await expect(saved.getByRole('listitem')).toHaveCount(2);

  // Knowledge steps on a click, and the filter and the search follow it.
  await saved.getByRole('button', { name: 'clé: New. Change', exact: true }).click();
  await expect(saved.getByRole('button', { name: 'clé: Learning. Change', exact: true })).toBeVisible();
  await saved.getByRole('radiogroup', { name: 'Filter by knowledge', exact: true }).getByRole('radio', { name: 'Learning', exact: true }).click();
  await expect(saved.getByRole('listitem')).toHaveCount(1);
  await expect(saved.getByRole('listitem')).toContainText('clé');
  await saved.getByRole('radiogroup', { name: 'Filter by knowledge', exact: true }).getByRole('radio', { name: 'All', exact: true }).click();
  await saved.getByRole('searchbox', { name: 'Search saved words', exact: true }).fill('CLE');
  await expect(saved.getByRole('listitem')).toHaveCount(1);
  await saved.getByRole('searchbox', { name: 'Search saved words', exact: true }).fill('');

  const downloadPromise = page.waitForEvent('download');
  await saved.getByRole('button', { name: 'Download saved words', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Anki deck', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('word-bank-anki.txt');

  // The review, the goal and the streak are on the progress page.
  await page.getByRole('link', { name: 'Review', exact: true }).click();
  const review = page.getByRole('region', { name: 'Daily review', exact: true });
  await expect(review.getByText('2 words are due.', { exact: true })).toBeVisible();
  await review.getByRole('radio', { name: 'Cards', exact: true }).click();
  await review.getByRole('button', { name: 'Review', exact: true }).click();
  await review.getByRole('button', { name: 'Show answer', exact: true }).click();
  await review.getByRole('button', { name: 'I knew it', exact: true }).click();
  await review.getByRole('button', { name: 'Show answer', exact: true }).click();
  await review.getByRole('button', { name: 'Not yet', exact: true }).click();
  await expect(review.getByText('Review finished: 1 of 2.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Streak', exact: true }).getByText('Best: 1 day', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Daily listening goal: 15 min', exact: true }).click();
  await page.getByRole('option', { name: '20 min', exact: true }).click();
  await expect(page.getByText('0 of 20 min', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Close progress', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Progress, 0 of 20 min, 1-day streak', exact: true })).toBeVisible();
});
