'use client';

import { useEffect, useMemo, useState } from 'react';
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
import { supertonicSpeaker } from '@openreader/tts/provider-catalog';
import { resolveTtsProviderModelPolicy } from '@openreader/tts/provider-policy';
import {
  formatModelSpeed,
  heardVoice,
  voicesForBook,
  type VoicePickPolicy,
  type VoiceSettings,
} from '@/lib/client/tts/voice-draft';
import { buildVoicePreviewText } from '@/lib/shared/tts-voice-preview';
import { useVoiceFavorites } from '@/hooks/useVoiceFavorites';
import { BookSkipSettings } from '@/components/settings/BookSkipSettings';
import { CachedVoiceList, cachedVoiceChange } from '@/components/player/CachedVoiceList';
import { useCachedVoices } from '@/hooks/audio/useCachedVoices';
import { useModelVoices, useVoiceManagement } from '@/hooks/audio/useVoiceManagement';
import type { BookVoiceChange } from '@/hooks/audio/useTtsPlaybackSettings';
import { BookLanguagePicker } from '@/components/player/BookLanguagePicker';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

/** Long enough to gather the steps of a slider, or the voices of a blend, into one restart. */
const APPLY_DELAY_MS = 350;

/**
 * The reader's voice panel. Every pick applies on its own: the language, the
 * model, a voice or its speed. A change restarts the plan once, a moment after
 * the last pick, and a book that was playing goes on from the same sentence.
 * Previews speak a short sample and never touch the document's audio.
 * What the book skips sits below the voices, after its regenerate confirmation.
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
    resolvedLanguage,
    isPlaying,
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
  const { text } = useInterfaceLanguage();
  // What was picked and not yet handed over, shown as if it were applied.
  const [picked, setPicked] = useState<BookVoiceChange | null>(null);
  // Another model needs one of its own voices, so its list is read first.
  const [openingModel, setOpeningModel] = useState<TtsModelChoice | null>(null);
  const modelVoices = useModelVoices();
  const modelChoices = useMemo(() => listTtsModelChoices({
    sharedProviders: providers,
    showAllProviderModels,
    current: { providerRef, providerType, ttsModel },
  }), [providerRef, providerType, providers, showAllProviderModels, ttsModel]);
  const favorites = useVoiceFavorites(providerRef, ttsModel);
  const { voicesUnreachable } = useVoiceManagement(providerRef, providerType, ttsModel);
  const policy = useMemo(
    () => resolveTtsProviderModelPolicy({ providerRef, providerType, model: ttsModel }),
    [providerRef, providerType, ttsModel],
  );
  const speech = { model: ttsModel, providerType: policy.providerType, language: resolvedLanguage };
  const voices = voicesForBook(availableVoices, speech);
  // Supertonic's speakers run in this install, whether or not the provider answers.
  const listsProviderVoices = voices.some((voice) => !supertonicSpeaker(voice));
  const pickPolicy: VoicePickPolicy = useMemo(() => ({
    multi: policy.isKokoroModel && policy.maxVoices > 1,
    maxVoices: policy.maxVoices,
  }), [policy.isKokoroModel, policy.maxVoices]);

  const shown: VoiceSettings = {
    voice: heardVoice(picked?.voice ?? appliedVoice ?? '', speech),
    nativeSpeed: policy.supportsNativeModelSpeed ? picked?.nativeSpeed ?? voiceSpeed : 1,
  };

  const preview = useVoicePreview({ isPlaying, pausePlayback: pause });
  const { stop: stopPreview } = preview;

  // One change is saved at a time, so a pick made during a save waits its turn.
  useEffect(() => {
    if (!picked) return;
    const timer = setInterval(() => {
      if (setBookVoiceAndRestart(picked)) setPicked(null);
    }, APPLY_DELAY_MS);
    return () => clearInterval(timer);
  }, [picked, setBookVoiceAndRestart]);
  const pick = (change: BookVoiceChange) => {
    stopPreview();
    setPicked((current) => ({ ...current, ...change }));
  };
  const pickModel = (choice: TtsModelChoice) => {
    if (isSameModelChoice(choice, { providerRef, ttsModel })) return;
    stopPreview();
    setOpeningModel(choice);
    void modelVoices(choice).then((offered) => {
      const next = resolveTtsProviderModelPolicy({ providerRef: choice.providerRef, providerType: choice.providerType, model: choice.ttsModel });
      setPicked({
        voice: offered.includes(appliedVoice) ? appliedVoice : offered[0] ?? '',
        nativeSpeed: next.supportsNativeModelSpeed ? Math.min(voiceSpeed, next.maxNativeModelSpeed) : 1,
        target: { providerRef: choice.providerRef, providerType: choice.providerType, ttsModel: choice.ttsModel },
      });
    }).finally(() => setOpeningModel(null));
  };
  useEffect(() => {
    if (!isOpen) stopPreview();
  }, [isOpen, stopPreview]);

  const languageWarnings = getTtsLanguageCompatibilityWarnings({
    model: ttsModel,
    providerType: policy.providerType,
    voice: shown.voice,
    configuredLanguage: documentLanguage,
    documentLanguage: detectedDocumentLanguage,
  });
  const providerName = providers.find((entry) => entry.slug === providerRef)?.displayName || providerRef;

  const playPreview = (key: string, voice: string) => {
    void preview.play(key, {
      settings: {
        providerRef,
        providerType,
        ttsModel,
        ...(providerType === 'openrouter' && ttsModelOptions ? { ttsModelOptions } : {}),
        voice,
        nativeSpeed: shown.nativeSpeed,
        voiceCustomization: normalizeVoiceCustomization({ ...voiceCustomization, ...bookSpeechSettings.voiceCustomization }),
        ...(policy.supportsInstructions && ttsInstructions ? { ttsInstructions } : {}),
        language: resolveTtsLanguage({ configuredLanguage: documentLanguage, documentLanguage: detectedDocumentLanguage, voice }),
      },
      text: buildVoicePreviewText({ currentSentence, documentLanguage: documentLanguage === 'auto' ? detectedDocumentLanguage : documentLanguage, voice }),
    });
  };

  const pickerPreview: VoicePickerPreview = { state: preview.state, play: playPreview, stop: stopPreview };

  const target = picked?.target ?? openingModel ?? { providerRef, ttsModel };

  return (
    <ReaderSidebarShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Voice"
      title="Voice"
      subtitle={`${providerName} · ${ttsModel}`}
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
              onClick={() => {
                stopPreview();
                setPicked({ voice: null, nativeSpeed: null });
              }}
            >
              Use default
            </Button>
          )}
        </div>
        <Section title={text('language')} variant="group">
          <BookLanguagePicker />
        </Section>
        {modelChoices.length > 1 && (
          <Section title="Model" variant="group">
            <Select
              aria-label="Model"
              value={modelChoices.find((choice) => isSameModelChoice(choice, target))}
              options={modelChoices}
              disabled={openingModel !== null}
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
            {!bookProviderScoped ? <p className="mt-1.5 text-xs text-soft">The model changes for all books.</p> : null}
          </Section>
        )}
        <Section
          title="Voices"
          variant="group"
          action={voices.length > 0 ? (
            <span className="flex items-center gap-1.5">
              <span>Preview selection</span>
              <VoicePreviewButton
                previewKey={SELECTION_PREVIEW_KEY}
                label="selection"
                preview={pickerPreview}
                disabled={!shown.voice}
                voice={shown.voice}
              />
            </span>
          ) : undefined}
        >
          {/* Remounting on open starts each visit with an empty search. */}
          <VoicePicker
            cloning={{ providerRef, providerType, model: ttsModel, beforeCapture: pause }}
            allowCustomVoice={policy.isResolvedProviderType && policy.providerType !== 'kokoro-local'}
            favorites={favorites}
            key={`${isOpen ? 'open' : 'closed'}\n${providerRef}\n${ttsModel}`}
            voices={voices}
            value={shown.voice}
            onChange={(voice) => pick({ voice })}
            pickPolicy={pickPolicy}
            groupByLanguage={policy.isKokoroModel}
            preview={pickerPreview}
            notices={<>
              {voicesUnreachable && listsProviderVoices && (
                <p className="text-xs text-warning">{providerName} did not answer, so these are its standard voices and may not all work.</p>
              )}
              {policy.providerType === 'fish-audio' && shown.voice === 'default' && (
                <p className="text-xs text-warning">Select a named voice to keep narration consistent across passages.</p>
              )}
              {languageWarnings.map((warning) => (
                <p key={warning} className="text-xs text-warning">{warning}</p>
              ))}
            </>}
          />
        </Section>

        <CachedVoiceList
          voices={cachedVoices}
          current={{ providerRef, ttsModel, voice: picked?.voice ?? appliedVoice, nativeSpeed: shown.nativeSpeed }}
          onPick={(entry) => {
            stopPreview();
            setPicked(cachedVoiceChange(entry, providers));
          }}
        />
        {policy.supportsNativeModelSpeed && (
          <Section title="Model speed" variant="group">
            <RangeField
              label="Model speed"
              value={shown.nativeSpeed}
              min={0.5}
              max={policy.maxNativeModelSpeed}
              step={0.1}
              formatter={formatModelSpeed}
              description="Changes how fast the voice speaks and regenerates audio. Playback speed in the player applies instantly."
              onChange={(value) => pick({ nativeSpeed: Number(value.toFixed(2)) })}
            />
          </Section>
        )}

        <BookSkipSettings pdf={pdf} />
      </div>
    </ReaderSidebarShell>
  );
}
