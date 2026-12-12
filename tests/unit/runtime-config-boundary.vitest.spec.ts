import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, test } from 'vitest';

const root = process.cwd();
const source = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

const documentedEnvironmentVariables = [
  'API_BASE',
  'API_KEY',
  'API_MODEL_NAME',
  'AUTH_SECRET',
  'AUTH_TRUSTED_ORIGINS',
  'BASE_URL',
  'COMPUTE_EVENTS_STREAM_MAX_BYTES',
  'COMPUTE_CREDENTIAL_BROKER_TIMEOUT_MS',
  'COMPUTE_CREDENTIAL_BROKER_URL',
  'COMPUTE_JOB_STATES_MAX_BYTES',
  'COMPUTE_JOBS_STREAM_MAX_BYTES',
  'COMPUTE_LOG_LEVEL',
  'COMPUTE_OP_STALE_MS',
  'COMPUTE_PDF_JOB_ATTEMPTS',
  'COMPUTE_PDF_TIMEOUT_MS',
  'COMPUTE_PREWARM_MODELS',
  'COMPUTE_TTS_PLAYBACK_SEGMENT_TIMEOUT_MS',
  'COMPUTE_WHISPER_TIMEOUT_MS',
  'DESKTOP_LAUNCH_TOKEN',
  'DISABLE_AUTH_RATE_LIMIT',
  'EMBEDDED_COMPUTE_WORKER_PORT',
  'EMBEDDED_NATS_MONITOR_PORT',
  'EMBEDDED_NATS_PORT',
  'EMBEDDED_NATS_STORE_DIR',
  'FFMPEG_BIN',
  'IMPORT_LIBRARY_DIRS',
  'LOG_FORMAT',
  'LOG_LEVEL',
  'PDF_LAYOUT_MODEL_BASE_URL',
  'PORT',
  'POSTGRES_URL',
  'RUNTIME_SEED_JSON',
  'RUNTIME_SEED_JSON_PATH',
  'RUN_DRIZZLE_MIGRATIONS',
  'S3_ACCESS_KEY_ID',
  'S3_BUCKET',
  'S3_PREFIX',
  'S3_REGION',
  'S3_SECRET_ACCESS_KEY',
  'SQLITE_DB_PATH',
  'TTS_PLAYBACK_TOKEN_SECRET',
  'WEED_MINI_DIR',
  'WEED_MINI_PORT',
  'WEED_MINI_WAIT_SEC',
  'WEED_S3_SSE_KEK',
  'WHISPER_MODEL_BASE_URL',
] as const;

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

  test('keeps the active environment inventory canonical', () => {
    const reference = source('docs-site/content/docs/(self-host)/reference/environment-variables.mdx');
    const rootExample = source('.env.example');
    const playwrightWorkflow = source('.github/workflows/playwright.yml');

    for (const variable of documentedEnvironmentVariables) {
      expect(reference, `${variable} is missing from the environment reference`).toContain(`\`${variable}\``);
    }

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
