import { NextRequest, NextResponse } from 'next/server';
import { authenticateCredentialBrokerRequest } from '@/lib/server/compute-worker/credential-broker-auth';
import { readBrokerJson } from '@/lib/server/api/body';
import { parseTranslatedCopyRegistration, registerTranslatedCopy } from '@/lib/server/documents/translated-copies';
import { apiCatchResponse } from '@/lib/server/api/responses';
import { createRequestLogger } from '@/lib/server/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The worker's `document_translation` operation hands its finished copy to the
 * app here (boundary 4), which owns documents and preferences. The worker only
 * names a file it wrote under its translation prefix.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const { logger } = createRequestLogger({ route: '/api/internal/compute/translations', request });
  const auth = authenticateCredentialBrokerRequest(request.headers.get('authorization'));
  if (auth !== 'authorized') return NextResponse.json({ error: 'Translation broker unavailable' }, { status: auth === 'unconfigured' ? 503 : 401 });
  const registration = parseTranslatedCopyRegistration(await readBrokerJson(request));
  if (!registration) return NextResponse.json({ error: 'Invalid translated copy' }, { status: 400 });
  try {
    const stored = await registerTranslatedCopy(registration);
    return NextResponse.json({ documentId: stored.id }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiCatchResponse(error, {
      logger,
      event: 'translations.copy.register_failed',
      msg: 'Could not add the translated copy',
      normalize: { code: 'TRANSLATED_COPY_REGISTER_FAILED', errorClass: 'db' },
    });
  }
}
