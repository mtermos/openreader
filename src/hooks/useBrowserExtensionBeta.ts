'use client';

import { useSyncExternalStore } from 'react';
import { supportedExtensionBrowser } from '@/lib/shared/browser-extension';
import { useRuntimeConfig } from '@/contexts/RuntimeConfigContext';

const subscribe = () => () => {};
const clientBrowser = () => supportedExtensionBrowser(navigator.userAgent, navigator.maxTouchPoints);
const serverBrowser = () => undefined;

/** The extension is offered in a supported desktop browser, never inside the desktop app's window. */
export function useBrowserExtensionBeta() {
  const browser = useSyncExternalStore(subscribe, clientBrowser, serverBrowser);
  const { desktopApp } = useRuntimeConfig();
  return { available: !desktopApp && !!browser };
}
