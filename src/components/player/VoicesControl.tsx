'use client';

import { useId } from 'react';
import { useTTS } from '@/contexts/TTSContext';
import { AudioWaveIcon, ChevronUpDownIcon, InfoIcon } from '@/components/icons/Icons';
import { ttsModelDisplayName } from '@/lib/client/settings/tts-settings';
import { getTtsLanguageCompatibilityWarnings } from '@openreader/tts/language';
import { resolveTtsProviderModelPolicy } from '@openreader/tts/provider-policy';
import { formatVoiceDockLabel, heardVoice } from '@/lib/client/tts/voice-draft';
import { useClonedVoiceNames } from '@/hooks/useClonedVoiceNames';
import { Tooltip, cn, focusRing } from '@/components/ui';

/** The dock's voice button: shows the applied voice and model, and opens the voice panel to change either. */
export const VoicesControl = ({ disabled = false, onOpen }: {
  disabled?: boolean;
  onOpen: () => void;
}) => {
  const { ttsModel, providerRef, providerType, voice, voiceSpeed, documentLanguage, detectedDocumentLanguage, resolvedLanguage } = useTTS();
  const policy = resolveTtsProviderModelPolicy({ providerRef, providerType, model: ttsModel });
  const clonedNames = useClonedVoiceNames(voice || '');
  const label = formatVoiceDockLabel({
    voice: heardVoice(voice || '', { model: ttsModel, providerType: policy.providerType, language: resolvedLanguage }),
    clonedNames,
    nativeSpeed: voiceSpeed,
    supportsNativeModelSpeed: policy.supportsNativeModelSpeed,
  });
  const modelName = ttsModel ? ttsModelDisplayName(policy.providerType, ttsModel) : '';
  const modelId = useId();
  const languageWarnings = getTtsLanguageCompatibilityWarnings({
    model: ttsModel,
    providerType: policy.providerType,
    voice,
    configuredLanguage: documentLanguage,
    documentLanguage: detectedDocumentLanguage,
  });

  return (
    <div className="flex items-center gap-1">
      <Tooltip label="Change voice or model" side="top">
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        aria-label={`Voice: ${label}`}
        aria-describedby={modelName ? modelId : undefined}
        aria-haspopup="dialog"
        className="group inline-flex max-w-44 items-center gap-1.5 rounded-md border border-line-soft px-1.5 py-0.5 text-left text-xs text-foreground transition-colors duration-fast hover:border-accent-line hover:bg-accent-wash hover:text-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60 sm:max-w-[16rem] sm:px-2 sm:py-1 sm:text-sm"
      >
        <AudioWaveIcon className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate">{label}</span>
          {modelName ? (
            <span id={modelId} className="hidden truncate text-[10px] text-soft group-hover:text-accent sm:block">{`Model: ${modelName}`}</span>
          ) : null}
        </span>
        <ChevronUpDownIcon aria-hidden width="1em" height="1em" className="h-3.5 w-3.5 shrink-0 text-soft group-hover:text-accent" />
      </button>
      </Tooltip>
      {languageWarnings.length > 0 ? (
        <Tooltip label={languageWarnings.join(' ')} side="top">
          {/* Focusable so keyboard users can open the same explanation. */}
          <span
            role="img"
            tabIndex={0}
            aria-label={`Voice language warning: ${languageWarnings.join(' ')}`}
            className={cn('rounded-sm text-warning', focusRing)}
          >
            <InfoIcon aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
};
