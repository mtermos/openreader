import { NextRequest } from 'next/server';
import { requireAuthContext } from '@/lib/server/auth/auth';
import { apiCatchResponse, apiErrorResponse } from '@/lib/server/api/responses';
import { operationEventTicketResponse } from '@/lib/server/compute-worker/operation-event-ticket';
import { isValidDocumentId } from '@/lib/server/documents/blobstore';
import { authorizeTranslationOperation } from '@/lib/server/documents/language-editions';
import { createRequestLogger } from '@/lib/server/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A ticket for one translated copy's progress, read directly from the worker. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { logger } = createRequestLogger({ route: '/api/documents/[id]/translations/event-ticket', request });
  try {
    const auth = await requireAuthContext(request);
    if (auth instanceof Response) return auth;
    const documentId = (await context.params).id.trim().toLowerCase();
    const opId = request.nextUrl.searchParams.get('opId')?.trim() ?? '';
    if (!isValidDocumentId(documentId) || !opId) return apiErrorResponse(400, 'REQUEST_INVALID', 'A document and opId are required.');
    if (!await authorizeTranslationOperation({ userId: auth.userId! }, documentId, opId)) {
      return apiErrorResponse(404, 'OPERATION_NOT_FOUND', 'Translation not found.');
    }
    return operationEventTicketResponse(opId);
  } catch (error) {
    return apiCatchResponse(error, {
      logger,
      event: 'documents.translations.ticket_failed',
      msg: 'Could not follow the translation',
      normalize: { code: 'DOCUMENT_TRANSLATION_TICKET_FAILED', errorClass: 'unknown' },
    });
  }
}
