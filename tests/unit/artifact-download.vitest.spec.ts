import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';

const storage = vi.hoisted(() => ({ client: null as unknown as S3Client }));
vi.mock('@/lib/server/storage/s3', () => ({
  getS3Config: () => ({ bucket: 'books' }),
  getS3InternalClient: () => storage.client,
}));

import { sendStorageArtifact } from '@/lib/server/storage/artifact-download';

const CHUNK = 256 * 1024;
const CHUNKS = 400; // 100 MB
const artifact = { objectKey: 'exports/book.m4b', contentType: 'audio/mp4', dispositionFilename: 'My "book".m4b' };

// A real storage server and client: only they show whether bytes pile up.
let server: Server;
let sent = 0;
let dropped = 0;
let breakAfter = Infinity;

beforeAll(async () => {
  server = createServer((_request, response) => {
    response.on('close', () => { if (!response.writableFinished) dropped++; });
    response.writeHead(200, { 'Content-Length': CHUNK * CHUNKS });
    let index = 0;
    const file = new Readable({
      highWaterMark: CHUNK,
      read() {
        if (index === breakAfter) { response.destroy(); return; }
        if (index === CHUNKS) { this.push(null); return; }
        sent += CHUNK;
        this.push(Buffer.alloc(CHUNK, index++ % 251));
      },
    });
    file.pipe(response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  storage.client = new S3Client({
    region: 'us-east-1', endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    forcePathStyle: true, credentials: { accessKeyId: 'test', secretAccessKey: 'test' }, maxAttempts: 1,
  });
});
afterAll(() => {
  storage.client.destroy();
  server.closeAllConnections();
  server.close();
});
beforeEach(() => { sent = 0; dropped = 0; breakAfter = Infinity; });

const request = (init?: RequestInit) => new Request('http://localhost/api/v1/documents/id/audiobooks/files/file', init);
const settled = () => new Promise((resolve) => setTimeout(resolve, 300));

test('a download reads storage only as fast as the reader takes it, and arrives whole', async () => {
  const response = await sendStorageArtifact(request(), artifact);
  expect(response.headers.get('Content-Type')).toBe('audio/mp4');
  expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="My _book_.m4b"');

  // Nobody has read anything yet, so all but the socket buffers must still be in storage.
  await settled();
  expect(sent).toBeLessThan((CHUNK * CHUNKS) / 4);

  let received = 0;
  let intact = true;
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    if (bytes[0] !== Math.floor(received / CHUNK) % 251) intact = false;
    received += bytes.byteLength;
  }
  expect(received).toBe(CHUNK * CHUNKS);
  expect(intact).toBe(true);
});

test('closing the download early stops reading from storage', async () => {
  const response = await sendStorageArtifact(request(), artifact);
  const reader = response.body!.getReader();
  await reader.read();
  await reader.cancel();
  await vi.waitFor(() => expect(dropped).toBe(1));
  expect(sent).toBeLessThan(CHUNK * CHUNKS);
});

test('a storage failure part-way fails the download instead of ending it early', async () => {
  breakAfter = 40;
  const response = await sendStorageArtifact(request(), artifact);
  await expect(response.arrayBuffer()).rejects.toThrow();
});

test('a HEAD request releases the storage connection without a body', async () => {
  const response = await sendStorageArtifact(request({ method: 'HEAD' }), artifact);
  expect(response.body).toBeNull();
  await vi.waitFor(() => expect(dropped).toBe(1));
});
