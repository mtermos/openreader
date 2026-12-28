import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { translatorModelFiles } from '../../src/inference/translation/model-files';
import { releaseTranslationModels, translatePiece } from '../../src/inference/translation/seq2seq';

// The real English to French model, only when a developer already downloaded
// it into the checkout's docstore; nothing is downloaded here.
const modelDir = path.resolve(process.cwd(), 'docstore', 'model', 'opus-mt-en-fr');
const cached = translatorModelFiles('en-fr').every((file) => existsSync(path.join(modelDir, file.path)));

describe.skipIf(!cached)('Opus-MT with a downloaded model', () => {
  afterAll(() => releaseTranslationModels());

  test('translates an English sentence into French', async () => {
    const french = await translatePiece({ model: 'en-fr', source: 'en', target: 'fr', modelDir, text: 'The weather is nice today.' });
    expect(french).toMatch(/aujourd.hui/u);
    expect(french).not.toMatch(/▁|<\/?s>|<unk>|<pad>/u);
  }, 60_000);

  test('reads a typographic apostrophe like a plain one', async () => {
    const translate = (text: string) => translatePiece({ model: 'en-fr', source: 'en', target: 'fr', modelDir, text });
    expect(await translate('Don’t go, it’s too late.')).toBe(await translate("Don't go, it's too late."));
  }, 60_000);
});
