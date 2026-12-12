import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { after, NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { db } from "@openreader/database";
import { getRequiredAuthEnv } from "@/lib/server/auth/config";
import { configuredDesktopLaunchToken } from '@/lib/server/auth/desktop-launch-token';
import { localOwnerSession } from '@/lib/server/auth/local-owner';
import * as authSchemaSqlite from "@openreader/database/schema-auth-sqlite";
import * as authSchemaPostgres from "@openreader/database/schema-auth-postgres";
import { trustedOriginsFromEnv } from "@/lib/shared/urls";
import { oauthPlugins } from '@/lib/server/auth/oauth';

export function getTrustedOrigins(): string[] {
  return trustedOriginsFromEnv(process.env);
}

function envFlagEnabled(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (!raw || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') return false;
  return defaultValue;
}

const authSchema = process.env.POSTGRES_URL ? authSchemaPostgres : authSchemaSqlite;
const requiredAuthEnv = getRequiredAuthEnv();
// Desktop shell only. Unset everywhere else, so the token exchange route is absent.
const desktopLaunchToken = configuredDesktopLaunchToken();

/**
 * The owner's sessions and the OAuth provider for connected apps. There is no
 * sign-in form: `localOwnerSession` starts the owner's session.
 */
const createAuth = () => betterAuth({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  database: drizzleAdapter(db as any, {
    provider: process.env.POSTGRES_URL ? "pg" : "sqlite",
    schema: authSchema as Record<string, unknown>,
  }),
  secret: requiredAuthEnv.authSecret,
  baseURL: requiredAuthEnv.baseUrl,
  trustedOrigins: getTrustedOrigins(),
  // Connected apps own consent, and /oauth2/register is the only way to add a client.
  disabledPaths: ['/token', '/device/token', '/oauth2/delete-consent', '/oauth2/update-consent', '/oauth2/get-consent', '/oauth2/get-consents',
    '/oauth2/create-client', '/oauth2/get-client', '/oauth2/get-clients', '/oauth2/update-client', '/oauth2/delete-client', '/oauth2/client/rotate-secret'],
  user: {
    additionalFields: {
      isAdmin: {
        type: 'boolean',
        required: false,
        defaultValue: false,
        input: false,
      },
      adminSource: {
        type: 'string',
        required: false,
        defaultValue: 'none',
        input: false,
      },
      accessStatus: {
        type: 'string',
        required: false,
        defaultValue: 'active',
        input: false,
      },
    },
    // Better Auth's synchronous user deletion stays off so nothing bypasses
    // the worker's storage cleanup.
  },
  rateLimit: {
    // Better Auth built-in rate limiting is enabled by default.
    // Set DISABLE_AUTH_RATE_LIMIT=true to disable it.
    enabled: !envFlagEnabled('DISABLE_AUTH_RATE_LIMIT', false),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days (reasonable for user experience)
    updateAge: 60 * 60 * 1, // 1 hour (refresh more frequently)
    cookieCache: {
      enabled: false, // admin role/access changes must revoke sessions immediately
    },
  },
  plugins: [
    ...oauthPlugins(requiredAuthEnv.baseUrl),
    localOwnerSession(requiredAuthEnv.baseUrl, desktopLaunchToken),
    // Better Auth requires cookie integration plugins last so post-hooks can
    // still append Set-Cookie headers that are forwarded to Next.js.
    nextCookies(),
  ],
  advanced: {
    backgroundTasks: {
      handler: (promise) => after(async () => { await promise; }),
    },
  },
});

let authInstance: ReturnType<typeof createAuth> | null = null;

export async function getAuth(): Promise<ReturnType<typeof createAuth>> {
  authInstance ??= createAuth();
  return authInstance;
}

type AuthInstance = ReturnType<typeof createAuth>;
export type Session = AuthInstance["$Infer"]["Session"];
type AuthSessionUser = AuthInstance["$Infer"]["Session"]["user"];
export type User = AuthSessionUser & {
  accessStatus?: 'active' | 'pending' | 'suspended';
};

export type AuthContext = {
  session: Session | null;
  user: User | null;
  userId: string | null;
};

export async function getAuthContext(request: Pick<NextRequest, 'headers'>): Promise<AuthContext> {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: request.headers });
  const user = (session?.user ?? null) as User | null;
  const userId = user?.id ?? null;

  return { session, user, userId };
}

export async function requireAuthContext(
  request: Pick<NextRequest, 'headers'>,
): Promise<AuthContext | Response> {
  const ctx = await getAuthContext(request);

  if (!ctx.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return ctx;
}
