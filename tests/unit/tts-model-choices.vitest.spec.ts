import { describe, expect, test } from 'vitest';

import { listTtsModelChoices, ttsModelDisplayName } from '../../src/lib/client/settings/tts-settings';
import type { SharedProviderEntry } from '../../src/hooks/useSharedProviders';

const SHARED: SharedProviderEntry[] = [
  {
    slug: 'shared-openai',
    displayName: 'OpenAI Shared',
    providerType: 'openai',
    defaultModel: 'gpt-4o-mini-tts',
    defaultInstructions: null,
    defaultModelOptions: null,
  },
  {
    slug: 'shared-kokoro',
    displayName: 'Kokoro Shared',
    providerType: 'custom-openai',
    defaultModel: 'kokoro',
    defaultInstructions: null,
    defaultModelOptions: null,
  },
];

const current = { providerRef: 'shared-openai', providerType: 'openai' as const, ttsModel: 'gpt-4o-mini-tts' };

describe('listTtsModelChoices', () => {
  test('offers only each provider default model when the admin fixes models', () => {
    const choices = listTtsModelChoices({ sharedProviders: SHARED, showAllProviderModels: false, current });
    expect(choices.map((choice) => [choice.providerRef, choice.ttsModel])).toEqual([
      ['shared-openai', 'gpt-4o-mini-tts'],
      ['shared-kokoro', 'kokoro'],
    ]);
    expect(choices[1]).toMatchObject({ providerName: 'Kokoro Shared', providerType: 'custom-openai' });
  });

  test('offers every catalog model of each provider when models are open', () => {
    const choices = listTtsModelChoices({ sharedProviders: SHARED, showAllProviderModels: true, current });
    const openai = choices.filter((choice) => choice.providerRef === 'shared-openai').map((choice) => choice.ttsModel);
    expect(openai).toContain('gpt-4o-mini-tts');
    expect(openai.length).toBeGreaterThan(1);
  });

  test('keeps an applied model the catalog does not list', () => {
    const choices = listTtsModelChoices({
      sharedProviders: SHARED,
      showAllProviderModels: true,
      current: { providerRef: 'shared-openai', providerType: 'openai', ttsModel: 'my-custom-tts' },
    });
    expect(choices[0]).toEqual({
      providerRef: 'shared-openai',
      providerType: 'openai',
      ttsModel: 'my-custom-tts',
      providerName: 'OpenAI Shared',
      modelName: 'my-custom-tts',
    });
  });
});

describe('ttsModelDisplayName', () => {
  test('uses the catalog name and falls back to the id', () => {
    expect(ttsModelDisplayName('openai', 'not-a-catalog-model')).toBe('not-a-catalog-model');
    expect(ttsModelDisplayName('unknown', 'kokoro')).toBe('kokoro');
  });
});

test('leaves out the free-text custom model entry', () => {
  const choices = listTtsModelChoices({ sharedProviders: SHARED, showAllProviderModels: true, current });
  expect(choices.some((choice) => choice.ttsModel === 'custom')).toBe(false);
});
