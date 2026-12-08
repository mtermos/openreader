'use client';

import type { TtsProviderId } from '@openreader/tts/provider-catalog';
import { voiceModelPlacement, type VoiceProviderChoice } from '@/lib/shared/voice-model-placement';
import { cn } from '@/components/ui';

/**
 * Runs the current voice model on this machine or through an API key.
 * The choice only exists when that provider is already configured.
 */
export function ModelPlacementButtons({
  allowAnyModel,
  model,
  providerRef,
  providerType,
  providers,
  onChoose,
}: {
  allowAnyModel: boolean;
  model: string;
  providerRef: string;
  providerType: string;
  providers: readonly { slug: string; providerType: TtsProviderId; defaultModel?: string | null }[];
  onChoose: (choice: VoiceProviderChoice) => void;
}) {
  const local = voiceModelPlacement({ placement: 'local', providerType, model, providers, allowAnyModel });
  const api = voiceModelPlacement({ placement: 'api', providerType, model, providers, allowAnyModel });
  const onLocal = providerType === 'kokoro-local' || (providerType === 'custom-openai' && local?.slug === providerRef);
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Where this model runs">
      <PlacementButton pressed={onLocal} choice={local} label="This machine" onChoose={onChoose} />
      <PlacementButton pressed={!onLocal && api?.slug === providerRef} choice={api} label="API key" onChoose={onChoose} />
    </div>
  );
}

function PlacementButton({
  pressed,
  choice,
  label,
  onChoose,
}: {
  pressed: boolean;
  choice: VoiceProviderChoice | null;
  label: string;
  onChoose: (choice: VoiceProviderChoice) => void;
}) {
  return (
    <button
      type="button"
      disabled={!choice}
      aria-pressed={pressed}
      title={choice ? undefined : 'Add that provider first'}
      className={cn(
        'rounded-md border px-2 py-1 text-xs disabled:opacity-40',
        pressed ? 'border-accent text-accent' : 'border-line text-soft',
      )}
      onClick={() => choice && onChoose(choice)}
    >
      {label}
    </button>
  );
}
