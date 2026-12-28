import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  requireAuthContext: vi.fn(),
  preferences: vi.fn(),
  translateBuiltin: vi.fn(),
  consumeComputeUsage: vi.fn(),
  unavailable: vi.fn(() => false),
}));

vi.mock('@/lib/server/auth/auth', () => ({ requireAuthContext: mocks.requireAuthContext }));
vi.mock('@openreader/database', () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.preferences }) }) }) },
}));
vi.mock('@/lib/server/compute-worker/client', () => ({
  getComputeWorkerClient: () => ({ translateBuiltin: mocks.translateBuiltin }),
  isComputeWorkerUnavailableError: mocks.unavailable,
}));
vi.mock('@/lib/server/compute-limits/usage', () => ({ consumeComputeUsage: mocks.consumeComputeUsage }));

import { POST } from '../../src/app/api/translate/route';

const translate = (body: unknown) => POST(new NextRequest('http://localhost:3003/api/translate', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}));

describe('/api/translate with the built-in translator', () => {
  beforeEach(() => {
    mocks.requireAuthContext.mockReset().mockResolvedValue({ userId: 'owner', user: { isAdmin: false } });
    mocks.preferences.mockReset().mockResolvedValue([]);
    mocks.translateBuiltin.mockReset();
    mocks.consumeComputeUsage.mockReset();
    mocks.unavailable.mockReset().mockReturnValue(false);
  });

  test('translates with no model chosen, needs no administrator and charges nothing', async () => {
    mocks.translateBuiltin.mockResolvedValue({ ok: true, translation: ' The weather is nice. ' });
    const response = await translate({ text: 'Il fait beau.', source: 'fr', target: 'en' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ translation: 'The weather is nice.' });
    expect(mocks.translateBuiltin).toHaveBeenCalledWith(
      { text: 'Il fait beau.', translator: 'opus-mt', source: 'fr', target: 'en' },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mocks.consumeComputeUsage).not.toHaveBeenCalled();
  });

  test('uses the offline translator the owner chose', async () => {
    mocks.preferences.mockResolvedValue([{ dataJson: JSON.stringify({ translationModel: { placement: 'builtin', offline: 'nllb-200' } }) }]);
    mocks.translateBuiltin.mockResolvedValue({ ok: true, translation: 'مرحبا.' });
    expect((await translate({ text: 'Bonjour.', source: 'fr', target: 'ar' })).status).toBe(200);
    expect(mocks.translateBuiltin).toHaveBeenCalledWith(expect.objectContaining({ translator: 'nllb-200' }), expect.anything());
  });

  test('passes on a first download with its progress, and names an unreachable worker', async () => {
    mocks.preferences.mockResolvedValue([{ dataJson: JSON.stringify({ translationModel: { placement: 'builtin' } }) }]);
    mocks.translateBuiltin.mockResolvedValue({ ok: false, downloading: { downloadedBytes: 5, totalBytes: 10 } });
    const downloading = await translate({ text: 'Hello.', source: 'en', target: 'ar' });
    expect(downloading.status).toBe(503);
    expect(await downloading.json()).toEqual({
      error: 'Downloading the translator…', code: 'TRANSLATOR_DOWNLOADING', downloadedBytes: 5, totalBytes: 10,
    });

    mocks.translateBuiltin.mockRejectedValue(new TypeError('fetch failed'));
    mocks.unavailable.mockReturnValue(true);
    expect((await translate({ text: 'Hello.', source: 'en', target: 'ar' })).status).toBe(502);
    expect((await translate({ text: 'Hello.', source: 'en', target: 'en' })).status).toBe(400);
  });
});
