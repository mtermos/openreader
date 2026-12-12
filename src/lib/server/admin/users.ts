import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '@openreader/database';
import { runInDbTransaction } from '@openreader/database/run-in-transaction';
import { user, session } from '@openreader/database/schema-auth-sqlite';
import { deleteUserDatabaseData } from '@/lib/server/user/data-cleanup';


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
  const rows = await db.select({ deletionRequestedAt: user.deletionRequestedAt })
    .from(user).where(eq(user.id, targetUserId)).limit(1) as Array<{ deletionRequestedAt: unknown }>;
  if (!rows[0]) return;
  if (rows[0].deletionRequestedAt == null) throw new UserDeletionError('User is not marked for deletion.', 409);
  await deleteUserDatabaseData(targetUserId);
  await db.delete(user).where(and(eq(user.id, targetUserId), isNotNull(user.deletionRequestedAt)));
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
