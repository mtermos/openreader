'use client';

import { SegmentedControl } from '@/components/ui';
import { useTTS } from '@/contexts/TTSContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { EDITION_LANGUAGE_NAMES } from '@/lib/shared/language-editions';
import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { getLanguageDisplayName } from '@openreader/tts/language';

/**
 * The language the open book is read in, applied as it is picked: it chooses
 * the voices that can speak the book and what its text is translated from.
 */
export function BookLanguagePicker() {
  const { documentLanguage, detectedDocumentLanguage, setBookSpeechSettings } = useTTS();
  const { text } = useInterfaceLanguage();
  const own = documentLanguage && documentLanguage !== 'auto' ? documentLanguage : null;
  return (
    <div className="space-y-1.5">
      <SegmentedControl
        className="grid-cols-4"
        ariaLabel={text('language')}
        value={own ? offerReaderLanguage(own) ?? own : 'auto'}
        options={[
          { value: 'auto', label: text('automaticLanguage') },
          ...READER_LANGUAGES.map(({ value }) => ({
            value: value as string,
            label: <span lang={value}>{EDITION_LANGUAGE_NAMES[value]}</span>,
          })),
        ]}
        onChange={(language) => {
          if (language !== (own ?? 'auto')) void setBookSpeechSettings({ language });
        }}
      />
      {!own && detectedDocumentLanguage ? (
        <p className="text-xs text-soft">{text('detectedLanguage')}: {getLanguageDisplayName(detectedDocumentLanguage)}</p>
      ) : null}
    </div>
  );
}
