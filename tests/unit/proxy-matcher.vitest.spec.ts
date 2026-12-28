import { describe, expect, test } from 'vitest';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server.js';
import { NextRequest } from 'next/server';

import { config, proxy } from '../../src/proxy';

describe('proxy matcher', () => {
  test('leaves the authenticated raw blob upload outside proxy body buffering', () => {
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: 'http://localhost/api/v1/uploads/upload-token/file',
    })).toBe(false);
  });

  test('continues matching upload support routes and normal application requests', () => {
    for (const url of [
      'http://localhost/api/v1/documents',
      'http://localhost/api/v1/uploads/upload-token/events',
      'http://localhost/app',
    ]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
    }
  });

  test('sends signed-out visitors from session pages to sign-in, keeping reader links', () => {
    const location = (pathname: string, cookie?: string) => proxy(new NextRequest(`http://localhost${pathname}`, {
      headers: cookie ? { cookie } : {},
    })).headers.get('location');

    expect(location('/app')).toBe('http://localhost/signin');
    expect(location('/app/settings')).toBe('http://localhost/signin');
    expect(location('/pdf/abc')).toBe('http://localhost/signin?returnTo=%2Fpdf%2Fabc');
    expect(location('/epub/abc')).toBe('http://localhost/signin?returnTo=%2Fepub%2Fabc');
    expect(location('/html/abc')).toBe('http://localhost/signin?returnTo=%2Fhtml%2Fabc');
    for (const pathname of ['/audiobooks/abc/def', '/oauth/device', '/signin', '/api/v1/me', '/applications.png', '/logo.svg']) {
      expect(location(pathname)).toBeNull();
    }
    expect(location('/app', 'better-auth.session_token=stale')).toBeNull();
    expect(location('/pdf/abc', '__Secure-better-auth.session_token=stale')).toBeNull();
  });

  test('passes compute callbacks through to their bearer-token routes', () => {
    for (const path of [
      '/api/internal/compute/tts-credentials',
      '/api/internal/compute/limits/policy',
      '/api/internal/compute/limits/consume',
      '/api/internal/compute/limits/complete',
    ]) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { method: 'POST' }));
      expect(response.headers.get('x-middleware-next')).toBe('1');
    }
  });
});
