'use client';

import { useState } from 'react';
import { useTTS } from '@/contexts/TTSContext';
import { usePlanChangeConfirm } from '@/components/PlanChangeConfirm';
import { Button, Input, Section } from '@/components/ui';
import { normalizePronunciations, type Pronunciation } from '@openreader/tts/speech-text';

/**
 * Per-book spoken forms for names and set phrases. The page stays as written.
 * Saving rebuilds narration from the current position, the same way skipping
 * citations does.
 */
export function PronunciationSettings() {
  const { bookSpeechSettings, setBookSpeechSettings } = useTTS();
  const { confirmPlanChange, planChangeDialog } = usePlanChangeConfirm();
  const saved = bookSpeechSettings.speechText?.pronunciations ?? [];
  const [phrase, setPhrase] = useState('');
  const [spoken, setSpoken] = useState('');

  const save = (pronunciations: Pronunciation[]) => {
    const next = { ...bookSpeechSettings.speechText };
    const normalized = normalizePronunciations(pronunciations);
    if (normalized.length > 0) next.pronunciations = normalized;
    else delete next.pronunciations;
    confirmPlanChange({
      setting: 'pronunciations',
      apply: () => { void setBookSpeechSettings({ speechText: next }); },
    });
  };

  return (
    <Section title="Pronunciation" variant="group">
      <p className="text-xs leading-relaxed text-soft">
        Say a name or phrase a different way. The page keeps the written word, and the voice uses the spoken form.
      </p>
      {saved.length > 0 ? (
        <ul className="space-y-1" aria-label="Pronunciations">
          {saved.map((entry) => (
            <li key={entry.phrase} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{entry.phrase}</span>
              <span className="min-w-0 flex-1 truncate text-soft">{entry.spoken}</span>
              <Button size="xs" variant="ghost" onClick={() => save(saved.filter((item) => item.phrase !== entry.phrase))}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const next = normalizePronunciations([...saved, { phrase, spoken }]);
          if (next.length === saved.length) return;
          setPhrase('');
          setSpoken('');
          save(next);
        }}
      >
        <Input controlSize="sm" aria-label="Written form" placeholder="Written" value={phrase} onChange={(event) => setPhrase(event.target.value)} />
        <Input controlSize="sm" aria-label="Spoken form" placeholder="Spoken" value={spoken} onChange={(event) => setSpoken(event.target.value)} />
        <Button type="submit" size="sm" variant="outline">Add</Button>
      </form>
      {planChangeDialog}
    </Section>
  );
}
