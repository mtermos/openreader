/** The extension ships as assets on this repository's GitHub releases. */
export const BROWSER_EXTENSION_RELEASES_URL = 'https://github.com/richardr1126/openreader/releases';

export function supportedExtensionBrowser(userAgent: string, touchPoints: number) {
  if (/Android|iPhone|iPad|iPod|Mobile/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return null;
  if (/Chrome\//.test(userAgent) && !/Edg\/|OPR\//.test(userAgent)) return 'chrome';
  if (/Macintosh/.test(userAgent) && /Version\/[\d.]+.*Safari\//.test(userAgent)) return 'safari';
  return null;
}
