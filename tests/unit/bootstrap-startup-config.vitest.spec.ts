import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

import {
  evaluateStartupConfig,
  formatConfigProblems,
} from '../../packages/bootstrap/src/preflight.mjs';
import {
  applyEmbeddedPlaybackSecret,
  deriveEmbeddedPlaybackSecret,
  embeddedServiceEnv,
} from '../../packages/bootstrap/src/runtime-secrets.mjs';

const validEnv = { AUTH_SECRET: 'a-private-auth-secret', BASE_URL: 'http://localhost:3003' };
const messages = (entries: Array<{ message: string }>) => entries.map((entry) => entry.message);

describe('embedded playback secret', () => {
  test('is stable and domain separated from AUTH_SECRET', () => {
    const first = deriveEmbeddedPlaybackSecret('auth-secret');
    expect(deriveEmbeddedPlaybackSecret('auth-secret')).toBe(first);
    expect(deriveEmbeddedPlaybackSecret(' auth-secret ')).toBe(first);
    expect(first).not.toContain('auth-secret');
    expect(deriveEmbeddedPlaybackSecret('other-secret')).not.toBe(first);
  });

  test('fills a missing value from AUTH_SECRET', () => {
    const env: Record<string, string | undefined> = { AUTH_SECRET: 'auth-secret' };
    expect(applyEmbeddedPlaybackSecret(env)).toBe(true);
    expect(env.TTS_PLAYBACK_TOKEN_SECRET).toBe(deriveEmbeddedPlaybackSecret('auth-secret'));
  });

  test('never overrides an explicit value so existing caches keep their identity', () => {
    const env: Record<string, string | undefined> = {
      AUTH_SECRET: 'auth-secret',
      TTS_PLAYBACK_TOKEN_SECRET: 'operator-chosen',
    };
    expect(applyEmbeddedPlaybackSecret(env)).toBe(false);
    expect(env.TTS_PLAYBACK_TOKEN_SECRET).toBe('operator-chosen');
  });

  test('treats a blank value as unset and does nothing without AUTH_SECRET', () => {
    const blank: Record<string, string | undefined> = { AUTH_SECRET: 'auth-secret', TTS_PLAYBACK_TOKEN_SECRET: '  ' };
    expect(applyEmbeddedPlaybackSecret(blank)).toBe(true);
    const noAuth: Record<string, string | undefined> = {};
    expect(applyEmbeddedPlaybackSecret(noAuth)).toBe(false);
    expect(noAuth.TTS_PLAYBACK_TOKEN_SECRET).toBeUndefined();
  });
});

describe('embedded service environment', () => {
  test('never forwards app-only settings to embedded services', () => {
    const env = {
      AUTH_SECRET: 'a',
      DESKTOP_LAUNCH_TOKEN: 'shell-secret',
      POSTGRES_URL: 'postgres://app',
      SQLITE_DB_PATH: '/data/app.db',
      COMPUTE_WORKER_TOKEN: 'w',
    };
    const serviceEnv = embeddedServiceEnv(env, { PORT: '8081' });
    expect(serviceEnv).not.toHaveProperty('DESKTOP_LAUNCH_TOKEN');
    for (const name of ['AUTH_SECRET', 'POSTGRES_URL', 'SQLITE_DB_PATH']) {
      expect(serviceEnv).not.toHaveProperty(name);
    }
    expect(serviceEnv).toMatchObject({ COMPUTE_WORKER_TOKEN: 'w', PORT: '8081' });
    expect(embeddedServiceEnv(env, { DESKTOP_LAUNCH_TOKEN: 'override' })).not.toHaveProperty('DESKTOP_LAUNCH_TOKEN');
    expect(env.DESKTOP_LAUNCH_TOKEN).toBe('shell-secret');
    expect(env.AUTH_SECRET).toBe('a');
  });

  test('builds every embedded child environment through the filter', () => {
    const cli = readFileSync(path.join(process.cwd(), 'packages/bootstrap/src/cli.mjs'), 'utf8');
    for (const child of ["spawn('weed'", "'nats-server',", 'workerLaunch.cmd,']) {
      const start = cli.indexOf(child);
      expect(start, child).toBeGreaterThan(-1);
      expect(cli.slice(start, start + 400), child).not.toMatch(/env: runtimeEnv\b/);
    }
    expect(cli).toContain('const workerEnv = embeddedServiceEnv(runtimeEnv, {');
    expect(cli.match(/embeddedServiceEnv\(runtimeEnv/g)).toHaveLength(3);
  });
});

describe('startup configuration preflight', () => {
  test('refuses a desktop launch token too short to protect the owner session', () => {
    expect(messages(evaluateStartupConfig({ ...validEnv, DESKTOP_LAUNCH_TOKEN: 'short' }).errors))
      .toEqual([expect.stringContaining('DESKTOP_LAUNCH_TOKEN is too short')]);
    expect(evaluateStartupConfig({ ...validEnv, DESKTOP_LAUNCH_TOKEN: 'x'.repeat(43) }).errors).toEqual([]);
  });

  test('accepts a minimal configuration', () => {
    expect(evaluateStartupConfig(validEnv)).toEqual({ errors: [] });
  });

  test('reports every blocking problem in one pass', () => {
    const result = evaluateStartupConfig({}, { hasNatsBinary: false, hasWeedBinary: false });
    expect(messages(result.errors)).toEqual([
      'AUTH_SECRET is not set.',
      'BASE_URL is not set.',
      expect.stringContaining('`weed` (SeaweedFS) was not found'),
      expect.stringContaining('`nats-server` was not found'),
    ]);
    const text = formatConfigProblems(result);
    expect(text).toContain('these are fixed');
    expect(text).toContain('openssl rand -base64 32');
    expect(text).toContain('desktop/runtime-binaries.json');
  });

  test('rejects an invalid BASE_URL', () => {
    expect(messages(evaluateStartupConfig({ ...validEnv, BASE_URL: 'localhost:3003' }).errors))
      .toEqual([expect.stringContaining('BASE_URL is not a valid http(s) URL')]);
  });

  test('requires the weed and nats-server binaries', () => {
    expect(messages(evaluateStartupConfig(validEnv, { hasWeedBinary: false }).errors))
      .toEqual([expect.stringContaining('weed')]);
    expect(messages(evaluateStartupConfig(validEnv, { hasNatsBinary: false }).errors))
      .toEqual([expect.stringContaining('nats-server')]);
  });
});
