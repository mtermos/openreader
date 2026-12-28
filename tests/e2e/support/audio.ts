import { test } from '@playwright/test';

/**
 * Skips a journey that has to play or decode audio where the browser cannot.
 * Playwright's WebKit for Windows has no `AudioContext` and refuses every audio
 * file; on macOS and Linux it runs these journeys.
 */
export function skipWithoutAudio(browserName: string) {
  test.skip(browserName === 'webkit' && process.platform === 'win32', 'Playwright WebKit for Windows has no audio support.');
}
