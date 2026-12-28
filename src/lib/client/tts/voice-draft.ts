import { buildKokoroVoiceString, parseKokoroVoiceNames } from '@openreader/tts/kokoro';
import {
  catalogVoiceName,
  SUPERTONIC_VOICES,
  supertonicSpeaker,
  supertonicSpeakerForVoice,
} from '@openreader/tts/provider-catalog';
import {
  getKokoroVoiceLanguages,
  getLanguageDisplayName,
  keepKokoroVoicesInOneLanguage,
  kokoroSupertonicLanguage,
} from '@openreader/tts/language';

type VoiceSpeech = { model: string; providerType: string; language: string | null };

function spokenBySupertonic(voice: string | null, speech: VoiceSpeech): boolean {
  return kokoroSupertonicLanguage({ ...speech, voice }) !== null;
}

/**
 * The voices that make a difference for a book. Supertonic reads a French or
 * Arabic one under any Kokoro voice that cannot speak it, so those give way to
 * its own speakers; a French Kokoro voice stays beside them.
 */
export function voicesForBook(voices: string[], speech: VoiceSpeech): string[] {
  if (!spokenBySupertonic(null, speech)) return voices;
  return [...voices.filter((voice) => !spokenBySupertonic(voice, speech)), ...SUPERTONIC_VOICES];
}

/** The voice that is heard for a stored one: a French book under `af_heart` is read by a Supertonic speaker. */
export function heardVoice(voice: string, speech: VoiceSpeech): string {
  return voice && spokenBySupertonic(voice, speech) ? `supertonic_${supertonicSpeakerForVoice(voice).toLowerCase()}` : voice;
}

/** Voice settings that regenerate audio. */
export interface VoiceSettings {
  voice: string;
  nativeSpeed: number;
}

export interface VoicePickPolicy {
  /** More than one voice may be mixed (Kokoro on a multi-voice provider). */
  multi: boolean;
  maxVoices: number;
}

export function formatModelSpeed(speed: number): string {
  return `${Number(speed.toFixed(2))}x`;
}

/** Voices the picker shows as selected for a stored voice string. */
export function selectedVoicesFor(voice: string, availableVoices: string[], policy: VoicePickPolicy): string[] {
  if (!policy.multi) return voice ? [voice] : availableVoices.slice(0, 1);
  let initial: string[] = [];
  if (voice.includes('+')) initial = parseKokoroVoiceNames(voice);
  else if (voice) initial = [voice];
  else if (availableVoices.length > 0) initial = [availableVoices[0]];
  return keepKokoroVoicesInOneLanguage(initial.slice(0, policy.maxVoices));
}

/**
 * Toggles one voice in the selection. Single-voice providers replace
 * the voice. Kokoro mixes keep one language (the newest pick wins) and drop
 * the oldest pick past `maxVoices`. The last voice cannot be removed.
 */
export function toggleDraftVoice(selected: string[], voiceId: string, policy: VoicePickPolicy): string[] {
  // A Supertonic speaker is a voice of its own; only Kokoro's voices blend.
  if (!policy.multi || supertonicSpeaker(voiceId) || selected.some((id) => supertonicSpeaker(id))) return [voiceId];
  if (selected.includes(voiceId)) {
    return selected.length > 1 ? selected.filter((id) => id !== voiceId) : selected;
  }
  const next = keepKokoroVoicesInOneLanguage([...selected, voiceId], voiceId);
  if (next.length <= policy.maxVoices) return next;
  const compatiblePrevious = selected.filter((id) => next.includes(id));
  return [...compatiblePrevious.slice(-(policy.maxVoices - 1)), voiceId];
}

export function voiceStringFor(selected: string[], policy: VoicePickPolicy): string {
  return policy.multi ? buildKokoroVoiceString(selected) : selected[0] ?? '';
}

/**
 * Human-readable voice name for labels: `af_heart + af_bella` for a mix, or
 * the saved name of a personal `clone:` voice when `clonedNames` knows it.
 */
export function displayVoiceName(voice: string, clonedNames?: ReadonlyMap<string, string>): string {
  if (voice.startsWith('clone:')) return clonedNames?.get(voice) ?? 'Your voice';
  return voice.includes('+') ? parseKokoroVoiceNames(voice).join(' + ') : catalogVoiceName(voice);
}

/** The dock label, e.g. `af_heart · 1.1x`; speed only when supported and not 1. */
export function formatVoiceDockLabel(input: {
  voice: string;
  nativeSpeed: number;
  supportsNativeModelSpeed: boolean;
  clonedNames?: ReadonlyMap<string, string>;
}): string {
  const name = displayVoiceName(input.voice, input.clonedNames) || 'Voice';
  return input.supportsNativeModelSpeed && input.nativeSpeed !== 1
    ? `${name} · ${formatModelSpeed(input.nativeSpeed)}`
    : name;
}

export interface VoiceGroup {
  key: string;
  label: string;
  voices: string[];
}

/**
 * Filters voices by a search query and groups Kokoro voices by the language
 * their name prefix encodes. Other providers' voices form one group.
 */
export function groupVoices(voices: string[], query: string, groupByLanguage: boolean): VoiceGroup[] {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? voices.filter((voiceId) => {
      if (voiceId.toLowerCase().includes(needle)) return true;
      if (displayVoiceName(voiceId).toLowerCase().includes(needle)) return true;
      const language = groupByLanguage ? getKokoroVoiceLanguages(voiceId)[0] : undefined;
      return Boolean(language) && getLanguageDisplayName(language as string).toLowerCase().includes(needle);
    })
    : voices;
  if (!groupByLanguage) return matches.length > 0 ? [{ key: 'all', label: 'Voices', voices: matches }] : [];

  const groups = new Map<string, VoiceGroup>();
  for (const voiceId of matches) {
    const language = supertonicSpeaker(voiceId) ? 'supertonic' : getKokoroVoiceLanguages(voiceId)[0] ?? 'other';
    const group = groups.get(language) ?? {
      key: language,
      label: language === 'supertonic' ? 'English, French and Arabic'
        : language === 'other' ? 'Other' : getLanguageDisplayName(language),
      voices: [],
    };
    group.voices.push(voiceId);
    groups.set(language, group);
  }
  return [...groups.values()];
}
