import { describe, expect, test } from 'vitest';
import {
  apiTranslationUrl,
  localTranslationUrl,
  normalizeTranslationModel,
  translationFromProvider,
  translationRequestBody,
} from '@/lib/shared/translation-model';
import { voiceModelPlacement } from '@/lib/shared/voice-model-placement';

const providers = [
  { slug: 'local-kokoro', providerType: 'kokoro-local' as const, defaultModel: 'kokoro-82m' },
  { slug: 'home-server', providerType: 'custom-openai' as const, defaultModel: 'kokoro' },
  { slug: 'openai-main', providerType: 'openai' as const, defaultModel: 'tts-1' },
];

describe('a model on this machine or with an API key', () => {
  test('keeps one translation model id and refuses a public local address', () => {
    const api = normalizeTranslationModel({
      placement: 'api',
      model: 'gpt-4o-mini',
      providerRef: 'openai-main',
      baseUrl: 'http://169.254.169.254/latest',
    });
    const local = normalizeTranslationModel({ ...api, placement: 'local', baseUrl: 'http://127.0.0.1:11434/v1' });
    expect(api.model).toBe(local.model);
    expect(api.baseUrl).toBe('');
    expect(localTranslationUrl(local.baseUrl)).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(localTranslationUrl('http://example.com/v1')).toBeNull();
    expect(apiTranslationUrl('openai', api.model, null)).toBe('https://api.openai.com/v1/chat/completions');
    expect(apiTranslationUrl('fish-audio', api.model, null)).toBeNull();
    expect(JSON.stringify(translationRequestBody('openai', api.model, 'Bonjour', 'fr', 'en'))).not.toContain('sk-');
    expect(translationFromProvider('openai', { choices: [{ message: { content: ' Hello ' } }] })).toBe('Hello');
  });

  test('runs the same voice model locally or through the provider that has a key', () => {
    expect(voiceModelPlacement({
      placement: 'local', providerType: 'custom-openai', model: 'kokoro', providers, allowAnyModel: true,
    })).toEqual({ slug: 'local-kokoro', providerType: 'kokoro-local', model: 'kokoro-82m' });
    expect(voiceModelPlacement({
      placement: 'api', providerType: 'kokoro-local', model: 'kokoro-82m', providers, allowAnyModel: true,
    })).toEqual({ slug: 'home-server', providerType: 'custom-openai', model: 'kokoro' });
    expect(voiceModelPlacement({
      placement: 'local', providerType: 'openai', model: 'tts-1', providers, allowAnyModel: true,
    })).toEqual({ slug: 'home-server', providerType: 'custom-openai', model: 'tts-1' });
    expect(voiceModelPlacement({
      placement: 'api', providerType: 'custom-openai', model: 'tts-1', providers, allowAnyModel: true,
    })).toEqual({ slug: 'openai-main', providerType: 'openai', model: 'tts-1' });
    expect(voiceModelPlacement({
      placement: 'local', providerType: 'openai', model: 'tts-1', providers: providers.slice(0, 1), allowAnyModel: true,
    })).toBeNull();
  });
});
