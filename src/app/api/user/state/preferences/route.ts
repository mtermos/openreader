import { NextRequest, NextResponse } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@openreader/database';
import { userPreferences } from '@openreader/database/schema';
import { type SyncedPreferencesPatch } from '@/types/user-state';
import { resolveUserStateScope } from '@/lib/server/user/resolve-state-scope';
import { coerceTimestampMs, nowTimestampMs } from '@/lib/shared/timestamps';
import { listAdminProviders } from '@/lib/server/admin/providers';
import { getResolvedRuntimeConfig } from '@/lib/server/runtime-config';
import { errorToLog, serverLogger } from '@/lib/server/logger';
import { errorResponse } from '@/lib/server/errors/next-response';
import { getComputeWorkerClient, isComputeWorkerAvailable } from '@/lib/server/compute-worker/client';
import { readerUserKey } from '@/lib/server/reader/presence';
import {
  sanitizePreferencesPatch,
  type PreferenceNormalizationContext,
} from '@/lib/server/user/preferences-normalize';

export const dynamic = 'force-dynamic';

const MAX_WRITE_ATTEMPTS = 8;

function serializePreferencesForDb(payload: Record<string, unknown>): Record<string, unknown> | string {
  if (process.env.POSTGRES_URL) return payload;
  return JSON.stringify(payload);
}

function deserializePreferences(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

async function loadPreferenceNormalizationContext(): Promise<PreferenceNormalizationContext> {
  const [runtimeConfig, providers] = await Promise.all([
    getResolvedRuntimeConfig(),
    listAdminProviders(),
  ]);
  return {
    showAllProviderModels: runtimeConfig.showAllProviderModels,
    sharedProviders: providers
      .filter((entry) => entry.enabled)
      .map((entry) => ({
        slug: entry.slug,
        providerType: entry.providerType,
        defaultModel: entry.defaultModel,
        defaultInstructions: entry.defaultInstructions,
        defaultModelOptions: entry.defaultModelOptions,
      })),
  };
}

function parseStoredPreferences(
  value: unknown,
  context: PreferenceNormalizationContext,
): { patch: SyncedPreferencesPatch; migrated: boolean } {
  const payload = deserializePreferences(value);
  const sanitized = sanitizePreferencesPatch(payload, context, { fillMissingProvider: true });
  return { ...sanitized, migrated: sanitized.migrated || '_meta' in payload };
}

/** The account's row, only while nothing has written it since it was read. */
function unchangedSince(userId: string, updatedAt: number | null) {
  return and(
    eq(userPreferences.userId, userId),
    updatedAt == null ? isNull(userPreferences.updatedAt) : eq(userPreferences.updatedAt, Number(updatedAt)),
  );
}

function normalizeClientUpdatedAtMs(value: unknown): number {
  const normalized = coerceTimestampMs(value, nowTimestampMs());
  if (normalized <= 0) return nowTimestampMs();
  return normalized;
}

export async function GET(req: NextRequest) {
  try {
    const normalizationContext = await loadPreferenceNormalizationContext();
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;

    const rows = await db
      .select({
        dataJson: userPreferences.dataJson,
        clientUpdatedAtMs: userPreferences.clientUpdatedAtMs,
        updatedAt: userPreferences.updatedAt,
      })
      .from(userPreferences)
      .where(eq(userPreferences.userId, scope.ownerUserId))
      .limit(1);

    const row = rows[0];
    const stored = parseStoredPreferences(row?.dataJson, normalizationContext);
    const storedPatch = stored.patch;
    const clientUpdatedAtMs = Number(row?.clientUpdatedAtMs ?? 0);

    if (row && stored.migrated) {
      const updatedAt = nowTimestampMs();
      // Only the row that was read: a change saved meanwhile is newer.
      await db
        .update(userPreferences)
        .set({
          dataJson: serializePreferencesForDb(storedPatch) as never,
          clientUpdatedAtMs: clientUpdatedAtMs > 0 ? clientUpdatedAtMs : updatedAt,
          updatedAt,
        })
        .where(unchangedSince(scope.ownerUserId, row.updatedAt));
    }

    return NextResponse.json({
      preferences: storedPatch,
      clientUpdatedAtMs,
      hasStoredPreferences: Boolean(row),
    });
  } catch (error) {
    serverLogger.error({
      event: 'user.preferences.load.failed',
      error: errorToLog(error),
    }, 'Failed to load user preferences');
    return errorResponse(error, {
      apiErrorMessage: 'Failed to load user preferences',
      normalize: { code: 'USER_PREFERENCES_LOAD_FAILED', errorClass: 'db' },
    });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const normalizationContext = await loadPreferenceNormalizationContext();
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;

    const body = (await req.json().catch(() => null)) as
      | { patch?: unknown; clientUpdatedAtMs?: unknown }
      | null;
    const patch = sanitizePreferencesPatch(
      body?.patch,
      normalizationContext,
      { fillMissingProvider: false },
    ).patch;
    const clientUpdatedAtMs = normalizeClientUpdatedAtMs(body?.clientUpdatedAtMs);

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No valid preferences provided' }, { status: 400 });
    }

    // Tabs and devices save different preferences into one row, so each write is
    // merged into the row as stored and lands only if nothing wrote it in
    // between; otherwise it is merged again into the newer row.
    let mergedPatch: SyncedPreferencesPatch | null = null;
    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS && !mergedPatch; attempt += 1) {
      const [existing] = await db
        .select({
          dataJson: userPreferences.dataJson,
          clientUpdatedAtMs: userPreferences.clientUpdatedAtMs,
          updatedAt: userPreferences.updatedAt,
        })
        .from(userPreferences)
        .where(eq(userPreferences.userId, scope.ownerUserId))
        .limit(1) as Array<{ dataJson: unknown; clientUpdatedAtMs: number; updatedAt: number | null }>;
      const existingUpdated = Number(existing?.clientUpdatedAtMs ?? 0);
      const existingPatch = parseStoredPreferences(existing?.dataJson, normalizationContext).patch;

      if (existing && clientUpdatedAtMs < existingUpdated) {
        return NextResponse.json({
          preferences: existingPatch,
          clientUpdatedAtMs: existingUpdated,
          applied: false,
        });
      }

      const merged = { ...existingPatch, ...patch };
      const dataJson = serializePreferencesForDb(merged) as never;
      // Strictly increasing, so two writes in one millisecond still tell apart.
      const previousUpdatedAt = existing?.updatedAt == null ? null : Number(existing.updatedAt);
      const updatedAt = Math.max(nowTimestampMs(), (previousUpdatedAt ?? 0) + 1);
      const written = existing
        ? await db.update(userPreferences)
          .set({ dataJson, clientUpdatedAtMs, updatedAt })
          .where(unchangedSince(scope.ownerUserId, previousUpdatedAt))
          .returning({ userId: userPreferences.userId })
        : await db.insert(userPreferences)
          .values({ userId: scope.ownerUserId, dataJson, clientUpdatedAtMs, updatedAt })
          .onConflictDoNothing()
          .returning({ userId: userPreferences.userId });
      if ((written as unknown[]).length > 0) mergedPatch = merged;
    }
    if (!mergedPatch) throw new Error('Preferences kept changing during the update');

    // Choosing a sharing default answers any app waiting on it, and closes the question on every page.
    if (patch.readerSharing && patch.readerSharing !== 'ask' && isComputeWorkerAvailable()) {
      await getComputeWorkerClient().readerSharingAnswered(readerUserKey(scope.ownerUserId)).catch((error: unknown) => {
        serverLogger.warn({ event: 'reader.sharing.answer_notify_failed', error: errorToLog(error) }, 'Could not tell waiting apps about the sharing answer');
      });
    }

    return NextResponse.json({
      preferences: mergedPatch,
      clientUpdatedAtMs,
      applied: true,
    });
  } catch (error) {
    serverLogger.error({
      event: 'user.preferences.update.failed',
      error: errorToLog(error),
    }, 'Failed to update user preferences');
    return errorResponse(error, {
      apiErrorMessage: 'Failed to update user preferences',
      normalize: { code: 'USER_PREFERENCES_UPDATE_FAILED', errorClass: 'db' },
    });
  }
}
