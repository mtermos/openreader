import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as auth from '@openreader/database/schema-auth-sqlite';
import { eq } from 'drizzle-orm';

const holder = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof drizzle>, sqlite: null as Database.Database | null }));
vi.mock('@openreader/database', async () => {
  const [{ default: Database }, { drizzle }] = await Promise.all([import('better-sqlite3'), import('drizzle-orm/better-sqlite3')]);
  holder.sqlite = new Database(':memory:');
  holder.db = drizzle(holder.sqlite);
  return { db: holder.db };
});
vi.mock('@openreader/database/run-in-transaction', () => ({
  runInDbTransaction: async (fn: (conn: unknown) => Promise<unknown>) => fn(holder.db),
}));
vi.mock('@/lib/server/user/data-cleanup', () => ({ deleteUserDatabaseData: vi.fn() }));

import { claimUserDeletionBatch } from '@/lib/server/admin/users';

let sqlite: Database.Database;
beforeEach(() => {
  sqlite = holder.sqlite!;
  sqlite.exec(`CREATE TABLE user (
    id text PRIMARY KEY, name text NOT NULL, email text NOT NULL, email_verified integer DEFAULT 0,
    image text, created_at integer NOT NULL, updated_at integer NOT NULL, is_anonymous integer,
    is_admin integer NOT NULL DEFAULT 0, admin_source text DEFAULT 'none', access_status text DEFAULT 'active',
    deletion_requested_at integer
  ); CREATE TABLE session (
    id text PRIMARY KEY, expires_at integer NOT NULL, token text NOT NULL, created_at integer NOT NULL,
    updated_at integer NOT NULL, ip_address text, user_agent text, user_id text NOT NULL
  );`);
});
afterEach(() => sqlite.exec('DROP TABLE session; DROP TABLE user;'));
afterAll(() => sqlite.close());

describe('bounded account deletion claims', () => {
  test('claims only accounts already marked for deletion and signs them out', async () => {
    const old = new Date(Date.now() - 100 * 86_400_000);
    for (const [id, isAnonymous, pending] of [
      ['a-stranded', true, true], ['b-idle-guest', true, false],
      ['c-registered', false, false], ['d-pending-account', false, true],
    ] as const) {
      await holder.db.insert(auth.user).values({ id, name: id, email: `${id}@example.test`, isAnonymous,
        createdAt: old, updatedAt: old, accessStatus: pending ? 'suspended' : 'active', deletionRequestedAt: pending ? old : null });
    }
    for (const userId of ['a-stranded', 'c-registered']) {
      await holder.db.insert(auth.session).values({ id: `${userId}-session`, token: userId, userId,
        createdAt: old, updatedAt: old, expiresAt: new Date(Date.now() + 86_400_000) });
    }
    const ids = await claimUserDeletionBatch({ after: null });
    expect(ids).toEqual(['a-stranded', 'd-pending-account']);
    expect((await holder.db.select().from(auth.session)).map((row) => row.userId)).toEqual(['c-registered']);
    const [idle] = await holder.db.select().from(auth.user).where(eq(auth.user.id, 'b-idle-guest'));
    expect(idle.deletionRequestedAt).toBeNull();
    expect(await claimUserDeletionBatch({ after: ids.at(-1)! })).toEqual([]);
  });

  test('a recovery run claims existing markers', async () => {
    await holder.db.insert(auth.user).values({ id: 'pending', name: 'Pending', email: 'pending@example.test',
      createdAt: new Date(), updatedAt: new Date(), isAnonymous: false, deletionRequestedAt: new Date(), accessStatus: 'suspended' });
    expect(await claimUserDeletionBatch({ after: null })).toEqual(['pending']);
  });
});
