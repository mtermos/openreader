import { NextRequest, NextResponse } from 'next/server';
import { requireAuthContext } from '@/lib/server/auth/auth';
import { apiCatchResponse, apiErrorResponse } from '@/lib/server/api/responses';
import { isValidDocumentId } from '@/lib/server/documents/blobstore';
import { translatedCopyText } from '@/lib/server/documents/language-editions';
import { createRequestLogger } from '@/lib/server/logger';
import { isEditionLanguage } from '@/lib/shared/language-editions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The text of this book's translated copy, one entry per paragraph, for the split reading view. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { logger } = createRequestLogger({ route: '/api/documents/[id]/translations/text', request });
  try {
    const auth = await requireAuthContext(request);
    if (auth instanceof Response) return auth;
    const documentId = (await context.params).id.trim().toLowerCase();
    if (!isValidDocumentId(documentId)) return apiErrorResponse(400, 'REQUEST_INVALID', 'Invalid document id.');
    const language = request.nextUrl.searchParams.get('language');
    if (!isEditionLanguage(language)) return apiErrorResponse(400, 'REQUEST_INVALID', 'language must be en, fr or ar.');
    const copy = await translatedCopyText({ userId: auth.userId! }, documentId, language);
    return NextResponse.json(copy, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiCatchResponse(error, {
      logger,
      event: 'documents.translations.text.failed',
      msg: 'Reading a translated copy failed',
      normalize: { code: 'DOCUMENT_TRANSLATION_TEXT_FAILED', errorClass: 'unknown' },
    });
  }
}
