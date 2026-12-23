import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { vi } from 'vitest';
import { runMigrations } from '@openreader/database/migrate';
import { closeAppDatabase } from './close-app-database';

const ORIGIN = 'http://localhost:3003';

export type Account = { id: string; cookie: string };

/**
 * A migrated database of its own and real Better Auth sessions, for route tests
 * that mock nothing. Import the routes under test after this resolves: it
 * resets modules so they open this database.
 */
export async function startSessionApp() {
  const directory = mkdtempSync(join(tmpdir(), 'openreader-session-app-'));
  const databasePath = join(directory, 'app.db');
  const originalEnv = Object.fromEntries(
    ['SQLITE_DB_PATH', 'POSTGRES_URL', 'DISABLE_AUTH_RATE_LIMIT', 'BASE_URL'].map((name) => [name, process.env[name]]),
  );
  process.env.SQLITE_DB_PATH = databasePath;
  delete process.env.POSTGRES_URL;
  process.env.DISABLE_AUTH_RATE_LIMIT = 'true';
  process.env.BASE_URL = ORIGIN;
  await runMigrations({ cwd: directory, env: { ...process.env, SQLITE_DB_PATH: databasePath, POSTGRES_URL: '' } });
  vi.resetModules();
  const { setRuntimeConfigKey } = await import('@/lib/server/admin/settings');
  await setRuntimeConfigKey('allowAnonymousSessions', true);
  await setRuntimeConfigKey('signupPolicy', 'open');
  const auth = await (await import('@/lib/server/auth/auth')).getAuth();

  const signIn = async (path: string, body: unknown): Promise<Account> => {
    const response = await auth.handler(new Request(`${ORIGIN}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(body),
    }));
    const cookie = /better-auth\.session_token=[^;]+/.exec(response.headers.get('set-cookie') ?? '')?.[0];
    if (!response.ok || !cookie) throw new Error(`${path} answered ${response.status}`);
    return { id: (await response.json()).user.id, cookie };
  };

  return {
    account: (name: string) => signIn('sign-up/email', { name, email: `${name}@example.test`, password: `${name}-password-1` }),
    guest: () => signIn('sign-in/anonymous', {}),
    request: (path: string, method: string, account: Account | null, body?: unknown) => new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(account ? { cookie: account.cookie } : {}) },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
    /** A connection of the test's own, to arrange or read rows. */
    withDatabase: <T>(run: (database: Database.Database) => T): T => {
      const database = new Database(databasePath);
      try { return run(database); } finally { database.close(); }
    },
    stop: async () => {
      await closeAppDatabase();
      for (const [name, value] of Object.entries(originalEnv)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
