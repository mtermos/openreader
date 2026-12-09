'use client';

import { useEffect, type RefObject } from 'react';
import { attachCognates } from '@/lib/client/cognates';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { interfaceText } from '@/lib/shared/interface-language';

/** Show shared-sense notes for English and French words while the pointer is on a rendered book. */
export function useCognates(active: boolean, rootRef: RefObject<HTMLElement | null>) {
  const { language } = useInterfaceLanguage();
  const sameSense = interfaceText(language, 'sameSense');
  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root) return;
    return attachCognates(root, sameSense);
  }, [active, rootRef, sameSense]);
}
