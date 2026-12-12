import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, test } from 'vitest';

const root = process.cwd();
const source = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

const sectionFiles = [
  'AccountSettingsPanel.tsx',
  'ConnectedAppsSettingsPanel.tsx',
  'CustomizeSettingsPanel.tsx',
  'ProviderSettingsPanel.tsx',
];

describe('settings ownership', () => {
  test('keeps the routed settings composition separate from section behavior', () => {
    const route = source('src/app/(app)/app/settings/page.tsx');
    const page = source('src/components/settings/SettingsPage.tsx');
    const sections = source('src/components/settings/settings-sections.ts');
    const library = source('src/components/HomeContent.tsx');

    expect(route).toContain("from '@/components/settings/SettingsPage'");
    expect(library).toContain('href="/app/settings"');
    expect(library).not.toContain('SettingsModal');
    for (const sectionFile of sectionFiles) {
      expect(page).toContain(`from './${sectionFile.replace('.tsx', '')}'`);
    }
    expect(page).not.toContain("fetch('/api/");
    expect(page).not.toContain('new EventSource');
    expect(page).toContain('closeSettings');
    expect(page).toContain('SidebarNavItem');
    expect(page).toContain('<SidebarNavGroup isFirst={index === 0}>{settingsGroupText(language, group.label)}</SidebarNavGroup>');
    expect(page).toContain("from './settings-sections'");
    expect(page).not.toContain('SETTINGS_SECTIONS');
    expect(sections).toContain("label: 'General'");
    expect(sections).toContain("label: 'Advanced'");
    expect(sections).not.toContain("label: 'Admin'");
    expect(page).not.toContain('<AdminEmailPanel');
    expect(sections).not.toContain("id: 'email'");
    expect(sections).not.toContain('icon: DocumentIcon');
    expect(page).not.toContain('AdminSettingsPanel');
    expect(page).toContain('useSearchParams');
    expect(page).toContain('router.replace(`/app/settings?section=${section}`');
    expect(page.split('\n').length).toBeLessThan(320);
  });

  test('keeps changelog as a standalone modal shared by onboarding and settings', () => {
    const modal = source('src/components/settings/ChangelogModal.tsx');
    const changelog = source('src/components/settings/SettingsChangelogPanel.tsx');
    const onboarding = source('src/contexts/OnboardingFlowContext.tsx');

    expect(modal).toContain('panelTestId="changelog-modal"');
    expect(modal).toContain('<SettingsChangelogPanel');
    expect(changelog).toContain('Close changelog');
    expect(onboarding).toContain('<ChangelogModal');
    expect(onboarding).toContain('openChangelog');
    expect(onboarding).not.toContain('ClaimDataModal');
    expect(onboarding).not.toContain('PrivacyModal');
    expect(onboarding).not.toContain('openreader:privacyAccepted');
  });

  test('has one owner: no sign-out, account deletion or multi-user sections', () => {
    const account = source('src/components/settings/AccountSettingsPanel.tsx');
    const sections = source('src/components/settings/settings-sections.ts');
    const page = source('src/components/settings/SettingsPage.tsx');
    const route = source('src/app/(app)/app/settings/page.tsx');

    expect(account).toContain('<AccountSecurityPanel />');
    expect(account).toContain('<ExportDataTile />');
    expect(account).not.toContain('Delete Account');
    expect(account).not.toContain('signOut');
    for (const id of ['users', 'access', 'limits']) expect(sections).not.toContain(`id: '${id}'`);
    expect(sections).not.toContain('installProfile');
    expect(page).not.toContain('AdminLimitsPanel');
    expect(page).toContain("{isAdmin && activeSection === 'maintenance' ? (");
    expect(route).toContain('initialSection={section}');
  });

  test('prevents settings sections from importing one another', () => {
    for (const sectionFile of sectionFiles) {
      const sectionSource = source(`src/components/settings/${sectionFile}`);
      for (const otherSection of sectionFiles.filter((candidate) => candidate !== sectionFile)) {
        expect(sectionSource, `${sectionFile} imports ${otherSection}`).not.toContain(
          `./${otherSection.replace('.tsx', '')}`,
        );
      }
    }
  });

  test('gives long-running import and export work explicit cleanup owners', () => {
    const libraryImport = source('src/components/documents/useLibraryImport.ts');
    const uploadDialog = source('src/components/documents/UploadMenuDialog.tsx');
    const accountExport = source('src/components/settings/useAccountExport.ts');

    expect(libraryImport).toContain('abortRef.current?.abort()');
    expect(libraryImport).toContain('useEffect(() => cancel, [cancel])');
    expect(uploadDialog).toContain("id: 'library'");
    expect(uploadDialog).toContain('Browse library folder');
    expect(accountExport).toContain('sourceRef.current?.()');
    expect(accountExport).toContain('useEffect(() => closeSource, [closeSource])');
  });

  test('keeps cached playback controls free of limit state', () => {
    const readers = [
      source('src/app/(app)/epub/[id]/page.tsx'),
      source('src/app/(app)/pdf/[id]/page.tsx'),
      source('src/app/(app)/html/[id]/page.tsx'),
    ];

    for (const reader of readers) {
      expect(reader).toContain('<TTSPlayer');
      expect(reader).not.toContain('isAtLimit');
      expect(reader).not.toContain('RateLimitPauseButton');
    }
  });
});
