import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** One silent MPEG-1 Layer III frame: 44.1 kHz mono at 128 kbps, 1152 samples. */
const FRAME_BYTES = 417;
const FRAME_SECONDS = 1152 / 44_100;

function silentMp3(seconds: number): Buffer {
  const frame = Buffer.alloc(FRAME_BYTES);
  frame.set([0xff, 0xfb, 0x90, 0xc4]);
  return Buffer.concat(Array.from({ length: Math.ceil(seconds / FRAME_SECONDS) }, () => frame));
}

/**
 * An OpenAI-compatible speech and chat provider on this machine. The app and
 * its worker call it as they would a real one, so generation, playback and
 * export are real; only the voice is silent and its length is known.
 */
export async function startSpeechServer({ secondsFor, translate }: {
  secondsFor: (text: string) => number;
  translate: (text: string) => string;
}) {
  const spoken: string[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      if (request.method === 'POST' && request.url === '/v1/audio/speech') {
        const { input } = JSON.parse(Buffer.concat(chunks).toString()) as { input: string };
        spoken.push(input);
        response.writeHead(200, { 'content-type': 'audio/mpeg' });
        response.end(silentMp3(secondsFor(input)));
        return;
      }
      if (request.method === 'POST' && request.url === '/v1/chat/completions') {
        const { messages } = JSON.parse(Buffer.concat(chunks).toString()) as { messages: Array<{ content: string }> };
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ choices: [{ message: { content: translate(messages.at(-1)!.content) } }] }));
        return;
      }
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end('{}');
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    /** Every text sent for speech, in order. */
    spoken,
    stop: () => new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
