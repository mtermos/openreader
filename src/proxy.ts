import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getRequiredAuthEnv } from '@/lib/server/auth/config';
import { signInPathFor } from '@/lib/shared/sign-in-return';

/**
 * Better Auth session cookie name (default prefix + session_token).
 * @see https://www.better-auth.com/docs/concepts/session-management
 */
const SESSION_COOKIE = 'better-auth.session_token';
const SECURE_SESSION_COOKIE = '__Secure-better-auth.session_token';
const SESSION_COOKIE_NAMES = [SESSION_COOKIE, SECURE_SESSION_COOKIE];

/** Pages that need a session. Everything else, static files included, passes through. */
const SESSION_REQUIRED_PATH = /^\/(?:app|pdf|epub|html)(?:\/|$)/;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  getRequiredAuthEnv();

  const hasSession = SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));

  // The library is the home page.
  if (pathname === '/') {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = '/app';
    appUrl.search = '';
    return NextResponse.redirect(appUrl);
  }

  // Only the cookie's presence is checked here. A stale cookie reaches the page,
  // where AuthLoader.tsx redirects, and every API route authenticates itself.
  if (!hasSession && SESSION_REQUIRED_PATH.test(pathname)) {
    return NextResponse.redirect(new URL(signInPathFor(pathname), request.url));
  }

  return NextResponse.next();
}

/**
 * Match all routes except static assets, Next.js internals, and the raw
 * same-origin blob transfer. The upload file route authenticates requests
 * itself; excluding it here also prevents the Next proxy from buffering and
 * truncating request bodies at its independent 10 MB default.
 */
export const config = {
  matcher: [
    '/((?!api/v1/uploads/[^/]+/file$|_next/static|_next/image|favicon\\.ico|icon\\.png|icon\\.svg|apple-icon\\.png|manifest\\.json).*)',
  ],
};
