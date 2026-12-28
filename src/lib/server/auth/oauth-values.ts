/**
 * What a person should check before approving. The scheme stays visible: a custom
 * scheme is the app that registered it, whatever host follows, so `evil://claude.ai`
 * must not read as claude.ai, and plain HTTP must not read as HTTPS.
 */
export function oauthRedirectDestination(uri: string): string {
  const target = new URL(uri);
  return `${target.protocol}//${target.host}`;
}

/** Direct SQL reads bypass Better Auth's SQLite JSON decoding. */
export function oauthStringArray(value: unknown): string[] {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : [];
}
