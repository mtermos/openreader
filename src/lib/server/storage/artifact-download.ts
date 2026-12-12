import { GetObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { getS3Config, getS3InternalClient } from '@/lib/server/storage/s3';

export function cleanDispositionFilename(filename: string): string {
  return filename.replace(/[\r\n"\\]/g, '_');
}

/**
 * Deliver an authorized storage artifact as same-origin bytes. Callers must
 * have already authenticated the user and resolved artifact ownership.
 */
export async function sendStorageArtifact(input: {
  objectKey: string;
  contentType: string;
  dispositionFilename?: string;
}): Promise<NextResponse> {
  const cfg = getS3Config();
  const disposition = input.dispositionFilename === undefined
    ? undefined
    : `attachment; filename="${cleanDispositionFilename(input.dispositionFilename)}"`;

  const object = await getS3InternalClient().send(new GetObjectCommand({ Bucket: cfg.bucket, Key: input.objectKey }));
  const bytes = await object.Body?.transformToByteArray();
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      'Content-Type': input.contentType,
      ...(disposition ? { 'Content-Disposition': disposition } : {}),
      'Cache-Control': 'private, no-store',
    },
  });
}
