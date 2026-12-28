import { GetObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { getS3Config, getS3InternalClient } from '@/lib/server/storage/s3';

export function cleanDispositionFilename(filename: string): string {
  return filename.replace(/[\r\n"\\]/g, '_');
}

/**
 * Stream an authorized storage artifact as same-origin bytes, so a long
 * audiobook is never held in memory. Callers must have already authenticated
 * the user and resolved artifact ownership.
 */
export async function sendStorageArtifact(request: Request, input: {
  objectKey: string;
  contentType: string;
  dispositionFilename?: string;
}): Promise<NextResponse> {
  const cfg = getS3Config();
  const disposition = input.dispositionFilename === undefined
    ? undefined
    : `attachment; filename="${cleanDispositionFilename(input.dispositionFilename)}"`;

  const object = await getS3InternalClient().send(new GetObjectCommand({ Bucket: cfg.bucket, Key: input.objectKey }), {
    abortSignal: request.signal,
  });
  if (!object.Body) throw new Error('Object storage returned no body');
  const body = object.Body.transformToWebStream();
  // Next answers HEAD through GET and never reads the body, which would hold
  // the storage connection open.
  if (request.method === 'HEAD') await body.cancel();
  return new NextResponse(request.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': input.contentType,
      ...(disposition ? { 'Content-Disposition': disposition } : {}),
      'Cache-Control': 'private, no-store',
    },
  });
}
