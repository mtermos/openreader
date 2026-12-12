/** Links people follow from outside the app, so signing in must lead back to them. */
const RETURNABLE_PATH = /^\/(?:(?:pdf|epub|html)\/[^/]+|audiobooks\/[^/]+\/[^/]+|app\/upload(?:\/[^/]+)?)$/;
/** What the OAuth provider adds when it sends an authorization to the sign-in page. */
const OAUTH_SIGNING_PARAMS = ['sig', 'exp', 'ba_iat', 'ba_pl', 'ba_param'];
export const LOCAL_SESSION_URL = '/api/auth/local/session';

export function signInPathFor(pathname: string): string {
  return RETURNABLE_PATH.test(pathname) ? `/signin?returnTo=${encodeURIComponent(pathname)}` : '/signin';
}

/** Only same-origin paths the app itself sends here, so a crafted link can't redirect elsewhere. */
export function signInReturnPath(value: string | null): string {
  if (!value) return '/app';
  try {
    const url = new URL(value, 'http://localhost');
    const allowed = url.pathname === '/oauth/device' || RETURNABLE_PATH.test(url.pathname);
    return url.origin === 'http://localhost' && allowed ? `${url.pathname}${url.search}` : '/app';
  } catch { return '/app'; }
}

/**
 * Where the owner goes once the local session exists. An OAuth authorization
 * sent to sign in resumes at the authorize endpoint, which checks the client,
 * redirect URI and PKCE again and then asks for consent; anything else goes to
 * its allowed return path.
 */
export function localSessionTarget(query: URLSearchParams): string {
  if (query.has('sig') && query.has('client_id')) {
    const resumed = new URLSearchParams(query);
    for (const name of OAUTH_SIGNING_PARAMS) resumed.delete(name);
    resumed.delete('returnTo');
    return `/api/auth/oauth2/authorize?${resumed}`;
  }
  return signInReturnPath(query.get('returnTo'));
}
