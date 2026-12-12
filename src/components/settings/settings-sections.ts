import type { ComponentType, SVGProps } from 'react';
import { BookIcon, DatabaseIcon, InfoIcon, LinkIcon, MicrophoneIcon, PaletteIcon, ServerStackIcon,
  SparkleIcon, UserIcon, WrenchIcon } from '@/components/icons/Icons';

export type SettingsSectionId = 'api' | 'customize' | 'account' | 'words' | 'connected-apps' | 'storage' | 'about' | 'providers' | 'features' | 'maintenance';

export type SettingsSection = {
  id: SettingsSectionId;
  label: string;
  shortLabel: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** `admin` sections render only for administrators. */
  group: 'general' | 'admin';
};

export type SettingsNavGroup = { label: string; sections: SettingsSection[] };

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'api', label: 'Model & Voice', shortLabel: 'Voice', icon: MicrophoneIcon, group: 'general' },
  { id: 'customize', label: 'Customize', shortLabel: 'Customize', icon: PaletteIcon, group: 'general' },
  { id: 'account', label: 'Profile', shortLabel: 'Profile', icon: UserIcon, group: 'general' },
  { id: 'words', label: 'Word bank', shortLabel: 'Words', icon: BookIcon, group: 'general' },
  { id: 'connected-apps', label: 'Connected apps', shortLabel: 'Apps', icon: LinkIcon, group: 'general' },
  { id: 'storage', label: 'Library and storage', shortLabel: 'Library', icon: DatabaseIcon, group: 'general' },
  { id: 'about', label: 'About', shortLabel: 'About', icon: InfoIcon, group: 'general' },
  { id: 'providers', label: 'Providers', shortLabel: 'Providers', icon: ServerStackIcon, group: 'admin' },
  { id: 'features', label: 'Features', shortLabel: 'Features', icon: SparkleIcon, group: 'admin' },
  { id: 'maintenance', label: 'Maintenance', shortLabel: 'Maintenance', icon: WrenchIcon, group: 'admin' },
];

/**
 * Sidebar grouping. Section ids never change, so links and tests keep
 * working. There is one person, so admin sections join General/Advanced.
 */
const NAV_LAYOUT: ReadonlyArray<{ label: string; ids: readonly SettingsSectionId[] }> = [
  { label: 'General', ids: ['customize', 'api', 'providers', 'storage', 'account', 'words', 'connected-apps'] },
  { label: 'Advanced', ids: ['features', 'maintenance'] },
  { label: 'About', ids: ['about'] },
];

export function visibleSettingsSections({ isAdmin, enableTtsProvidersTab }: {
  isAdmin: boolean;
  enableTtsProvidersTab: boolean;
}): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((section) => {
    if (section.id === 'api' && !enableTtsProvidersTab) return false;
    if (section.group === 'admin' && !isAdmin) return false;
    return true;
  });
}

/** Group visible sections for navigation; empty groups are dropped. */
export function settingsNavGroups(visible: readonly SettingsSection[]): SettingsNavGroup[] {
  const byId = new Map(visible.map((section) => [section.id, section]));
  return NAV_LAYOUT
    .map(({ label, ids }) => ({
      label,
      sections: ids.flatMap((id) => byId.get(id) ?? []),
    }))
    .filter((group) => group.sections.length > 0);
}

/** Every section id the layout places, for completeness checks. */
export function navLayoutIds(): SettingsSectionId[] {
  return NAV_LAYOUT.flatMap((group) => [...group.ids]);
}
