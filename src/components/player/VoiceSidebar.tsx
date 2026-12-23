'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { normalizeVoiceCustomization } from '@openreader/tts/voice-customization';
import { useConfig } from '@/contexts/ConfigContext';
import { useRuntimeConfig } from '@/contexts/RuntimeConfigContext';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { ReaderSidebarShell } from '@/components/reader/ReaderSidebarShell';
import { BookIcon } from '@/components/icons/Icons';
import { Button, RangeField, Section, Select, SelectOptionDetail } from '@/components/ui';
import { isSameModelChoice, listTtsModelChoices, type TtsModelChoice } from '@/lib/client/settings/tts-settings';
import { SELECTION_PREVIEW_KEY, VoicePicker, VoicePreviewButton, type VoicePickerPreview } from '@/components/player/VoicePicker';
import { useSharedProviders } from '@/hooks/useSharedProviders';
import { useVoicePreview } from '@/hooks/audio/useVoicePreview';
import { getTtsLanguageCompatibilityWarnings, resolveTtsLanguage } from '@openreader/tts/language';
import { resolveTtsProviderModelPolicy } from '@openreader/tts/provider-policy';
import {
  describePendingVoiceChanges,
  displayVoiceName,
  formatModelSpeed,
  pendingVoiceSettings,
  type VoicePickPolicy,
  type VoiceSettingsDraft,
} from '@/lib/client/tts/voice-draft';
import { buildVoicePreviewText } from '@/lib/shared/tts-voice-preview';
import { useVoiceFavorites } from '@/hooks/useVoiceFavorites';
import { useClonedVoiceNames } from '@/hooks/useClonedVoiceNames';
import { BookSkipSettings } from '@/components/settings/BookSkipSettings';
import { CachedVoiceList, cachedVoiceChange } from '@/components/player/CachedVoiceList';
import { useCachedVoices } from '@/hooks/audio/useCachedVoices';
import { useVoiceManagement } from '@/hooks/audio/useVoiceManagement';
import type { CachedVoiceResource } from '@/types/voice-api';

/**
 * The reader's voice panel. Voice and model-speed picks are a draft: they
 * regenerate audio, so nothing changes until Apply commits them in one
 * restart. Closing the panel discards the draft. Previews speak a short
 * sample with the draft settings and never touch the document's audio.
 * What the book skips sits below the voices and applies on its own, after
 * the regenerate confirmation.
 */
export function VoiceSidebar({ isOpen, onClose, pdf = false }: { isOpen: boolean; onClose: () => void; pdf?: boolean }) {
  const { ttsInstructions: globalInstructions, ttsModelOptions: globalModelOptions, voiceCustomization } = useConfig();
  const {
    documentId, providerRef, providerType, ttsModel, bookProviderScoped, playbackPlanPayload,
    voice: appliedVoice,
    voiceSpeed,
    ownVoice,
    ownVoiceSpeed,
    availableVoices,
    documentLanguage,
    detectedDocumentLanguage,
    isPlaying,
    isProcessing,
    pause,
    setBookVoiceAndRestart,
    bookSpeechSettings,
  } = useTTS();
  const ttsInstructions = bookProviderScoped ? playbackPlanPayload?.settings.ttsInstructions : globalInstructions;
  const ttsModelOptions = bookProviderScoped ? playbackPlanPayload?.settings.ttsModelOptions : globalModelOptions;
  const { showAllProviderModels } = useRuntimeConfig();
  const { currentSentence } = useTTSHighlight();
  const { providers } = useSharedProviders();
  const cachedVoices = useCachedVoices(documentId, isOpen);
  // A cached voice on another provider or model is its own pending change:
  // applying it switches the provider for every book.
  const [elsewherePick, setElsewherePick] = useState<CachedVoiceResource | null>(null);
  // Another model picked here is a draft too: its voices replace the list, and
  // Apply switches to it with the chosen voice in one restart.
  const [modelPick, setModelPick] = useState<TtsModelChoice | null>(null);
  const target = modelPick ?? { providerRef, providerType, ttsModel };
  const modelChoices = useMemo(() => listTtsModelChoices({
    sharedProviders: providers,
    showAllProviderModels,
    current: { providerRef, providerType, ttsModel },
  }), [providerRef, providerType, providers, showAllProviderModels, ttsModel]);
  const favorites = useVoiceFavorites(target.providerRef, target.ttsModel);
  const { availableVoices: targetVoices, voicesUnreachable } = useVoiceManagement(target.providerRef, target.providerType, target.ttsModel);
  const voices = modelPick ? targetVoices : availableVoices;
  const policy = useMemo(
    () => resolveTtsProviderModelPolicy({ providerRef, providerType, model: ttsModel }),
    [providerRef, providerType, ttsModel],
  );
  const targetPolicy = useMemo(
    () => resolveTtsProviderModelPolicy({ providerRef: target.providerRef, providerType: target.providerType, model: target.ttsModel }),
    [target.providerRef, target.providerType, target.ttsModel],
  );
  const pickPolicy: VoicePickPolicy = useMemo(() => ({
    multi: targetPolicy.isKokoroModel && targetPolicy.maxVoices > 1,
    maxVoices: targetPolicy.maxVoices,
  }), [targetPolicy.isKokoroModel, targetPolicy.maxVoices]);

  const applied: VoiceSettingsDraft = useMemo(() => ({
    voice: appliedVoice || '',
    nativeSpeed: policy.supportsNativeModelSpeed ? voiceSpeed : 1,
  }), [appliedVoice, policy.supportsNativeModelSpeed, voiceSpeed]);
  // Only explicit picks are stored; an untouched field follows the applied value,
  // or on another model the closest it offers.
  const [edits, setEdits] = useState<Partial<VoiceSettingsDraft>>({});
  const draft: VoiceSettingsDraft = modelPick
    ? {
      voice: edits.voice ?? (voices.includes(applied.voice) ? applied.voice : voices[0] ?? ''),
      nativeSpeed: edits.nativeSpeed ?? (targetPolicy.supportsNativeModelSpeed ? Math.min(voiceSpeed, targetPolicy.maxNativeModelSpeed) : 1),
    }
    : { ...applied, ...edits };
  const pending = elsewherePick || modelPick ? null : pendingVoiceSettings(applied, draft);
  const clonedNames = useClonedVoiceNames(applied.voice, draft.voice);
  const pendingLines = describePendingVoiceChanges(applied, draft, clonedNames);

  const preview = useVoicePreview({ isPlaying, pausePlayback: pause });
  const { stop: stopPreview } = preview;

  const discard = useCallback(() => {
    setEdits({});
    setElsewherePick(null);
    setModelPick(null);
  }, []);
  const pickModel = (choice: TtsModelChoice) => {
    stopPreview();
    setEdits({});
    setElsewherePick(null);
    setModelPick(isSameModelChoice(choice, { providerRef, ttsModel }) ? null : choice);
  };
  const close = useCallback(() => {
    stopPreview();
    discard();
    onClose();
  }, [discard, onClose, stopPreview]);

  // Closing the panel discards the draft and silences any preview.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) discard();
  }
  useEffect(() => {
    if (!isOpen) stopPreview();
  }, [isOpen, stopPreview]);

  const pickCached = (entry: CachedVoiceResource) => {
    setModelPick(null);
    if (entry.provider === providerRef && entry.model === ttsModel) {
      setElsewherePick(null);
      setEdits({ voice: entry.voice, ...(policy.supportsNativeModelSpeed ? { nativeSpeed: entry.modelSpeed } : {}) });
    } else {
      setEdits({});
      setElsewherePick(entry);
    }
  };
  const editDraft = (change: Partial<VoiceSettingsDraft>) => {
    setElsewherePick(null);
    setEdits((current) => ({ ...current, ...change }));
  };

  const languageWarnings = getTtsLanguageCompatibilityWarnings({
    model: target.ttsModel,
    providerType: targetPolicy.providerType,
    voice: draft.voice,
    configuredLanguage: documentLanguage,
    documentLanguage: detectedDocumentLanguage,
  });
  const providerName = providers.find((entry) => entry.slug === providerRef)?.displayName || providerRef;

  const playPreview = (key: string, voice: string) => {
    void preview.play(key, {
      settings: {
        providerRef: target.providerRef,
        providerType: target.providerType,
        ttsModel: target.ttsModel,
        // Switching models clears the instructions and options saved for this one.
        ...(!modelPick && providerType === 'openrouter' && ttsModelOptions ? { ttsModelOptions } : {}),
        voice,
        nativeSpeed: draft.nativeSpeed,
        voiceCustomization: normalizeVoiceCustomization({ ...voiceCustomization, ...bookSpeechSettings.voiceCustomization }),
        ...(!modelPick && policy.supportsInstructions && ttsInstructions ? { ttsInstructions } : {}),
        language: resolveTtsLanguage({ configuredLanguage: documentLanguage, documentLanguage: detectedDocumentLanguage, voice }),
      },
      text: buildVoicePreviewText({ currentSentence, documentLanguage: documentLanguage === 'auto' ? detectedDocumentLanguage : documentLanguage, voice }),
    });
  };

  const pickerPreview: VoicePickerPreview = { state: preview.state, play: playPreview, stop: stopPreview };

  const apply = () => {
    if (!pending && !elsewherePick && !modelPick) return;
    stopPreview();
    setBookVoiceAndRestart(elsewherePick
      ? cachedVoiceChange(elsewherePick, providers)
      : modelPick
        ? {
          voice: draft.voice,
          nativeSpeed: draft.nativeSpeed,
          target: { providerRef: modelPick.providerRef, providerType: modelPick.providerType, ttsModel: modelPick.ttsModel },
        }
        : pending!);
    discard();
  };

  const elsewhereName = elsewherePick
    ? `${providers.find((entry) => entry.slug === elsewherePick.provider)?.displayName || elsewherePick.provider} · ${elsewherePick.model}`
    : '';
  const footer = pending || elsewherePick || modelPick ? (
    <div className="border-t border-line-soft bg-surface-solid px-4 py-3" role="region" aria-label="Pending voice changes">
      <ul className="mb-2.5 space-y-0.5 text-xs text-soft">
        {elsewherePick
          ? <>
            <li>Provider {providerName} · {ttsModel} → {elsewhereName}</li>
            <li>Voice {elsewherePick.name}</li>
          </>
          : modelPick
            ? <>
              <li>Model {providerName} · {ttsModel} → {modelPick.providerName} · {modelPick.modelName}</li>
              <li>Voice {displayVoiceName(draft.voice, clonedNames) || 'none'}</li>
            </>
            : pendingLines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="mb-2.5 text-[11px] text-faint">
        {elsewherePick
          ? bookProviderScoped ? 'Uses cached audio. Only this book changes.' : 'Uses the cached audio. Your provider and model change for all books.'
          : modelPick
            ? bookProviderScoped
              ? 'Only this book changes. Applying regenerates audio from the current position.'
              : 'Your provider and model change for all books. Applying regenerates audio from the current position.'
            : 'Applying regenerates audio from the current position.'}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" size="md" className="flex-1" onClick={discard}>
          Discard
        </Button>
        <Button variant="primary" size="md" className="flex-1" onClick={apply} disabled={isProcessing || (modelPick !== null && !draft.voice)}>
          Apply
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <ReaderSidebarShell
      isOpen={isOpen}
      onClose={close}
      ariaLabel="Voice"
      title="Voice"
      subtitle={`${providerName} · ${ttsModel}`}
      footer={footer}
      bodyClassName="flex-1 overflow-y-auto px-4 py-4 bg-[radial-gradient(circle_at_top_right,color-mix(in_srgb,var(--accent),transparent_92%),transparent_35%)]"
      panelClassName="w-full sm:w-[24rem]"
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl border border-line-soft bg-surface-solid px-3 py-2.5">
          <BookIcon className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <p className="min-w-0 flex-1 text-xs text-soft">
            {bookProviderScoped || ownVoice || ownVoiceSpeed
              ? 'This book has its own voice settings.'
              : 'Changes here apply to this book only.'}
          </p>
          {(bookProviderScoped || ownVoice || ownVoiceSpeed) && (
            <Button
              variant="secondary"
              size="sm"
              disabled={isProcessing}
              onClick={() => {
                stopPreview();
                discard();
                setBookVoiceAndRestart({ voice: null, nativeSpeed: null });
              }}
            >
              Use default
            </Button>
          )}
        </div>
        {modelChoices.length > 1 && (
          <Section title="Model" variant="group">
            <Select
              aria-label="Model"
              value={modelChoices.find((choice) => isSameModelChoice(choice, target))}
              options={modelChoices}
              disabled={isProcessing}
              getOptionKey={(choice) => `${choice.providerRef}\n${choice.ttsModel}`}
              renderValue={(choice) => (
                <span className="block">
                  <span className="block truncate">{choice.modelName}</span>
                  <span className="block truncate text-xs text-soft">{choice.providerName}</span>
                </span>
              )}
              renderOption={(choice, { selected }) => (
                <span className={`block ${selected ? 'font-medium' : 'font-normal'}`}>
                  <span className="block truncate">{choice.modelName}</span>
                  <SelectOptionDetail className="truncate">{choice.providerName}</SelectOptionDetail>
                </span>
              )}
              onChange={pickModel}
            />
          </Section>
        )}
        <CachedVoiceList
          voices={cachedVoices}
          current={{ providerRef: target.providerRef, ttsModel: target.ttsModel, voice: draft.voice, nativeSpeed: draft.nativeSpeed }}
          onPick={pickCached}
          disabled={isProcessing}
        />
        {targetPolicy.supportsNativeModelSpeed && (
          <Section title="Model speed" variant="group">
            <RangeField
              label="Model speed"
              value={draft.nativeSpeed}
              min={0.5}
              max={targetPolicy.maxNativeModelSpeed}
              step={0.1}
              formatter={formatModelSpeed}
              description="Changes how fast the voice speaks and regenerates audio. Playback speed in the player applies instantly."
              onChange={(value) => editDraft({ nativeSpeed: Number(value.toFixed(2)) })}
            />
          </Section>
        )}

        <Section
          title="Voices"
          variant="group"
          subtitle={pickPolicy.multi && Number.isFinite(pickPolicy.maxVoices)
            ? `Select up to ${pickPolicy.maxVoices} voices to blend them.`
            : pickPolicy.multi ? 'Select several voices to blend them.' : undefined}
          action={voices.length > 0 ? (
            <span className="flex items-center gap-1.5">
              <span>Preview selection</span>
              <VoicePreviewButton
                previewKey={SELECTION_PREVIEW_KEY}
                label="selection"
                preview={pickerPreview}
                disabled={!draft.voice}
                voice={draft.voice}
              />
            </span>
          ) : undefined}
        >
          {/* Remounting on open starts each visit with an empty search. */}
          <VoicePicker
            cloning={{ providerRef: target.providerRef, providerType: target.providerType, model: target.ttsModel, beforeCapture: pause }}
            allowCustomVoice={targetPolicy.isResolvedProviderType && targetPolicy.providerType !== 'kokoro-local'}
            favorites={favorites}
            key={`${isOpen ? 'open' : 'closed'}\n${target.providerRef}\n${target.ttsModel}`}
            voices={voices}
            value={draft.voice}
            onChange={(voice) => editDraft({ voice })}
            pickPolicy={pickPolicy}
            groupByLanguage={targetPolicy.isKokoroModel}
            preview={pickerPreview}
            notices={<>
              {voicesUnreachable && (
                <p className="text-xs text-warning">{modelPick?.providerName ?? providerName} did not answer, so these are its standard voices and may not all work.</p>
              )}
              {targetPolicy.providerType === 'fish-audio' && draft.voice === 'default' && (
                <p className="text-xs text-warning">Select a named voice and Apply to keep narration consistent across passages.</p>
              )}
              {languageWarnings.map((warning) => (
                <p key={warning} className="text-xs text-warning">{warning}</p>
              ))}
            </>}
          />
        </Section>

        <BookSkipSettings pdf={pdf} />
      </div>
    </ReaderSidebarShell>
  );
}
