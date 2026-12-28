import { NextRequest, NextResponse } from 'next/server';
import { ensureDocumentPreview } from '@/lib/server/documents/previews';
import { validatePreviewRequest } from '../utils';
import { errorResponse } from '@/lib/server/errors/next-response';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const validation = await validatePreviewRequest(req);
    if (validation.errorResponse) return validation.errorResponse;
    const { doc } = validation;
    const preview = await ensureDocumentPreview(
      {
        id: doc.id,
        userId: doc.userId,
        type: doc.type,
        lastModified: Number(doc.lastModified),
      },
      null,
    );

    if (preview.state !== 'ready') {
      return NextResponse.json(
        {
          status: preview.status,
          opId: preview.opId,
        },
        {
          status: 202,
          headers: { 'Cache-Control': 'no-store' },
        },
      );
    }

    return NextResponse.json(
      {
        status: 'ready',
        previewVersion: preview.eTag || String(doc.lastModified),
      },
      {
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (error) {
    return errorResponse(error, {
      apiErrorMessage: 'Failed to ensure document preview',
      normalize: { code: 'DOCUMENTS_PREVIEW_ENSURE_FAILED', errorClass: 'storage' },
    });
  }
}
