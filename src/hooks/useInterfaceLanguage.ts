'use client';

import { useConfig } from '@/contexts/ConfigContext';
import {
  interfaceDirection,
  interfaceText,
  normalizeInterfaceLanguage,
  type InterfaceLanguage,
  type InterfaceMessageKey,
} from '@/lib/shared/interface-language';

export function useInterfaceLanguage(): {
  language: InterfaceLanguage;
  direction: 'ltr' | 'rtl';
  text: (key: InterfaceMessageKey) => string;
} {
  const { interfaceLanguage } = useConfig();
  const language = normalizeInterfaceLanguage(interfaceLanguage);
  return {
    language,
    direction: interfaceDirection(language),
    text: (key) => interfaceText(language, key),
  };
}
