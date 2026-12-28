import { NextRequest, NextResponse } from 'next/server';
import { requireAuthContext } from '@/lib/server/auth/auth';
import { readApiJson } from '@/lib/server/api/body';
import { apiCatchResponse, apiErrorResponse } from '@/lib/server/api/responses';
import { isValidDocumentId } from '@/lib/server/documents/blobstore';
import { cancelTranslatedCopy, languageEditionsStatus, startTranslatedCopy } from '@/lib/server/documents/language-editions';
import { createRequestLogger } from '@/lib/server/logger';
import { isEditionLanguage, type LanguageEditionsStatus } from '@/lib/shared/language-editions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * This book in English, French and Arabic: the documents of its language
 * group and the translated copies being made. POST starts a copy, DELETE
 * stops one. Copies are made by the worker's `document_translation` operation.
 */
async function handle(
  request: NextRequest,
  context: Context,
  run: (owner: { userId: string }, documentId: string) => Promise<LanguageEditionsStatus | Response>,
): Promise<Response> {
  const { logger } = createRequestLogger({ route: '/api/documents/[id]/translations', request });
  try {
    const auth = await requireAuthContext(request);
    if (auth instanceof Response) return auth;
    const documentId = (await context.params).id.trim().toLowerCase();
    if (!isValidDocumentId(documentId)) return apiErrorResponse(400, 'REQUEST_INVALID', 'Invalid document id.');
    const result = await run({ userId: auth.userId! }, documentId);
    if (result instanceof Response) return result;
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiCatchResponse(error, {
      logger,
      event: 'documents.translations.failed',
      msg: 'Translated copies request failed',
      normalize: { code: 'DOCUMENT_TRANSLATIONS_FAILED', errorClass: 'unknown' },
    });
  }
}

export function GET(request: NextRequest, context: Context) {
  return handle(request, context, languageEditionsStatus);
}

export function POST(request: NextRequest, context: Context) {
  return handle(request, context, async (owner, documentId) => {
    const body = await readApiJson(request, 4_096);
    if (!isEditionLanguage(body.language)) return apiErrorResponse(400, 'REQUEST_INVALID', 'language must be en, fr or ar.');
    return startTranslatedCopy(owner, documentId, body.language);
  });
}

export function DELETE(request: NextRequest, context: Context) {
  return handle(request, context, async (owner, documentId) => {
    const language = request.nextUrl.searchParams.get('language');
    if (!isEditionLanguage(language)) return apiErrorResponse(400, 'REQUEST_INVALID', 'language must be en, fr or ar.');
    return cancelTranslatedCopy(owner, documentId, language);
  });
}
