import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { enterAnonymousLibrary } from './support/onboarding';
import { selectPassage } from './support/selection';
import { uploadLibraryFiles } from './support/upload';

const cases = [
  { file: 'highlight-source.txt', title: 'highlight-source.txt', surface: 'html', passage: 'https://example.org/path', cut: 'example', left: 'https://', right: '.org/path' },
  { file: 'sample.md', title: 'sample.md', surface: 'html', passage: 'test document with basic', cut: 'document', left: 'test', right: 'with basic' },
  { file: 'french-sample.txt', title: 'french-sample.txt', surface: 'html', passage: 'fenêtres tombait sur le jardin.', cut: 'tombait', left: 'fenêtres', right: 'sur le jardin.' },
  { file: 'sample.pdf', title: 'sample.pdf', surface: 'pdf', passage: 'chapter one text used', cut: 'one text', left: 'chapter', right: 'used' },
  { file: 'sample.docx', title: 'sample.pdf', surface: 'pdf', passage: 'This document demonstrates the ability', cut: 'demonstrates', left: 'This document', right: 'the ability' },
  { file: 'sample.epub', title: 'sample.epub', surface: 'epub', passage: 'anyone anywhere in the United States', cut: 'anywhere', left: 'anyone', right: 'in the United States' },
] as const;

for (const fixture of cases) {
  test(`${fixture.file}: save selected text and remove only the middle of a highlight`, async ({ page }) => {
    test.setTimeout(90_000);
    await enterAnonymousLibrary(page);
    await uploadLibraryFiles(page, resolve('tests/files', fixture.file), { waitForLibraryEntries: fixture.file !== 'sample.docx' });
    await expect(page.getByRole('link', { name: fixture.title, exact: true })).toBeVisible({ timeout: 60_000 });
    await page.getByRole('link', { name: fixture.title, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 60_000 });
    const more = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(more).toBeEnabled({ timeout: 60_000 });
    const surface = fixture.surface === 'epub' ? page.frameLocator('iframe').locator('body')
      : fixture.surface === 'pdf' ? page.locator('.react-pdf__Page__textContent').first() : page.getByTestId('text-reader');
    await selectPassage(page, surface, fixture.passage);
    await page.getByRole('button', { name: 'Highlight', exact: true }).click();
    await more.click();
    await page.getByRole('button', { name: 'View highlights', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Highlights', exact: true });
    const list = panel.getByRole('list', { name: 'Highlights', exact: true });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list.getByRole('button', { name: fixture.passage, exact: true })).toBeVisible();
    await panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(panel).toBeHidden();
    await selectPassage(page, surface, fixture.cut);
    await page.getByRole('button', { name: 'Remove highlighting', exact: true }).click();
    await more.click();
    await page.getByRole('button', { name: 'Save bookmark', exact: true }).click();
    await more.click();
    await expect(page.getByRole('button', { name: 'Remove bookmark', exact: true })).toBeEnabled();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 60_000 });
    await more.click();
    await expect(page.getByRole('button', { name: 'Remove bookmark', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'View highlights', exact: true }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list.getByRole('button', { name: fixture.left, exact: true })).toBeVisible();
    await expect(list.getByRole('button', { name: fixture.right, exact: true })).toBeVisible();
    await expect.poll(() => surface.evaluate((element) => {
      const view = element.ownerDocument.defaultView as Window & { CSS: typeof CSS & { highlights?: HighlightRegistry } };
      return Array.from(view.CSS.highlights?.get('openreader-saved-highlight') ?? [])
        .map((range) => (range as Range).toString().trim()).filter(Boolean).sort();
    })).toEqual([fixture.left, fixture.right].sort());
  });
}
