'use client';

import { useEffect, useState } from 'react';
import { useConfig } from '@/contexts/ConfigContext';
import { useSharedProviders } from '@/hooks/useSharedProviders';
import { Input, Section, SegmentedControl, Select, SettingRow } from '@/components/ui';
import { forgetTranslations } from '@/lib/client/api/translate';
import { normalizeTranslationModel, translationModelReady, translationProviderKind, type TranslationModel } from '@/lib/shared/translation-model';

/**
 * The built-in offline translator is the default. A model on a loopback
 * server or with a provider's API key can replace it. A choice applies as it
 * is made, a typed field when it is left, once the model can be reached.
 */
export function TranslationModelSettings() {
  const { translationModel, updateConfigKey } = useConfig();
  const { providers } = useSharedProviders();
  const [draft, setDraft] = useState<TranslationModel>(translationModel);
  const [message, setMessage] = useState('');
  const chatProviders = providers.filter((provider) => translationProviderKind(provider.providerType));
  const savedKey = `${translationModel.placement}|${translationModel.offline}|${translationModel.model}|${translationModel.providerRef}|${translationModel.baseUrl}`;
  useEffect(() => {
    // The saved model arrives after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(translationModel);
  }, [savedKey, translationModel]);

  const change = (next: TranslationModel, chosen = false) => {
    setDraft(next);
    setMessage('');
    if (chosen) save(next);
  };
  const save = (next: TranslationModel) => {
    const model = normalizeTranslationModel(next);
    // Until it is complete, the saved model keeps translating.
    if (model.placement !== next.placement || !translationModelReady(model)) return;
    if (JSON.stringify(model) === JSON.stringify(normalizeTranslationModel(translationModel))) return;
    void updateConfigKey('translationModel', model).then(() => {
      forgetTranslations();
      setMessage('Saved');
    }).catch(() => setMessage('Could not save this model.'));
  };
  const incomplete = !translationModelReady(draft);

  return (
    <Section title="Translation model" variant="group">
      <SettingRow
        stacked
        label="Where it runs"
        description="Built in, an offline model translates between English, French and Arabic with no setup. Or use your own model on a loopback server, or with a provider's API key, which stays on the server."
      >
        <div className="flex flex-col gap-2">
          <SegmentedControl
            ariaLabel="Where the translation model runs"
            className="grid-flow-col justify-self-start self-start"
            value={draft.placement}
            options={[
              { value: 'builtin', label: 'Built-in (offline)' },
              { value: 'local', label: 'This machine' },
              { value: 'api', label: 'API key' },
            ]}
            onChange={(placement) => change({ ...draft, placement }, true)}
          />
          {draft.placement === 'builtin' ? (
            <>
              <SegmentedControl
                ariaLabel="Offline translator"
                className="grid-flow-col justify-self-start self-start"
                value={draft.offline}
                options={[{ value: 'opus-mt', label: 'Quick' }, { value: 'nllb-200', label: 'Better Arabic' }]}
                onChange={(offline) => change({ ...draft, offline }, true)}
              />
              <p className="text-xs text-soft">
                {draft.offline === 'nllb-200'
                  ? 'A larger model, NLLB-200, translates into Arabic and from Arabic into French, without going through English. It takes a few seconds per sentence, so hours for a copy of a whole book, and about 3 GB of memory while it works. It downloads once, about 910 MB, the first time it is used, and its license allows non-commercial use only. The other directions stay quick.'
                  : 'Opus-MT answers fastest. Each language pair downloads once, about 110 MB, the first time it is used; French and Arabic go through English.'}
              </p>
            </>
          ) : (
            <Input
              aria-label="Translation model"
              value={draft.model}
              placeholder="Model"
              onChange={(event) => change({ ...draft, model: event.target.value })}
              onBlur={() => save(draft)}
            />
          )}
          {draft.placement === 'builtin' ? null : draft.placement === 'local' ? (
            <Input
              aria-label="Local translation address"
              value={draft.baseUrl}
              placeholder="http://127.0.0.1:11434/v1"
              onChange={(event) => change({ ...draft, baseUrl: event.target.value })}
              onBlur={() => save(draft)}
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
              onChange={(provider) => change({ ...draft, providerRef: provider.slug }, true)}
            />
          )}
          {message || incomplete ? (
            <p role="status" className="text-xs text-soft">
              {message || (draft.placement === 'local' ? 'Used once a model and a local address are filled in.' : 'Used once a model and a provider are chosen.')}
            </p>
          ) : null}
        </div>
      </SettingRow>
    </Section>
  );
}
