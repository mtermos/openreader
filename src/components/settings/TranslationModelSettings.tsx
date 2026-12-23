'use client';

import { useEffect, useState } from 'react';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useConfig } from '@/contexts/ConfigContext';
import { useSharedProviders } from '@/hooks/useSharedProviders';
import { Button, Input, Section, SegmentedControl, Select, SettingRow } from '@/components/ui';
import { normalizeTranslationModel, translationProviderKind, type TranslationModel } from '@/lib/shared/translation-model';

/**
 * The translation model uses the same on-this-machine or API-key choice as a
 * voice. "This machine" is the server, so only an administrator is offered it.
 */
export function TranslationModelSettings() {
  const { translationModel, updateConfigKey } = useConfig();
  const { providers } = useSharedProviders();
  const { data: session } = useAuthSession();
  const isAdmin = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);
  const [draft, setDraft] = useState<TranslationModel>(translationModel);
  const [message, setMessage] = useState('');
  const chatProviders = providers.filter((provider) => translationProviderKind(provider.providerType));
  const savedKey = `${translationModel.placement}|${translationModel.model}|${translationModel.providerRef}|${translationModel.baseUrl}`;
  useEffect(() => {
    // The saved model arrives after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(translationModel);
  }, [savedKey, translationModel]);

  const placement = isAdmin ? draft.placement : 'api';

  const save = () => {
    const next = normalizeTranslationModel({ ...draft, placement });
    void updateConfigKey('translationModel', next).then(() => {
      setDraft(next);
      setMessage('Saved');
    }).catch(() => setMessage('Could not save this model.'));
  };

  return (
    <Section title="Translation model" variant="group">
      <SettingRow
        stacked
        label={isAdmin ? 'Where it runs' : 'Model'}
        description={isAdmin
          ? 'The same model can run on this machine or with an API key. A local model is a loopback address of the server. An API key stays on the server.'
          : 'Suggested translations use a provider your administrator added. They count toward your speech character limit.'}
      >
        <div className="flex flex-col gap-2">
          {isAdmin ? (
            <SegmentedControl
              ariaLabel="Where the translation model runs"
              className="grid-flow-col justify-self-start self-start"
              value={placement}
              options={[{ value: 'local', label: 'This machine' }, { value: 'api', label: 'API key' }]}
              onChange={(next) => setDraft({ ...draft, placement: next })}
            />
          ) : null}
          <Input
            aria-label="Translation model"
            value={draft.model}
            placeholder="Model"
            onChange={(event) => setDraft({ ...draft, model: event.target.value })}
          />
          {placement === 'local' ? (
            <Input
              aria-label="Local translation address"
              value={draft.baseUrl}
              placeholder="http://127.0.0.1:11434/v1"
              onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
            />
          ) : (
            <Select
              aria-label="Translation provider"
              placeholder={chatProviders.length === 0 ? 'Add a provider with an API key first' : 'Choose a provider'}
              disabled={chatProviders.length === 0}
              value={chatProviders.find((provider) => provider.slug === draft.providerRef)}
              options={chatProviders}
              getOptionKey={(provider) => provider.slug}
              renderValue={(provider) => provider.displayName}
              onChange={(provider) => setDraft({ ...draft, providerRef: provider.slug })}
            />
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
