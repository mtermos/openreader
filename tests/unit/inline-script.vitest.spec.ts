import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseHTML } from 'linkedom';
import { describe, expect, test, vi } from 'vitest';
import { InlineScript } from '@/components/InlineScript';

const source = 'window.__BOOT__=1';

describe('InlineScript', () => {
  test('emits an executable script while rendering on the server', () => {
    expect(typeof window).toBe('undefined');
    const html = renderToStaticMarkup(createElement(InlineScript, { html: source }));
    expect(html).toContain('type="text/javascript"');
    expect(html).toContain(source);
  });

  test('emits an inert script while rendering on the client', async () => {
    const { window, document } = parseHTML('<html><body><div id="root"></div></body></html>');
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const root: Root = createRoot(document.getElementById('root') as unknown as HTMLElement);
    try {
      await act(async () => {
        root.render(createElement(InlineScript, { html: source }));
      });
      const script = document.querySelector('script');
      expect(script?.getAttribute('type')).toBe('text/plain');
      expect(script?.textContent).toBe(source);
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});
