'use client';

import { useEffect, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useSharedProviders } from '@/hooks/useSharedProviders';
import { Button, Input, Section, SettingRow } from '@/components/ui';
import { normalizeTranslationModel, translationProviderKind, type TranslationModel } from '@/lib/shared/translation-model';

/** The translation model uses the same on-this-machine or API-key choice as a voice. */
export function TranslationModelSettings() {
  const { translationModel, updateConfigKey } = useConfig();
  const { providers } = useSharedProviders();
  const [draft, setDraft] = useState<TranslationModel>(translationModel);
  const [message, setMessage] = useState('');
  const chatProviders = providers.filter((provider) => translationProviderKind(provider.providerType));
  const savedKey = `${translationModel.placement}|${translationModel.model}|${translationModel.providerRef}|${translationModel.baseUrl}`;
  useEffect(() => {
    // The saved model arrives after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(translationModel);
  }, [savedKey, translationModel]);

  const save = () => {
    const next = normalizeTranslationModel(draft);
    void updateConfigKey('translationModel', next).then(() => {
      setDraft(next);
      setMessage('Saved');
    }).catch(() => setMessage('Could not save this model.'));
  };

  return (
    <Section title="Translation model" variant="group">
      <SettingRow
        stacked
        label="Where it runs"
        description="The same model can run on this machine or with an API key. A local model is a loopback server. An API key stays on the server."
      >
        <div className="flex flex-col gap-2">
          <div className="flex gap-1" role="group" aria-label="Where the translation model runs">
            <button type="button" aria-pressed={draft.placement === 'local'} className="rounded-md border border-line px-2 py-1 text-xs" onClick={() => setDraft({ ...draft, placement: 'local' })}>This machine</button>
            <button type="button" aria-pressed={draft.placement === 'api'} className="rounded-md border border-line px-2 py-1 text-xs" onClick={() => setDraft({ ...draft, placement: 'api' })}>API key</button>
          </div>
          <Input
            aria-label="Translation model"
            value={draft.model}
            placeholder="Model"
            onChange={(event) => setDraft({ ...draft, model: event.target.value })}
          />
          {draft.placement === 'local' ? (
            <Input
              aria-label="Local translation address"
              value={draft.baseUrl}
              placeholder="http://127.0.0.1:11434/v1"
              onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
            />
          ) : (
            <select
              aria-label="Translation provider"
              className="rounded-md border border-line bg-surface px-2 py-1 text-sm"
              value={draft.providerRef}
              onChange={(event) => setDraft({ ...draft, providerRef: event.target.value })}
            >
              <option value="">Choose a provider</option>
              {chatProviders.map((provider) => (
                <option key={provider.slug} value={provider.slug}>{provider.displayName}</option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={save}>Save translation model</Button>
            {message ? <p role="status" className="text-xs text-soft">{message}</p> : null}
          </div>
        </div>
      </SettingRow>
    </Section>
  );
}
