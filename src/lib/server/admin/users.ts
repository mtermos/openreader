import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '@openreader/database';
import { runInDbTransaction } from '@openreader/database/run-in-transaction';
import * as authSchemaSqlite from '@openreader/database/schema-auth-sqlite';
import * as authSchemaPostgres from '@openreader/database/schema-auth-postgres';
import { deleteUserDatabaseData } from '@/lib/server/user/data-cleanup';

const authSchema = process.env.POSTGRES_URL ? authSchemaPostgres : authSchemaSqlite;
const { user, session } = authSchema;
// The selected auth schema is a runtime dialect union. Drizzle cannot express
// that union statically, while every query below uses columns shared by both.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const database = db as any;

/**
 * Accounts marked for deletion (by earlier multi-user versions) are finished by
 * the worker's `delete-users` job: it removes their storage, then calls
 * `finalizeUserDeletion`. Nothing marks new accounts.
 */
export class UserDeletionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** SQL-only completion called by the authenticated worker after storage cleanup. */
export async function finalizeUserDeletion(targetUserId: string): Promise<void> {
  const rows = await database.select({ deletionRequestedAt: user.deletionRequestedAt })
    .from(user).where(eq(user.id, targetUserId)).limit(1) as Array<{ deletionRequestedAt: unknown }>;
  if (!rows[0]) return;
  if (rows[0].deletionRequestedAt == null) throw new UserDeletionError('User is not marked for deletion.', 409);
  await deleteUserDatabaseData(targetUserId);
  await database.delete(user).where(and(eq(user.id, targetUserId), isNotNull(user.deletionRequestedAt)));
}

/** Bounded database step. The worker owns iteration and storage work. */
export async function claimUserDeletionBatch(input: { after: string | null }): Promise<string[]> {
  return runInDbTransaction(async (conn) => {
    const rows = await conn.select({ id: user.id }).from(user)
      .where(and(isNotNull(user.deletionRequestedAt), input.after ? sql`${user.id} > ${input.after}` : undefined))
      .orderBy(asc(user.id)).limit(25) as Array<{ id: string }>;
    const ids = rows.map((row) => row.id);
    // Keep the accounts signed out while their storage goes.
    if (ids.length) await conn.delete(session).where(inArray(session.userId, ids));
    return ids;
  });
}
