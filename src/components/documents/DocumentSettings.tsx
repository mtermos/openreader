'use client';

import { ReaderAppearanceSettings } from '@/components/settings/ReaderAppearanceSettings';
import { BookAdvancedSettings } from '@/components/settings/BookAdvancedSettings';
import { useReaderAppearance } from '@/contexts/ReaderAppearanceContext';
import { useConfig } from '@/contexts/ConfigContext';
import { useTTS } from '@/contexts/TTSContext';
import { ReaderSidebarShell } from '@/components/reader/ReaderSidebarShell';
import {
  Section,
  ToggleRow,
} from '@/components/ui';
import {
  EyeIcon,
} from '@/components/icons/Icons';
import { BookLanguagePicker } from '@/components/player/BookLanguagePicker';
import { DocumentStorageSection } from '@/components/documents/DocumentStorageSection';
import type { PdfParseStatus } from '@/types/parsed-pdf';
import type { ReaderBootstrapRestart } from '@/types/reader-bootstrap';
import { getTtsLanguageCompatibilityWarnings } from '@openreader/tts/language';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

export function DocumentSettings({ isOpen, setIsOpen, documentId, epub, html, pdf }: {
  isOpen: boolean,
  setIsOpen: (isOpen: boolean) => void,
  documentId?: string,
  epub?: boolean,
  html?: boolean,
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
  const { voice, documentLanguage, detectedDocumentLanguage } = useTTS();
  const { presentation } = useReaderAppearance();
  const languageWarnings = getTtsLanguageCompatibilityWarnings({
    model: ttsModel,
    providerType,
    voice,
    configuredLanguage: documentLanguage,
    documentLanguage: detectedDocumentLanguage,
  });
  const isPdfMode = !epub && !html && !!pdf;
  const { text } = useInterfaceLanguage();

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
        <Section title={text('language')} variant="group">
          <BookLanguagePicker />
          {languageWarnings.map((warning) => (
            <p key={warning} className="mt-1.5 text-xs text-warning">{warning}</p>
          ))}
        </Section>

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
    </ReaderSidebarShell>
  );
}
