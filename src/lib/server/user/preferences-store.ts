import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@openreader/database';
import { userPreferences } from '@openreader/database/schema';
import { nowTimestampMs } from '@/lib/shared/timestamps';
import { normalizeTranslationModel, type TranslationModel } from '@/lib/shared/translation-model';

const MAX_WRITE_ATTEMPTS = 8;

export type PreferencesRow = { dataJson: unknown; clientUpdatedAtMs: number; updatedAt: number | null };

/** A stored `dataJson` as an object; anything else reads as no preferences. */
export function parseStoredPreferences(value: unknown): Record<string, unknown> {
  try {
    const parsed = (typeof value === 'string' ? JSON.parse(value || '{}') : value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export async function readStoredPreferences(userId: string): Promise<Record<string, unknown>> {
  const [row] = await db.select({ dataJson: userPreferences.dataJson }).from(userPreferences)
    .where(eq(userPreferences.userId, userId)).limit(1);
  return parseStoredPreferences(row?.dataJson);
}

export async function readTranslationModel(userId: string): Promise<TranslationModel> {
  return normalizeTranslationModel((await readStoredPreferences(userId)).translationModel);
}

/** The owner's row, only while nothing has written it since it was read. */
export function unchangedSince(userId: string, updatedAt: number | null) {
  return and(
    eq(userPreferences.userId, userId),
    updatedAt == null ? isNull(userPreferences.updatedAt) : eq(userPreferences.updatedAt, Number(updatedAt)),
  );
}

/**
 * Changes the owner's preferences row. Tabs, devices and the server save
 * different preferences into one row, so `change` gets the row as stored and
 * its result lands only if nothing wrote the row in between; otherwise it runs
 * again on the newer row. Returning null leaves the row as it is.
 */
export async function changePreferences(
  userId: string,
  change: (row: PreferencesRow | undefined) => { data: Record<string, unknown>; clientUpdatedAtMs: number } | null,
): Promise<void> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const [existing] = await db
      .select({
        dataJson: userPreferences.dataJson,
        clientUpdatedAtMs: userPreferences.clientUpdatedAtMs,
        updatedAt: userPreferences.updatedAt,
      })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1) as PreferencesRow[];
    const next = change(existing);
    if (!next) return;
    const dataJson = JSON.stringify(next.data);
    // Strictly increasing, so two writes in one millisecond still tell apart.
    const previousUpdatedAt = existing?.updatedAt == null ? null : Number(existing.updatedAt);
    const updatedAt = Math.max(nowTimestampMs(), (previousUpdatedAt ?? 0) + 1);
    const values = { dataJson, clientUpdatedAtMs: next.clientUpdatedAtMs, updatedAt };
    const written: unknown[] = existing
      ? await db.update(userPreferences).set(values)
        .where(unchangedSince(userId, previousUpdatedAt))
        .returning({ userId: userPreferences.userId })
      : await db.insert(userPreferences).values({ userId, ...values })
        .onConflictDoNothing()
        .returning({ userId: userPreferences.userId });
    if (written.length > 0) return;
  }
  throw new Error('Preferences kept changing during the update');
}
