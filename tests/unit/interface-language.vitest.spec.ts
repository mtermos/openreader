import { describe, expect, test } from 'vitest';
import {
  INTERFACE_MESSAGE_KEYS,
  interfaceDirection,
  interfaceItemCount,
  interfaceText,
  normalizeInterfaceLanguage,
  settingsSectionText,
} from '@/lib/shared/interface-language';

describe('interface language', () => {
  test('menus use English, French, or Arabic, and Arabic chrome runs right to left', () => {
    expect(normalizeInterfaceLanguage('fr-FR')).toBe('fr');
    expect(normalizeInterfaceLanguage('ar')).toBe('ar');
    expect(normalizeInterfaceLanguage('de')).toBe('en');
    expect(normalizeInterfaceLanguage('auto')).toBe('en');
    expect(interfaceDirection('ar')).toBe('rtl');
    expect(interfaceDirection('fr')).toBe('ltr');
    expect(interfaceDirection('en')).toBe('ltr');
  });

  test('every menu string exists in each language, and the library is not the narration language', () => {
    for (const key of INTERFACE_MESSAGE_KEYS) {
      expect(interfaceText('en', key).length).toBeGreaterThan(0);
      expect(interfaceText('fr', key).length).toBeGreaterThan(0);
      expect(interfaceText('ar', key).length).toBeGreaterThan(0);
    }
    expect(interfaceText('en', 'allDocuments')).toBe('All Documents');
    expect(interfaceText('fr', 'allDocuments')).not.toBe(interfaceText('en', 'allDocuments'));
    expect(interfaceText('ar', 'settings')).not.toBe(interfaceText('en', 'settings'));
    expect(interfaceText('fr', 'interfaceLanguageHint')).toMatch(/livre/);
    expect(settingsSectionText('fr', 'words', 'server', 'label')).toBe('Banque de mots');
    expect(settingsSectionText('en', 'storage', 'desktop', 'label')).toBe('Library and storage');
    expect(interfaceItemCount('en', 1)).toBe('1 item');
    expect(interfaceItemCount('fr', 2)).toBe('2 éléments');
    expect(interfaceItemCount('ar', 2)).toBe('عنصران');
  });
});
