import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, test } from 'vitest';

const root = process.cwd();
const source = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

describe('shared runtime configuration boundary', () => {
  test('points every process at the embedded SeaweedFS through S3_INTERNAL_ENDPOINT', () => {
    const bootstrap = source('packages/bootstrap/src/cli.mjs');
    expect(bootstrap).toContain('runtimeEnv.S3_INTERNAL_ENDPOINT = `http://127.0.0.1:${runtimeEnv.WEED_MINI_PORT}`;');
    expect(source('src/lib/server/storage/s3.ts')).toContain('process.env.S3_INTERNAL_ENDPOINT');
    expect(source('packages/compute-worker/src/infrastructure/storage.ts')).toContain("requireEnv('S3_INTERNAL_ENDPOINT')");
  });

  test('keeps compute-limit policy details out of the browser runtime config', () => {
    const layout = source('src/app/layout.tsx');
    const serverRuntime = source('src/lib/server/runtime-config.ts');
    const clientRuntime = source('src/contexts/RuntimeConfigContext.tsx');

    expect(layout).toContain('publicRuntimeConfig(runtimeConfig)');
    expect(serverRuntime).toContain("Omit<ResolvedRuntimeConfig, 'computeLimitPolicies'>");
    expect(clientRuntime).not.toContain('computeLimitPolicies');
  });

  test('keeps .env.example, the Playwright workflow and the broker URL on the local stack', () => {
    const rootExample = source('.env.example');
    const playwrightWorkflow = source('.github/workflows/playwright.yml');

    expect(rootExample).not.toContain('IMPORT_LIBRARY_DIR=');
    expect(rootExample).not.toContain('S3_ENDPOINT=');
    expect(rootExample).not.toContain('COMPUTE_WORKER_URL');
    expect(rootExample).toContain('TTS_PLAYBACK_TOKEN_SECRET=');
    expect(playwrightWorkflow).toContain('TTS_PLAYBACK_TOKEN_SECRET:');
    expect(playwrightWorkflow).toContain('desktop/runtime-binaries.json');
    expect(playwrightWorkflow).not.toContain('docker');

    const bootstrap = source('packages/bootstrap/src/cli.mjs');
    // The embedded worker reaches the app's broker on loopback at the app's PORT
    // (3003 when unset, as with `next start -p 3003`).
    expect(bootstrap).toContain("return `http://127.0.0.1:${withDefault(env.PORT, '3003')}/api/internal/compute/tts-credentials`;");
  });
});
