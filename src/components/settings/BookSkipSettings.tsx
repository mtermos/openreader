'use client';

import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { usePlanChangeConfirm } from '@/components/PlanChangeConfirm';
import { Section } from '@/components/ui';
import { normalizeSpeechText, type SpeechTextOptions } from '@openreader/tts/speech-text';
import { SpeechTextControls } from './SpeechTextControls';
import { PdfBlockKindControls } from './PdfBlockKindControls';
import { PronunciationSettings } from './PronunciationSettings';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

/**
 * What this book leaves out of speech. Each change rebuilds the narration
 * plan, so it applies after the regenerate confirmation rather than a draft.
 */
export function BookSkipSettings({ pdf }: { pdf: boolean }) {
  const { speechText, pdfSkipBlockKinds } = useConfig();
  const { bookSpeechSettings, setBookSpeechSettings, defaultPdfSkipBlockKinds } = useTTS();
  const { confirmPlanChange, planChangeDialog } = usePlanChangeConfirm();
  const { text } = useInterfaceLanguage();
  const bookSpeechText = bookSpeechSettings.speechText ?? {};
  const changeSpeechText = (change: Partial<SpeechTextOptions>, reset?: keyof SpeechTextOptions) => {
    const next = { ...bookSpeechText, ...change };
    for (const key of ['citations', 'brackets'] as const) {
      if (key === reset || next[key] === speechText[key]) delete next[key];
    }
    if (reset === 'quotations' || (next.quotations === true) === (speechText.quotations === true)) delete next.quotations;
    confirmPlanChange({ setting: 'what is skipped when reading aloud', apply: () => { void setBookSpeechSettings({ speechText: next }); } });
  };
  const changeBlockKinds = (blocks: typeof bookSpeechSettings.pdf) => confirmPlanChange({
    setting: 'which PDF blocks are skipped', apply: () => { void setBookSpeechSettings({ pdf: blocks }); },
  });

  return <>
  <Section title={text('skipWhenReading')} variant="group">
    <SpeechTextControls value={normalizeSpeechText({ ...speechText, ...bookSpeechText })}
      overrides={bookSpeechText} onChange={changeSpeechText} onReset={key => changeSpeechText({}, key)} />
    {/* Never the adopted plan's list: right after a reset it still holds the removed override. */}
    {pdf && <PdfBlockKindControls value={bookSpeechSettings.pdf?.skipBlockKinds ?? defaultPdfSkipBlockKinds ?? pdfSkipBlockKinds}
      onChange={skipBlockKinds => changeBlockKinds({ skipBlockKinds })}
      onReset={bookSpeechSettings.pdf?.skipBlockKinds !== undefined ? () => changeBlockKinds({}) : undefined} />}
    {planChangeDialog}
  </Section>
  <PronunciationSettings />
  </>;
}
