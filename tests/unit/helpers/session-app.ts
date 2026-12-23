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
 * A migrated database of its own and the owner's real Better Auth session, for
 * route tests that mock nothing. Import the routes under test after this
 * resolves: it resets modules so they open this database.
 */
export async function startSessionApp() {
  const directory = mkdtempSync(join(tmpdir(), 'openreader-session-app-'));
  const databasePath = join(directory, 'app.db');
  const originalEnv = Object.fromEntries(
    ['SQLITE_DB_PATH', 'DISABLE_AUTH_RATE_LIMIT', 'BASE_URL'].map((name) => [name, process.env[name]]),
  );
  process.env.SQLITE_DB_PATH = databasePath;
  process.env.DISABLE_AUTH_RATE_LIMIT = 'true';
  process.env.BASE_URL = ORIGIN;
  await runMigrations({ cwd: directory, env: { ...process.env, SQLITE_DB_PATH: databasePath } });
  vi.resetModules();
  const auth = await (await import('@/lib/server/auth/auth')).getAuth();

  /** A connection of the test's own, to arrange or read rows. */
  const withDatabase = <T>(run: (database: Database.Database) => T): T => {
    const database = new Database(databasePath);
    try { return run(database); } finally { database.close(); }
  };

  return {
    /** Signs the owner in the way a browser on this computer is. */
    owner: async (): Promise<Account> => {
      const response = await auth.handler(new Request(`${ORIGIN}/api/auth/local/session`, { headers: { host: 'localhost:3003' } }));
      const cookie = /better-auth\.session_token=[^;]+/.exec(response.headers.get('set-cookie') ?? '')?.[0];
      if (!cookie) throw new Error(`The local session answered ${response.status}`);
      const { id } = withDatabase((database) => database.prepare("select id from user where id != 'unclaimed'").get()) as { id: string };
      return { id, cookie };
    },
    request: (path: string, method: string, account: Account | null, body?: unknown) => new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(account ? { cookie: account.cookie } : {}) },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
    withDatabase,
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
