import { describe, expect, test } from 'vitest';
import {
  displayVoiceName,
  formatVoiceDockLabel,
  groupVoices,
  heardVoice,
  selectedVoicesFor,
  toggleDraftVoice,
  voicesForBook,
  voiceStringFor,
} from '@/lib/client/tts/voice-draft';
import { buildVoicePreviewText, truncateVoicePreviewText } from '@/lib/shared/tts-voice-preview';

const MULTI = { multi: true, maxVoices: 2 };
const SINGLE = { multi: false, maxVoices: 1 };

describe('voice draft', () => {
  test('Fish names remain presentation while selection and search retain reference IDs', () => {
    const sarah = '933563129e564b19a115bedd57b7406a';
    expect(displayVoiceName(sarah)).toBe('Sarah');
    expect(displayVoiceName('custom-reference')).toBe('custom-reference');
    expect(groupVoices([sarah, 'custom-reference'], 'sarah', false)[0].voices).toEqual([sarah]);
    expect(voiceStringFor(toggleDraftVoice(['default'], sarah, SINGLE), SINGLE)).toBe(sarah);
    expect(formatVoiceDockLabel({ voice: sarah, nativeSpeed: 1, supportsNativeModelSpeed: true })).toBe('Sarah');
  });
  test('dock label shows model speed only when supported and not 1x', () => {
    expect(formatVoiceDockLabel({ voice: 'af_heart', nativeSpeed: 1.1, supportsNativeModelSpeed: true }))
      .toBe('af_heart · 1.1x');
    expect(formatVoiceDockLabel({ voice: 'af_heart', nativeSpeed: 1, supportsNativeModelSpeed: true })).toBe('af_heart');
    expect(formatVoiceDockLabel({ voice: 'alloy', nativeSpeed: 1.5, supportsNativeModelSpeed: false })).toBe('alloy');
    expect(formatVoiceDockLabel({ voice: 'af_heart(0.5)+af_bella(0.5)', nativeSpeed: 1, supportsNativeModelSpeed: true }))
      .toBe('af_heart + af_bella');
  });

  test('personal voices show their saved name instead of the clone ID', () => {
    const names = new Map([['clone:a52db5a3', 'Grandpa reading']]);
    expect(formatVoiceDockLabel({ voice: 'clone:a52db5a3', nativeSpeed: 1, supportsNativeModelSpeed: false, clonedNames: names })).toBe('Grandpa reading');
    expect(displayVoiceName('clone:a52db5a3')).toBe('Your voice');
  });

  test('a French or Arabic book on local Kokoro offers the voices that can speak it', () => {
    const local = { model: 'kokoro', providerType: 'kokoro-local' };
    for (const language of ['fr', 'ar']) {
      expect(voicesForBook(['af_heart', 'supertonic_f1'], { ...local, language }).every((voice) => voice.startsWith('supertonic_'))).toBe(true);
      // The panel names the voice that is heard, not the English one it stands in for.
      expect(heardVoice('af_heart', { ...local, language })).toBe('supertonic_f1');
      expect(heardVoice('supertonic_m2', { ...local, language })).toBe('supertonic_m2');
    }
    expect(voicesForBook(['af_heart', 'supertonic_f1'], { ...local, language: 'en' })).toEqual(['af_heart', 'supertonic_f1']);
    expect(heardVoice('af_heart', { ...local, language: 'en' })).toBe('af_heart');
  });

  test('a Kokoro server keeps its French voice beside the ones Supertonic speaks', () => {
    const server = { model: 'kokoro', providerType: 'custom-openai', language: 'fr' };
    expect(voicesForBook(['af_heart', 'ff_siwis'], server).slice(0, 2)).toEqual(['ff_siwis', 'supertonic_f1']);
    expect(heardVoice('ff_siwis', server)).toBe('ff_siwis');
    expect(heardVoice('am_adam', server)).toBe('supertonic_m1');
    expect(voicesForBook(['af_heart', 'ff_siwis'], { ...server, language: 'ar' })[0]).toBe('supertonic_f1');
  });

  test('a Supertonic voice never blends with another', () => {
    expect(toggleDraftVoice(['af_heart'], 'supertonic_f1', MULTI)).toEqual(['supertonic_f1']);
    expect(toggleDraftVoice(['supertonic_f1'], 'af_heart', MULTI)).toEqual(['af_heart']);
  });

  test('single-voice providers replace the selection', () => {
    expect(toggleDraftVoice(['alloy'], 'echo', SINGLE)).toEqual(['echo']);
    expect(voiceStringFor(['echo'], SINGLE)).toBe('echo');
  });

  test('Kokoro mixes keep one language and drop the oldest pick past the limit', () => {
    expect(toggleDraftVoice(['af_heart'], 'af_bella', MULTI)).toEqual(['af_heart', 'af_bella']);
    expect(toggleDraftVoice(['af_heart', 'af_bella'], 'am_adam', MULTI)).toEqual(['af_bella', 'am_adam']);
    // A pick in another language replaces the mix.
    expect(toggleDraftVoice(['af_heart', 'af_bella'], 'jf_alpha', MULTI)).toEqual(['jf_alpha']);
    // Toggling off keeps at least one voice.
    expect(toggleDraftVoice(['af_heart', 'af_bella'], 'af_heart', MULTI)).toEqual(['af_bella']);
    expect(toggleDraftVoice(['af_heart'], 'af_heart', MULTI)).toEqual(['af_heart']);
    expect(voiceStringFor(['af_heart', 'af_bella'], MULTI)).toBe('af_heart(0.5)+af_bella(0.5)');
    expect(selectedVoicesFor('af_heart(0.5)+af_bella(0.5)', [], MULTI)).toEqual(['af_heart', 'af_bella']);
  });

  test('groups Kokoro voices by language and searches names and languages', () => {
    const voices = ['af_heart', 'bf_emma', 'jf_alpha', 'af_bella'];
    expect(groupVoices(voices, '', true).map((group) => [group.label, group.voices])).toEqual([
      ['American English', ['af_heart', 'af_bella']],
      ['British English', ['bf_emma']],
      ['Japanese', ['jf_alpha']],
    ]);
    expect(groupVoices(voices, 'japan', true).flatMap((group) => group.voices)).toEqual(['jf_alpha']);
    expect(groupVoices(['alloy', 'echo'], 'ech', false)).toEqual([{ key: 'all', label: 'Voices', voices: ['echo'] }]);
  });
});

describe('voice preview text', () => {
  test('has Turkish and German samples when the reader has no current sentence', () => {
    expect(buildVoicePreviewText({ currentSentence: '', documentLanguage: 'tr-TR', voice: 'F1' })).toContain('hikâye');
    expect(buildVoicePreviewText({ currentSentence: '', documentLanguage: 'de-DE', voice: 'alloy' })).toContain('Geschichte');
  });
  test('speaks the current sentence, trimmed to a word boundary', () => {
    const sentence = `${'word '.repeat(60)}end.`;
    const text = buildVoicePreviewText({ currentSentence: sentence, documentLanguage: 'en', voice: 'af_heart' });
    expect(text.length).toBeLessThanOrEqual(200);
    expect(text.endsWith('word')).toBe(true);
    expect(truncateVoicePreviewText('Short sentence.')).toBe('Short sentence.');
  });

  test('falls back to a sample in the voice language when it differs from the document', () => {
    expect(buildVoicePreviewText({ currentSentence: 'Hello there.', documentLanguage: 'en', voice: 'jf_alpha' }))
      .toMatch(/[ぁ-んァ-ン一-龯]/u);
    expect(buildVoicePreviewText({ currentSentence: '', documentLanguage: 'fr', voice: 'alloy' }))
      .toContain('histoire');
    expect(buildVoicePreviewText({ currentSentence: '', documentLanguage: 'ar', voice: 'alloy' }))
      .toContain('قصة');
    expect(buildVoicePreviewText({ currentSentence: 'Hello there.', documentLanguage: 'auto', voice: 'jf_alpha' }))
      .toBe('Hello there.');
  });
});
