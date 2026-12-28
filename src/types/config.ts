import type { DocumentListState } from '@/types/documents';
import { DEFAULT_PDF_SKIP_BLOCK_KINDS } from '@/types/document-settings';
import type { ParsedPdfBlockKind } from '@/types/parsed-pdf';
import { AUTOMATIC_VOICE_CUSTOMIZATION, type VoiceCustomization } from '@openreader/tts/voice-customization';
import { DEFAULT_SPEECH_TEXT, type SpeechTextOptions } from '@openreader/tts/speech-text';
import type { TtsProviderType } from '@openreader/tts/provider-catalog';
import type { FavoriteVoice } from '@/lib/shared/voice-favorites';
import type { ReaderSharingDefault } from '@/lib/shared/reader-sharing';
import { DEFAULT_TYPOGRAPHY, DEFAULT_HIGHLIGHT_APPEARANCE, type ReaderTypography, type HighlightAppearance } from '@/lib/shared/reader-appearance';
import type { LanguagePlaybackSpeeds } from '@/lib/shared/language-playback-speed';
import type { WordBankEntry } from '@/lib/shared/word-bank';
import type { LanguageEditionGroup } from '@/lib/shared/language-editions';
import type { StudyLanguages } from '@/lib/shared/study-languages';
import type { SentenceTranslation } from '@/lib/shared/sentence-translation';
import type { TranslationModel } from '@/lib/shared/translation-model';
import type { InterfaceLanguage } from '@/lib/shared/interface-language';
import { DEFAULT_LISTENING_GOAL_MINUTES } from '@/lib/shared/study-progress';

export type ViewType = 'single' | 'dual' | 'scroll';

export type SavedVoices = Record<string, string>;

// The splitter's own floor (packages/tts nlp.ts). At this length a segment is
// about one sentence: a longer sentence is finished rather than cut.
export const TTS_SEGMENT_MAX_BLOCK_LENGTH_MIN = 50;
export const TTS_SEGMENT_MAX_BLOCK_LENGTH_MAX = 1200;
export const TTS_SEGMENT_MAX_BLOCK_LENGTH_STEP = 25;

export function clampTtsSegmentMaxBlockLength(value: number | undefined | null): number {
  const candidate = Math.floor(Number(value) || TTS_SEGMENT_MAX_BLOCK_LENGTH_MIN);
  return Math.max(TTS_SEGMENT_MAX_BLOCK_LENGTH_MIN, Math.min(TTS_SEGMENT_MAX_BLOCK_LENGTH_MAX, candidate));
}

export interface AppConfigValues {
  viewType: ViewType;
  voiceSpeed: number;
  audioPlayerSpeed: number;
  /** Playback rate for English, French, and Arabic. An unset language uses audioPlayerSpeed. */
  languagePlaybackSpeeds: LanguagePlaybackSpeeds;
  /** Saved words, scores, and review dates for this account. */
  wordBank: WordBankEntry[];
  /** One book in up to three languages: translated copies and editions paired by hand. */
  languageEditions: LanguageEditionGroup[];
  /** The language being read and the languages its words are learned in. */
  studyLanguages: StudyLanguages;
  /** A selected sentence and the translation saved with it. */
  sentenceTranslations: SentenceTranslation[];
  /** One translation model, running on this machine or with a provider API key. */
  translationModel: TranslationModel;
  /** Menus, buttons, settings, and the library. A book's language is separate. */
  interfaceLanguage: InterfaceLanguage;
  /** Minutes to listen each day. Zero is no goal. What was heard is study progress, not a preference. */
  listeningGoalMinutes: number;
  voice: string;
  epubTheme: boolean;
  /** Space, arrow and speed keys control playback in readers. */
  playbackShortcuts: boolean;
  /** Markdown shows images hosted online, which tells their host it was opened. */
  loadRemoteImages: boolean;
  /** Whether connected apps see books the user has not set one by one. */
  readerSharing: ReaderSharingDefault;
  /** PDF/EPUB show their laid-out pages; off reads the plan as flowing text. */
  pdfShowsLayout: boolean;
  epubShowsLayout: boolean;
  pdfSkipBlockKinds: ParsedPdfBlockKind[];
  headerMargin: number;
  footerMargin: number;
  leftMargin: number;
  rightMargin: number;
  providerRef: string;
  providerType: TtsProviderType;
  ttsModel: string;
  ttsInstructions: string;
  ttsModelOptions: string;
  savedVoices: SavedVoices;
  favoriteVoices: FavoriteVoice[];
  readerTypography: ReaderTypography;
  highlightAppearance: HighlightAppearance;
  speechText: SpeechTextOptions;
  voiceCustomization: VoiceCustomization;
  ttsSegmentMaxBlockLength: number;
  pdfHighlightEnabled: boolean;
  pdfWordHighlightEnabled: boolean;
  epubHighlightEnabled: boolean;
  epubWordHighlightEnabled: boolean;
  htmlHighlightEnabled: boolean;
  htmlWordHighlightEnabled: boolean;
  documentListState: DocumentListState;
}

/**
 * Build the static app-config defaults. These no longer read any SSR/admin
 * runtime config: the user's TTS provider defaults to empty ("inherit the
 * admin default"), which is resolved to a concrete provider where it is used
 * (ConfigContext on the client, credential resolution on the server).
 */
export function getAppConfigDefaults(): AppConfigValues {
  // The user's TTS provider is intentionally left empty by default. An empty
  // providerRef means "inherit the instance/admin default" and is resolved to a
  // concrete provider at read time (see ConfigContext) and at generation time
  // (server-side credential resolution). We no longer bake a placeholder
  // provider id (the old 'custom-openai') into every user's config, since that
  // value isn't actually selectable in shared-provider mode.
  return {
    viewType: 'single',
    voiceSpeed: 1,
    audioPlayerSpeed: 1,
    languagePlaybackSpeeds: {},
    wordBank: [],
    languageEditions: [],
    studyLanguages: { source: 'fr', targets: ['en'] },
    sentenceTranslations: [],
    translationModel: { placement: 'builtin', offline: 'opus-mt', model: '', providerRef: '', baseUrl: '' },
    interfaceLanguage: 'en',
    listeningGoalMinutes: DEFAULT_LISTENING_GOAL_MINUTES,
    voice: '',
    epubTheme: false,
    playbackShortcuts: true,
    loadRemoteImages: false,
    readerSharing: 'ask',
    pdfShowsLayout: true,
    epubShowsLayout: true,
    pdfSkipBlockKinds: [...DEFAULT_PDF_SKIP_BLOCK_KINDS],
    headerMargin: 0,
    footerMargin: 0,
    leftMargin: 0,
    rightMargin: 0,
    providerRef: '',
    providerType: 'unknown',
    ttsModel: '',
    ttsInstructions: '',
    ttsModelOptions: '',
    savedVoices: {},
    favoriteVoices: [],
    readerTypography: DEFAULT_TYPOGRAPHY,
    highlightAppearance: DEFAULT_HIGHLIGHT_APPEARANCE,
    speechText: DEFAULT_SPEECH_TEXT,
    voiceCustomization: AUTOMATIC_VOICE_CUSTOMIZATION,
    ttsSegmentMaxBlockLength: 450,
    pdfHighlightEnabled: true,
    pdfWordHighlightEnabled: true,
    epubHighlightEnabled: true,
    epubWordHighlightEnabled: true,
    htmlHighlightEnabled: true,
    htmlWordHighlightEnabled: true,
    documentListState: {
      sortBy: 'name',
      sortDirection: 'asc',
      viewMode: 'grid',
    },
  };
}

/**
 * Static defaults snapshot, resolved once at first access. The values are
 * constant (no SSR/admin overrides are read here anymore), so the lazy Proxy
 * just avoids building the object until something first reads it.
 */
let cachedDefaults: AppConfigValues | null = null;
export const APP_CONFIG_DEFAULTS: AppConfigValues = (() => {
  // Getter-backed object that builds the defaults lazily on first access.
  const handler: ProxyHandler<AppConfigValues> = {
    get(_target, prop) {
      if (!cachedDefaults) cachedDefaults = getAppConfigDefaults();
      return (cachedDefaults as unknown as Record<string | symbol, unknown>)[prop as string];
    },
    has(_target, prop) {
      if (!cachedDefaults) cachedDefaults = getAppConfigDefaults();
      return prop in (cachedDefaults as object);
    },
    ownKeys() {
      if (!cachedDefaults) cachedDefaults = getAppConfigDefaults();
      return Reflect.ownKeys(cachedDefaults as object);
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (!cachedDefaults) cachedDefaults = getAppConfigDefaults();
      const value = (cachedDefaults as unknown as Record<string | symbol, unknown>)[prop as string];
      if (value === undefined && !(prop in (cachedDefaults as object))) return undefined;
      return {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      };
    },
  };
  return new Proxy({} as AppConfigValues, handler);
})();

export interface AppConfigRow extends AppConfigValues {
  id: string;
}
