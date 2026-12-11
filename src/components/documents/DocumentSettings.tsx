'use client';

import { ReaderAppearanceSettings } from '@/components/settings/ReaderAppearanceSettings';
import { BookAdvancedSettings } from '@/components/settings/BookAdvancedSettings';
import { useReaderAppearance } from '@/contexts/ReaderAppearanceContext';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { ReaderSidebarShell } from '@/components/reader/ReaderSidebarShell';
import {
  Section,
  Select,
  ToggleRow,
} from '@/components/ui';
import {
  EyeIcon,
} from '@/components/icons/Icons';
import { usePlanChangeConfirm } from '@/components/PlanChangeConfirm';
import { DocumentStorageSection } from '@/components/documents/DocumentStorageSection';
import type { PdfParseStatus } from '@/types/parsed-pdf';
import type { ReaderBootstrapRestart } from '@/types/reader-bootstrap';
import { getLanguageDisplayName, getTtsLanguageCompatibilityWarnings } from '@openreader/tts/language';
import { READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

const DOCUMENT_LANGUAGE_OPTIONS = [
  { value: 'auto', labelKey: 'automaticLanguage' as const },
  ...READER_LANGUAGES.map((language) => ({ value: language.value, label: language.label })),
];

export function DocumentSettings({ isOpen, setIsOpen, documentId, epub, html, language, detectedLanguage, onLanguageChange, pdf }: {
  isOpen: boolean,
  setIsOpen: (isOpen: boolean) => void,
  documentId?: string,
  epub?: boolean,
  html?: boolean,
  language?: string,
  detectedLanguage?: string | null,
  onLanguageChange?: (language: string) => void,
  pdf?: {
    parseStatus: PdfParseStatus | null;
    parsedOverlayEnabled: boolean;
    onToggleOverlay: (enabled: boolean) => void;
    onLayoutRedo: (restart: ReaderBootstrapRestart) => void;
  }
}) {
  const {
    ttsModel,
    providerType,
  } = useConfig();
  const { voice } = useTTS();
  const { presentation } = useReaderAppearance();
  const languageWarnings = getTtsLanguageCompatibilityWarnings({
    model: ttsModel,
    providerType,
    voice,
    configuredLanguage: language,
    documentLanguage: detectedLanguage,
  });
  const isPdfMode = !epub && !html && !!pdf;
  const { confirmPlanChange, planChangeDialog } = usePlanChangeConfirm();
  const { text } = useInterfaceLanguage();
  const languageOptions = DOCUMENT_LANGUAGE_OPTIONS.map((option) => (
    'labelKey' in option ? { value: option.value, label: text(option.labelKey) } : option
  ));
  const selectedLanguage = languageOptions.find((option) => option.value === language)
    ?? (language && language !== 'auto'
      ? { value: language, label: getLanguageDisplayName(language) }
      : languageOptions[0]!);

  return (
    <ReaderSidebarShell
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      ariaLabel={text('documentSettings')}
      title={text('readerSettings')}
      bodyClassName="flex-1 overflow-y-auto px-4 py-4 bg-[radial-gradient(circle_at_top_right,color-mix(in_srgb,var(--accent),transparent_92%),transparent_35%)]"
      panelClassName="w-full sm:w-120"
    >
      <div className="space-y-5">
        {language && onLanguageChange ? (
          <Section title={text('language')} variant="group">
            <div className="space-y-1.5">
              <Select
                value={selectedLanguage}
                onChange={(option) => {
                  if (option.value === selectedLanguage.value) return;
                  confirmPlanChange({
                    setting: 'the document language',
                    apply: () => onLanguageChange(option.value),
                  });
                }}
                options={languageOptions}
              />
              {language === 'auto' && detectedLanguage ? (
                <p className="text-xs text-soft">
                  {text('detectedLanguage')}: {getLanguageDisplayName(detectedLanguage)}
                </p>
              ) : null}
              {languageWarnings.map((warning) => (
                <p key={warning} className="text-xs text-warning">
                  {warning}
                </p>
              ))}
            </div>
          </Section>
        ) : null}

        <ReaderAppearanceSettings scope="book" showTypography={!isPdfMode || !presentation.showsLayout} />

        {isOpen && <BookAdvancedSettings key={documentId} />}

        {documentId ? <DocumentStorageSection documentId={documentId} onLayoutRedo={isPdfMode ? pdf?.onLayoutRedo : undefined} /> : null}

        {isPdfMode && pdf && (
          <Section
            title="PDF Layout"
            variant="group"
            action={<span>{pdf.parseStatus ?? 'pending'}</span>}
          >
            <ToggleRow label="Show block overlay" icon={<EyeIcon />} checked={pdf.parsedOverlayEnabled}
              onChange={pdf.onToggleOverlay} disabled={pdf.parseStatus !== 'ready'} variant="plain" />
          </Section>
        )}
      </div>
      {planChangeDialog}
    </ReaderSidebarShell>
  );
}
