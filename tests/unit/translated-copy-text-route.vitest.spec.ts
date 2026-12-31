import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), scope: vi.fn(), group: vi.fn(), plan: vi.fn() }));
vi.mock('@/lib/server/auth/auth', () => ({ requireAuthContext: mocks.auth }));
vi.mock('@/lib/server/tts/segments-auth', () => ({ resolveUserDocumentScope: mocks.scope }));
vi.mock('@/lib/server/documents/translated-copies', () => ({ currentEditionGroup: mocks.group }));
vi.mock('@/lib/server/documents/plan', () => ({ readDocumentPlan: mocks.plan }));

import { GET } from '@/app/api/documents/[id]/translations/text/route';
import { ApiRequestError } from '@/lib/server/api/responses';

const book = 'a'.repeat(64);
const copy = 'b'.repeat(64);
const paired = 'c'.repeat(64);
const request = (language = 'fr', id = book) => GET(
  new NextRequest(`http://localhost:3003/api/documents/${id}/translations/text?language=${language}`),
  { params: Promise.resolve({ id }) },
);
const segment = (ordinal: number, location: string, text: string) => ({ ordinal, text, locator: { readerType: 'html', location } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ userId: 'u1' });
  mocks.scope.mockImplementation(async (_owner: unknown, id: string) => ({ storageUserId: 'u1', documentName: id }));
  mocks.group.mockResolvedValue({
    group: {
      id: 'group-one',
      members: [
        { documentId: book, language: 'en', translatedFrom: null },
        { documentId: copy, language: 'fr', translatedFrom: book },
        { documentId: paired, language: 'ar', translatedFrom: null },
      ],
    },
    documents: new Map([[book, { language: 'en' }], [copy, { language: 'fr' }], [paired, { language: 'ar' }]]),
  });
  mocks.plan.mockResolvedValue({ segments: [segment(0, 'b1', 'Un.'), segment(1, 'b1', ' Deux. '), segment(2, 'b2', 'Trois.')] });
});

describe('the text of a translated copy', () => {
  test('is one entry per paragraph of the copy, private to the owner', async () => {
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ documentId: copy, paragraphs: ['Un. Deux.', 'Trois.'] });
    expect(mocks.plan).toHaveBeenCalledWith(expect.objectContaining({ mayGenerate: false }), copy);
  });

  test('a book paired by hand does not line up by paragraph, so it is not served', async () => {
    const response = await request('ar');
    expect(response.status).toBe(404);
    expect(mocks.plan).not.toHaveBeenCalled();
  });

  test('refuses another owner, a bad id and an unknown language before reading a plan', async () => {
    mocks.scope.mockResolvedValueOnce(null);
    expect((await request()).status).toBe(404);
    expect((await request('de')).status).toBe(400);
    expect((await request('fr', 'nope')).status).toBe(400);
    mocks.auth.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await request()).status).toBe(401);
    expect(mocks.plan).not.toHaveBeenCalled();
  });

  test('a copy still being prepared says so', async () => {
    mocks.plan.mockRejectedValueOnce(new ApiRequestError(409, 'DOCUMENT_PREPARING', 'Still being prepared.', 3_000));
    expect((await request()).status).toBe(409);
  });
});
