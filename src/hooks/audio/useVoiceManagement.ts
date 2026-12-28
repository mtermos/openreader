'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { getVoices } from '@/lib/client/api/tts';
import { queryKeys } from '@/lib/client/query-keys';
import { useAuthSession } from '@/hooks/useAuthSession';
import { type TtsProviderType } from '@openreader/tts/provider-catalog';
import { resolveTtsProviderModelPolicy } from '@openreader/tts/provider-policy';
import { keepReaderKokoroVoices } from '@/lib/shared/reader-languages';

function voicesQuery(userId: string | undefined, provider: string, model: string) {
  return queryOptions({
    queryKey: queryKeys.ttsVoices(userId ?? 'no-session', provider, model),
    queryFn: ({ signal }) => getVoices({ provider, model }, signal),
  });
}

/** The voices to offer: the ones the provider listed, or the model's own. */
function offeredVoices(listed: string[] | undefined, policy: ReturnType<typeof resolveTtsProviderModelPolicy>): string[] {
  const voices = listed?.length ? listed : policy.defaultVoices;
  return policy.isKokoroModel ? keepReaderKokoroVoices(voices) : voices;
}

/** Looks up the voices of a model that is not the current one, before switching to it. */
export function useModelVoices() {
  const { data: session } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = session?.user?.id;
  return useCallback(async (choice: { providerRef: string; providerType: TtsProviderType; ttsModel: string }) => {
    const policy = resolveTtsProviderModelPolicy({ providerRef: choice.providerRef, providerType: choice.providerType, model: choice.ttsModel });
    const answer = await queryClient.fetchQuery(voicesQuery(userId, choice.providerRef, choice.ttsModel)).catch(() => null);
    return offeredVoices(answer?.voices, policy);
  }, [queryClient, userId]);
}

/**
 * Custom hook for managing TTS voices
 * @param providerRef TTS provider routing reference (built-in id or shared slug)
 * @param providerType Resolved provider type for capability/default logic
 * @param ttsModel TTS model name
 * @returns Object containing available voices and fetch function
 */
export function useVoiceManagement(
  providerRef: string | undefined,
  providerType: TtsProviderType | undefined,
  ttsModel: string | undefined,
) {
  const { data: session, isPending: isSessionPending } = useAuthSession();
  const effectiveProviderRef = providerRef || 'openai';
  const effectiveModel = ttsModel || 'tts-1';
  const policy = useMemo(() => resolveTtsProviderModelPolicy({
    providerRef: providerRef || '',
    providerType,
    model: effectiveModel,
  }), [effectiveModel, providerRef, providerType]);
  const query = useQuery({
    ...voicesQuery(session?.user?.id, effectiveProviderRef, effectiveModel),
    enabled: !isSessionPending,
  });
  const availableVoices = query.isPending ? [] : offeredVoices(query.data?.voices, policy);
  useEffect(() => {
    if (query.error) console.error('Error fetching voices:', query.error);
  }, [query.error]);

  /** The provider did not answer, so the voices shown are its defaults, unconfirmed. */
  const voicesUnreachable = query.data?.status === 'unreachable';
  return { availableVoices, voicesPending: query.isPending, voicesUnreachable, query };
}
