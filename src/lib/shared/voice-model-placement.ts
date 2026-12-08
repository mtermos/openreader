import type { TtsProviderId } from '@openreader/tts/provider-catalog';

export type VoiceProviderChoice = {
  slug: string;
  providerType: TtsProviderId;
  model: string;
};

type ProviderRow = {
  slug: string;
  providerType: TtsProviderId;
  defaultModel?: string | null;
};

function kokoro(model: string): boolean {
  return model === 'kokoro' || model === 'kokoro-82m';
}

function sameModel(current: string, next: string): boolean {
  return current === next || (kokoro(current) && kokoro(next));
}

/**
 * The same voice model on this machine or through an API key.
 * Kokoro on this machine is the local engine. Any other model on this machine
 * is the OpenAI-compatible server. The API choice keeps the provider that
 * already has a key. Null when that provider is not configured.
 */
export function voiceModelPlacement(input: {
  placement: 'local' | 'api';
  providerType: string;
  model: string;
  providers: readonly ProviderRow[];
  allowAnyModel: boolean;
}): VoiceProviderChoice | null {
  const model = input.model.trim();
  if (!model) return null;
  const localKokoro = input.providerType === 'kokoro-local' || kokoro(model);
  if (input.placement === 'local') {
    if (localKokoro) return chosen(input.providers, 'kokoro-local', 'kokoro-82m', model, input.allowAnyModel);
    return chosen(input.providers, 'custom-openai', model, model, input.allowAnyModel);
  }
  if (localKokoro) return chosen(input.providers, 'custom-openai', 'kokoro', model, input.allowAnyModel);
  if (input.providerType !== 'custom-openai') {
    return chosen(input.providers, input.providerType as TtsProviderId, model, model, input.allowAnyModel);
  }
  const remote = input.providers.find((entry) => entry.providerType !== 'kokoro-local'
    && entry.providerType !== 'custom-openai'
    && entry.defaultModel?.trim() === model);
  return remote ? { slug: remote.slug, providerType: remote.providerType, model } : null;
}

function chosen(
  providers: readonly ProviderRow[],
  providerType: TtsProviderId,
  model: string,
  current: string,
  allowAnyModel: boolean,
): VoiceProviderChoice | null {
  const provider = providers.find((entry) => entry.providerType === providerType);
  if (!provider) return null;
  const next = allowAnyModel ? model : (provider.defaultModel?.trim() || model);
  if (!allowAnyModel && !sameModel(current, next)) return null;
  return { slug: provider.slug, providerType, model: next };
}
