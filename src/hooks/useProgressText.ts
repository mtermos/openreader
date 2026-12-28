'use client';

import { useCallback } from 'react';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { progressText, type ProgressTextKey } from '@/lib/shared/progress-text';

export function useProgressText() {
  const { language, direction } = useInterfaceLanguage();
  const text = useCallback((key: ProgressTextKey) => progressText(language, key), [language]);
  return { language, direction, text };
}
