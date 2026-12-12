import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { runInDbTransaction } from '@openreader/database/run-in-transaction';
import { adminSettings } from '@openreader/database/schema';
import * as authSchemaSqlite from '@openreader/database/schema-auth-sqlite';
import * as authSchemaPostgres from '@openreader/database/schema-auth-postgres';
import { serverLogger } from '@/lib/server/logger';
import { logServerError } from '@/lib/server/errors/logging';
import { localSessionTarget } from '@/lib/shared/sign-in-return';

const authSchema = process.env.POSTGRES_URL ? authSchemaPostgres : authSchemaSqlite;

/**
 * The owner's address when the owner is created here. `.localhost` is reserved
 * (RFC 6761) and never deliverable.
 */
export const LOCAL_OWNER_EMAIL = 'owner@openreader.localhost';
const OWNER_KEY = 'desktopOwner';
const UNCLAIMED_USER_ID = 'unclaimed';
export const DESKTOP_SESSION_PATH = '/desktop/session';
export const LOCAL_SESSION_PATH = '/local/session';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

type RejectReason = 'missing_token' | 'token_mismatch' | 'browser_request';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Constant-time comparison: both sides are hashed to equal-length digests first. */
function tokenMatches(presented: string, expected: string): boolean {
  return timingSafeEqual(digest(presented), digest(expected));
}

function bearerToken(headers: Headers): string | null {
  const header = headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/**
 * The shell calls the exchange from its main process, which sends no Origin and
 * no Fetch Metadata. A browser page always sends at least one of them, so their
 * presence alone refuses the request (CSRF and DNS-rebinding defence).
 */
function rejectReason(headers: Headers, expected: string): RejectReason | null {
  if (headers.has('origin') || headers.has('sec-fetch-site')) return 'browser_request';
  const presented = bearerToken(headers);
  if (!presented) return 'missing_token';
  return tokenMatches(presented, expected) ? null : 'token_mismatch';
}

/**
 * A browser on this computer may become the owner by opening the app. Two
 * checks keep web pages out:
 * - `Host` must name this app on a loopback address, so a DNS-rebound site
 *   (whose requests carry its own host name) is refused;
 * - Fetch Metadata, when the browser sends it, must show a top-level
 *   navigation typed or followed within this app, not one started by another
 *   site.
 * The server listens on loopback only, so other machines cannot reach it.
 * Any process on this computer that can reach the port can act as the owner,
 * exactly as with the desktop app.
 */
export function localBrowserAllowed(headers: Headers, baseUrl: string): boolean {
  const host = headers.get('host')?.trim().toLowerCase();
  if (!host) return false;
  const base = new URL(baseUrl);
  const port = base.port || (base.protocol === 'https:' ? '443' : '80');
  const allowed = new Set([base.host.toLowerCase(), ...[...LOOPBACK_HOSTS].map((name) => `${name}:${port}`)]);
  if (!allowed.has(host)) return false;
  const site = headers.get('sec-fetch-site')?.toLowerCase();
  if (site && site !== 'none' && site !== 'same-origin') return false;
  const mode = headers.get('sec-fetch-mode')?.toLowerCase();
  return !mode || mode === 'navigate';
}

function readOwnerId(stored: unknown): string | null {
  let value = stored;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  const userId = (value as { userId?: unknown } | null)?.userId;
  return typeof userId === 'string' && userId ? userId : null;
}

/**
 * Return the owner's user id, recording it on first use.
 *
 * Every row of a library belongs to a user id, so a library that already has
 * an account keeps it: the first use adopts the existing person (an admin
 * first, then the oldest), never a guest, the unclaimed-data holder or an
 * account being deleted. An empty library gets a new owner. Either way the
 * owner becomes an active admin in the same transaction. Later calls only read the record. If the recorded row
 * was deleted, the choice is made again.
 */
export async function ensureLocalOwner(): Promise<string> {
  let chosen: 'adopted' | 'created' | null = null;
  const ownerId = await runInDbTransaction(async (conn) => {
    const recordedRows = await conn.select({ valueJson: adminSettings.valueJson }).from(adminSettings)
      .where(eq(adminSettings.key, OWNER_KEY)).limit(1) as Array<{ valueJson: unknown }>;
    const recordedId = recordedRows[0] ? readOwnerId(recordedRows[0].valueJson) : null;
    if (recordedId) {
      const existing = await conn.select({ id: authSchema.user.id }).from(authSchema.user)
        .where(eq(authSchema.user.id, recordedId)).limit(1);
      if (existing.length > 0) return recordedId;
    }

    const people = await conn.select({ id: authSchema.user.id }).from(authSchema.user)
      .where(and(
        ne(authSchema.user.id, UNCLAIMED_USER_ID),
        or(isNull(authSchema.user.isAnonymous), eq(authSchema.user.isAnonymous, false)),
        isNull(authSchema.user.deletionRequestedAt),
      ))
      .orderBy(desc(authSchema.user.isAdmin), asc(authSchema.user.createdAt))
      .limit(1);

    const now = new Date();
    let userId: string;
    if (people[0]) {
      userId = people[0].id;
      await conn.update(authSchema.user)
        .set({ isAdmin: true, adminSource: 'managed', accessStatus: 'active', updatedAt: now })
        .where(eq(authSchema.user.id, userId));
      chosen = 'adopted';
    } else {
      const occupied = await conn.select({ id: authSchema.user.id }).from(authSchema.user)
        .where(sql`lower(${authSchema.user.email}) = ${LOCAL_OWNER_EMAIL}`).limit(1);
      if (occupied.length > 0) {
        throw new Error('The owner address belongs to an account that cannot be adopted');
      }
      userId = randomUUID();
      await conn.insert(authSchema.user).values({
        id: userId,
        name: 'Owner',
        email: LOCAL_OWNER_EMAIL,
        emailVerified: false,
        isAnonymous: false,
        isAdmin: true,
        adminSource: 'managed',
        accessStatus: 'active',
        createdAt: now,
        updatedAt: now,
      });
      chosen = 'created';
    }
    const ownerRecord = JSON.stringify({ version: 1, userId });
    await conn.insert(adminSettings)
      .values({ key: OWNER_KEY, valueJson: ownerRecord as never, source: 'admin', updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: adminSettings.key,
        set: { valueJson: ownerRecord as never, updatedAt: Date.now() },
      });
    return userId;
  });
  if (chosen) {
    if (chosen === 'adopted') serverLogger.info({ event: 'auth.local_owner.adopted' }, 'Adopted the existing account as the owner');
    else serverLogger.info({ event: 'auth.local_owner.created' }, 'Created the owner account');
  }
  return ownerId;
}

/**
 * The owner's session: the desktop shell exchanges its per-launch token (the
 * fifth authentication boundary, registered only when a token is configured),
 * and a browser on this computer is signed in by opening the app.
 */
export function localOwnerSession(baseUrl: string, launchToken: string | null): BetterAuthPlugin {
  const startOwnerSession = async (ctx: GenericEndpointContext, event: string) => {
    try {
      const ownerId = await ensureLocalOwner();
      const owner = await ctx.context.internalAdapter.findUserById(ownerId);
      if (!owner) throw new Error('Owner row is missing after it was chosen');
      const session = await ctx.context.internalAdapter.createSession(owner.id);
      if (!session) throw new Error('Owner session was not created');
      await setSessionCookie(ctx, { session, user: owner });
    } catch (error) {
      if (error instanceof APIError) throw error;
      logServerError(serverLogger, { event, msg: 'Owner session could not start', error });
      throw APIError.fromStatus('INTERNAL_SERVER_ERROR');
    }
    ctx.setHeader('Cache-Control', 'no-store');
  };

  return {
    id: 'local-owner-session',
    endpoints: {
      localOwnerSession: createAuthEndpoint(LOCAL_SESSION_PATH, {
        method: 'GET',
        requireHeaders: true,
      }, async (ctx) => {
        if (!localBrowserAllowed(ctx.headers, baseUrl)) {
          serverLogger.warn({ event: 'auth.local_session.rejected' }, 'Local owner session refused');
          throw APIError.fromStatus('FORBIDDEN');
        }
        await startOwnerSession(ctx, 'auth.local_session.failed');
        const next = new URL(ctx.request?.url ?? baseUrl).searchParams;
        throw ctx.redirect(localSessionTarget(next));
      }),
      ...(launchToken ? {
        desktopOwnerSession: createAuthEndpoint(DESKTOP_SESSION_PATH, {
          method: 'POST',
          requireHeaders: true,
        }, async (ctx) => {
          const reason = rejectReason(ctx.headers, launchToken);
          if (reason) {
            serverLogger.warn({ event: 'auth.desktop_session.rejected', reason }, 'Desktop session exchange rejected');
            throw APIError.fromStatus('UNAUTHORIZED');
          }
          await startOwnerSession(ctx, 'auth.desktop_session.failed');
          return ctx.json({ ok: true });
        }),
      } : {}),
    },
  };
}
