'use client';

import { DownloadIcon } from '@/components/icons/Icons';
import { ChoiceTile, SegmentedControl } from '@/components/ui';
import { useConfig } from '@/contexts/ConfigContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import type { InterfaceLanguage } from '@/lib/shared/interface-language';
import { useAccountExport } from './useAccountExport';
import { AccountSecurityPanel } from './AccountSecurityPanel';

function MenuLanguage() {
  const { interfaceLanguage, updateConfigKey } = useConfig();
  const { text } = useInterfaceLanguage();
  return (
    <section className="rounded-lg border border-line bg-background p-4">
      <h4 className="text-sm font-medium text-foreground">{text('menus')}</h4>
      <p className="mt-0.5 text-xs text-soft">{text('interfaceLanguageHint')}</p>
      <SegmentedControl<InterfaceLanguage>
        ariaLabel={text('menus')}
        value={interfaceLanguage}
        onChange={(value) => void updateConfigKey('interfaceLanguage', value)}
        options={[
          { value: 'en', label: 'English' },
          { value: 'fr', label: 'Français' },
          { value: 'ar', label: 'العربية' },
        ]}
        className="mt-3 grid-cols-3"
      />
    </section>
  );
}

function ExportDataTile() {
  const { isExporting, canResumeExport, startExport } = useAccountExport();
  return (
    <ChoiceTile
      onClick={startExport}
      disabled={isExporting}
      className="w-full rounded-lg bg-background p-4 text-left hover:bg-accent-wash"
    >
      <div className="shrink-0 w-10 h-10 rounded-lg bg-surface-sunken flex items-center justify-center">
        <DownloadIcon className="w-5 h-5 text-accent" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground">Export My Data</p>
        <p className="text-xs text-soft">
          {isExporting ? 'Preparing ZIP…' : canResumeExport ? 'Reconnect to export' : 'Download everything as a ZIP'}
        </p>
      </div>
    </ChoiceTile>
  );
}

/**
 * The owner has one account, no password and no inbox, and signing out would
 * only be undone on the next visit. The Profile is the display name and the
 * data export.
 */
export function AccountSettingsPanel() {
  return (
    <div className="space-y-2">
      <MenuLanguage />
      <AccountSecurityPanel />
      <ExportDataTile />
    </div>
  );
}
