import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@openreader/database';
import { userOnboarding } from '@openreader/database/schema';
import { resolveUserStateScope, type ResolvedUserStateScope } from '@/lib/server/user/resolve-state-scope';
import { nowTimestampMs } from '@/lib/shared/timestamps';
import { errorResponse } from '@/lib/server/errors/next-response';

export const dynamic = 'force-dynamic';

async function readOnboarding({ ownerUserId }: ResolvedUserStateScope) {
  const rows = await db.select().from(userOnboarding)
    .where(eq(userOnboarding.userId, ownerUserId)).limit(1);
  const row = rows[0];
  return {
    lastSeenAppVersion: row?.lastSeenAppVersion ?? null,
    setupCheckSeenVersion: row?.setupCheckSeenVersion ?? null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;
    return NextResponse.json({ onboarding: await readOnboarding(scope) });
  } catch (error) {
    return errorResponse(error, {
      apiErrorMessage: 'Failed to load onboarding state',
      normalize: { code: 'USER_ONBOARDING_LOAD_FAILED', errorClass: 'db' },
    });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;
    const body = (await req.json().catch(() => null)) as {
      lastSeenAppVersion?: unknown;
      setupCheckSeenVersion?: unknown;
    } | null;
    const now = nowTimestampMs();
    const lastSeenAppVersion = typeof body?.lastSeenAppVersion === 'string'
      ? body.lastSeenAppVersion.trim() || null
      : undefined;
    const setupCheckSeenVersion = typeof body?.setupCheckSeenVersion === 'string' && body.setupCheckSeenVersion.trim()
      ? body.setupCheckSeenVersion.trim().slice(0, 64)
      : undefined;
    if (lastSeenAppVersion === undefined && setupCheckSeenVersion === undefined) {
      return NextResponse.json({ error: 'No valid onboarding fields provided' }, { status: 400 });
    }
    await db.insert(userOnboarding).values({
      userId: scope.ownerUserId,
      lastSeenAppVersion: lastSeenAppVersion ?? null,
      setupCheckSeenVersion: setupCheckSeenVersion ?? null,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [userOnboarding.userId],
      set: {
        ...(lastSeenAppVersion !== undefined ? { lastSeenAppVersion } : {}),
        ...(setupCheckSeenVersion !== undefined ? { setupCheckSeenVersion } : {}),
        updatedAt: now,
      },
    });
    return NextResponse.json({ onboarding: await readOnboarding(scope) });
  } catch (error) {
    return errorResponse(error, {
      apiErrorMessage: 'Failed to update onboarding state',
      normalize: { code: 'USER_ONBOARDING_UPDATE_FAILED', errorClass: 'db' },
    });
  }
}
