'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { DocumentIcon, HeadphonesIcon, RefreshIcon, UploadIcon } from '@/components/icons/Icons';
import { Section, ToggleRow } from '@/components/ui';
import { useDesktopUpdates } from '@/hooks/useDesktopUpdates';
import { AdminGutendexPanel } from './AdminGutendexPanel';
import { AdminSettingsSkeleton, useAdminSettingsDraft } from './admin-settings-draft';

/** What the app offers: documents, the Gutenberg catalog and exports. */
export function AdminFeaturesPanel() {
  const { loaded, toggle, number, saveBar } = useAdminSettingsDraft('Feature settings saved');

  // Desktop updates save on this computer, so they stay usable while site settings load or fail.
  if (!loaded) return (
    <div className="space-y-5">
      <AdminSettingsSkeleton titles={['Documents']} label="Loading feature settings" />
      <DesktopUpdatesSection />
    </div>
  );

  return (
    <div className="space-y-5">
      <Section title="Documents" variant="group">
        {number({ key: 'maxUploadMb', label: 'Max upload size', icon: <UploadIcon />, ariaLabel: 'Max upload size in megabytes', unit: 'MB' })}
        {toggle({
          key: 'enableDocxConversion',
          label: 'DOCX upload conversion',
          icon: <DocumentIcon />,
          info: 'Allows DOCX uploads, converted to PDF on the worker.',
        })}
        {toggle({
          key: 'enableAudiobookExport',
          label: 'Audiobook export',
          icon: <HeadphonesIcon />,
          info: 'Shows Export audiobook on PDF and EPUB pages.',
        })}
      </Section>

      {/* Saves on its own: the catalog key is write-only. */}
      <AdminGutendexPanel />

      <DesktopUpdatesSection />

      {saveBar}
    </div>
  );
}

/** Shell preferences live on this computer, not in instance settings, so they apply at once. */
function DesktopUpdatesSection() {
  const desktopUpdates = useDesktopUpdates();
  const [saving, setSaving] = useState(false);
  if (!desktopUpdates) return null;
  return (
    <Section title="Desktop app" variant="group" footer="Saved on this computer.">
      <ToggleRow
        label="Automatic updates"
        icon={<RefreshIcon />}
        info="Checks GitHub for new versions and downloads them in the background."
        checked={desktopUpdates.automatic}
        disabled={saving}
        onChange={(automatic) => {
          setSaving(true);
          desktopUpdates.setAutomatic(automatic)
            .catch((error: unknown) => {
              console.error(error);
              toast.error('Save failed');
            })
            .finally(() => setSaving(false));
        }}
        variant="plain"
      />
    </Section>
  );
}
