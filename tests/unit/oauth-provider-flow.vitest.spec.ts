import { closeAppDatabase } from './helpers/close-app-database';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { beforeAll, afterAll, expect, test, vi } from 'vitest';
import { runMigrations } from '@openreader/database/migrate';
import type { JwtOptions } from 'better-auth/plugins';

const directory = mkdtempSync(join(tmpdir(), 'openreader-oauth-'));
const databasePath = join(directory, 'sqlite.db');
// The MCP server was removed; instances that had it keep its resource row and consents naming it.
const origin = 'http://localhost:3003', resource = `${origin}/api/v1`, removedMcpResource = `${origin}/api/mcp`;
const redirect = 'http://127.0.0.1:43210/callback';
const original = { ...process.env };
let auth: Awaited<ReturnType<typeof import('@/lib/server/auth/auth').getAuth>>;
let cookie: string, userId: string, clientId: string;
let first: { access_token: string; refresh_token: string };

function sql<T = Record<string, unknown>>(query: string, ...args: unknown[]): T[] {
  const database = new Database(databasePath);
  try { return database.prepare(query).all(...args) as T[]; } finally { database.close(); }
}
async function call(path: string, body?: unknown, session?: string, form = false) {
  return auth.handler(new Request(`${origin}/api/auth${path}`, { method: body === undefined ? 'GET' : 'POST', headers: {
    Origin: origin, ...(session ? { cookie: session } : {}),
    ...(body === undefined ? { Accept: 'text/html' } : { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }),
  }, ...(body === undefined ? {} : { body: form ? new URLSearchParams(body as Record<string, string>) : JSON.stringify(body) }) }));
}
async function authorize(scopes = 'documents:read offline_access', target: string | string[] = resource, client = clientId, returnTo = redirect) {
  const verifier = randomBytes(32).toString('hex');
  const params = new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: returnTo,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', scope: scopes, state: 'test-state', prompt: 'consent' });
  for (const value of [target].flat()) params.append('resource', value);
  const response = await call(`/oauth2/authorize?${params}`, undefined, cookie);
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get('location')!, origin);
  expect(location.pathname).toBe('/oauth/consent');
  return { verifier, query: location.searchParams.toString() };
}
async function grant(scopes = 'documents:read offline_access', target = resource, client = clientId, accepted = scopes, returnTo = redirect) {
  const intent = await authorize(scopes, target, client, returnTo);
  const consent = await call('/oauth2/consent', { accept: true, scope: accepted, oauth_query: intent.query }, cookie);
  const result = consent.headers.get('location') ? { url: consent.headers.get('location')! } : await consent.json();
  expect(typeof result.url).toBe('string');
  const callback = new URL(result.url);
  expect(callback.origin + callback.pathname).toBe(returnTo);
  const token = await call('/oauth2/token', { grant_type: 'authorization_code', client_id: client,
    code: callback.searchParams.get('code')!, redirect_uri: returnTo, code_verifier: intent.verifier, resource: target }, undefined, true);
  expect(token.status).toBe(200);
  return await token.json() as { access_token: string; refresh_token: string };
}
/** A signed session cookie, as Better Auth issues one, for a person who is not the local owner. */
async function sessionFor(id: string): Promise<string> {
  const session = await (await auth.$context).internalAdapter.createSession(id);
  const signature = createHmac('sha256', process.env.AUTH_SECRET!).update(session.token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${session.token}.${signature}`)}`;
}
function addPerson(name: string, email: string): string {
  const id = randomBytes(12).toString('hex');
  const database = new Database(databasePath);
  try {
    database.prepare(`insert into user (id, name, email, email_verified, is_anonymous, is_admin, admin_source, access_status, created_at, updated_at)
      values (?, ?, ?, 1, 0, 0, 'none', 'active', ?, ?)`).run(id, name, email, Date.now(), Date.now());
  } finally { database.close(); }
  return id;
}
async function principal(token: string, scope: 'documents:read' | 'documents:write' = 'documents:read') {
  const { resolveApiPrincipal } = await import('@/lib/server/api/principal');
  return resolveApiPrincipal(new NextRequest(`${resource}/me`, { headers: { authorization: `Bearer ${token}` } }), scope);
}
beforeAll(async () => {
  process.env.SQLITE_DB_PATH = databasePath; delete process.env.POSTGRES_URL; delete process.env.DESKTOP_LAUNCH_TOKEN;
  process.env.BASE_URL = origin; process.env.DISABLE_AUTH_RATE_LIMIT = 'true';
  process.env.AUTH_SECRET = 'oauth-disposable-test-secret-at-least-32-characters';
  await runMigrations({ cwd: directory, env: { ...process.env, POSTGRES_URL: '', SQLITE_DB_PATH: databasePath } });
  // Rows as an instance seeded them before the reader scopes existed.
  const seeded = new Database(databasePath);
  for (const identifier of [resource, removedMcpResource]) seeded.prepare('insert into oauth_resource (id, identifier, name, access_token_ttl, allowed_scopes, disabled, created_at, updated_at, policy_version) values (?, ?, ?, 900, ?, 0, 0, 0, 1)')
    .run(randomBytes(16).toString('hex'), identifier, identifier, JSON.stringify(['documents:read', 'documents:write', 'audio:generate', 'offline_access']));
  seeded.close();
  vi.resetModules(); auth = await (await import('@/lib/server/auth/auth')).getAuth();
  // The reader is the local owner, signed in by opening the app on this computer.
  const opened = await auth.handler(new Request(`${origin}/api/auth/local/session`, { headers: { host: 'localhost:3003', 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' } }));
  expect(opened.status).toBe(302);
  cookie = /better-auth\.session_token=[^;]+/.exec(opened.headers.get('set-cookie')!)![0];
  userId = sql<{ id: string }>("select id from user where id != 'unclaimed'")[0].id;
  const registered = await call('/oauth2/register', { client_name: 'OAuth flow fixture', redirect_uris: [redirect], application_type: 'native',
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:device_code'],
    scope: 'documents:read documents:write audio:generate offline_access', resources: [resource] });
  expect(registered.status).toBe(201);
  clientId = (await registered.json()).client_id;
});
afterAll(async () => {
  await closeAppDatabase();
  for (const key of ['SQLITE_DB_PATH', 'POSTGRES_URL', 'DESKTOP_LAUNCH_TOKEN', 'BASE_URL', 'DISABLE_AUTH_RATE_LIMIT', 'AUTH_SECRET']) {
    if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key];
  }
  rmSync(directory, { recursive: true, force: true });
});

test('scopes unticked on the consent screen stay out of the token and every refresh', async () => {
  const token = await grant('documents:read audio:generate offline_access', resource, clientId, 'documents:read offline_access');
  expect(await principal(token.access_token)).toMatchObject({ scopes: ['documents:read'] });
  const refreshed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh_token, resource }, undefined, true);
  expect(refreshed.status).toBe(200);
  const next = await refreshed.json() as { access_token: string; scope: string };
  expect(next.scope.split(' ').sort()).toEqual(['documents:read', 'offline_access']);
  expect(await principal(next.access_token)).toMatchObject({ scopes: ['documents:read'] });
});

test('authorization code, PKCE, consent and JWT give only the granted API scopes', async () => {
  first = await grant();
  expect(first.access_token.split('.')).toHaveLength(3);
  const identity = await principal(first.access_token);
  expect(identity).toMatchObject({ userId, isAnonymous: false, clientId, scopes: ['documents:read'] });
  const forbidden = await principal(first.access_token, 'documents:write');
  expect(forbidden).toBeInstanceOf(Response); expect((forbidden as Response).status).toBe(403);
  const { GET } = await import('@/app/api/v1/me/route');
  const me = await GET(new NextRequest(`${resource}/me`, { headers: { authorization: `Bearer ${first.access_token}` } }));
  expect(me.status).toBe(200); expect(await me.json()).toMatchObject({ id: userId, scopes: ['documents:read'] });
  const consent = sql<{ id: string }>('select id from oauth_consent where user_id=? and client_id=?', userId, clientId)[0];
  expect(sql<{ reference_id: string }>('select reference_id from oauth_refresh_token where user_id=?', userId)[0].reference_id).toBe(consent.id);
  const { listConnectedApps } = await import('@/lib/server/auth/connected-apps');
  expect((await listConnectedApps(userId)).data).toEqual([expect.objectContaining({
    id: clientId, name: 'OAuth flow fixture', scopes: ['documents:read', 'offline_access'], redirectDestinations: ['http://127.0.0.1:43210'],
  })]);
  expect(JSON.parse(sql<{ scopes: string }>('select scopes from oauth_consent where id=?', consent.id)[0].scopes)).toEqual(['documents:read', 'offline_access']);
});

test('refresh rotates, preserves grant binding and rejects reuse', async () => {
  const refreshed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: first.refresh_token, resource }, undefined, true);
  expect(refreshed.status).toBe(200);
  const next = await refreshed.json();
  expect(next.refresh_token).not.toBe(first.refresh_token);
  expect(await principal(next.access_token)).toMatchObject({ userId });
  const reused = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: first.refresh_token, resource }, undefined, true);
  expect(reused.status).toBe(400);
});

test('disconnect immediately cuts off JWTs and refresh tokens, including after reconnect', async () => {
  const token = await grant();
  const oldRow = sql('select * from oauth_refresh_token where user_id=? order by created_at desc limit 1', userId)[0];
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  await disconnectApp(userId, clientId);
  expect((await principal(token.access_token) as Response).status).toBe(401);
  expect(sql('select id from oauth_refresh_token where user_id=?', userId)).toHaveLength(0);
  const reconnected = await grant();
  expect(await principal(reconnected.access_token)).toMatchObject({ userId });
  expect((await principal(token.access_token) as Response).status).toBe(401);
  // An issuance racing disconnect must not regain authorization after reconnect.
  const database = new Database(databasePath);
  const columns = Object.keys(oldRow);
  database.prepare(`insert into oauth_refresh_token (${columns.join(',')}) values (${columns.map(() => '?').join(',')})`).run(...columns.map(column => oldRow[column]));
  database.close();
  const stale = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh_token, resource }, undefined, true);
  expect(stale.status).not.toBe(200);
});

test('wrong resource, redirect URI, missing PKCE and forged consent requests fail closed', async () => {
  const params = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, scope: 'documents:read', resource: `${origin}/api/other` });
  const wrong = await call(`/oauth2/authorize?${params}`, undefined, cookie);
  expect(wrong.status).not.toBe(200);
  params.set('resource', resource); params.set('redirect_uri', 'https://foreign.test/callback');
  const foreign = await call(`/oauth2/authorize?${params}`, undefined, cookie);
  expect(foreign.headers.get('location') || '').not.toContain('foreign.test');
  params.set('redirect_uri', redirect);
  const noProof = await call(`/oauth2/authorize?${params}`, undefined, cookie);
  expect(new URL(noProof.headers.get('location')!, origin).searchParams.get('error')).toBeTruthy();
  const intent = await authorize();
  const altered = new URLSearchParams(intent.query); altered.set('scope', 'documents:write');
  const tampered = await call('/oauth2/consent', { accept: true, oauth_query: altered.toString() }, cookie);
  expect(tampered.status).toBe(400);
});

test('a headless client can register for device-only authorization without a callback URL', async () => {
  const deviceGrant = 'urn:ietf:params:oauth:grant-type:device_code';
  const client = await call('/oauth2/register', {
    client_name: 'Headless client fixture', application_type: 'native', token_endpoint_auth_method: 'none',
    grant_types: [deviceGrant, 'refresh_token'], response_types: [],
    scope: 'documents:read documents:write offline_access', resources: [resource],
  });
  expect(client.status, await client.clone().text()).toBe(201);
  const registered = await client.json();
  const code = await call('/device/code', {
    client_id: registered.client_id, scope: 'documents:read documents:write offline_access', resource,
  }, undefined, true);
  expect(code.status).toBe(200);
  expect(await code.json()).toMatchObject({ user_code: expect.any(String), device_code: expect.any(String) });
});

test('device authorization issues scoped OAuth tokens and cannot issue a browser session', async () => {
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  await disconnectApp(userId, clientId);
  const requested = await call('/device/code', { client_id: clientId, scope: 'documents:read offline_access', resource }, undefined, true);
  expect(requested.status).toBe(200);
  const code = await requested.json();
  const checked = await call(`/device?user_code=${encodeURIComponent(code.user_code)}`, undefined, cookie);
  expect(checked.status).toBe(200);
  expect(await checked.json()).toMatchObject({ client_id: clientId, resource });
  expect((await call('/device/approve', { userCode: code.user_code }, cookie)).status).toBe(200);
  const sessionAttempt = await call('/device/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: code.device_code }, undefined, true);
  expect(sessionAttempt.status).toBe(404);
  const exchanged = await call('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: code.device_code, resource }, undefined, true);
  expect(exchanged.status).toBe(200);
  const token = await exchanged.json();
  expect(await principal(token.access_token)).toMatchObject({ userId, scopes: ['documents:read'] });
});

test('device consent grants only checked scopes, even if the app already has broader consent', async () => {
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  await disconnectApp(userId, clientId);
  await grant('documents:read documents:write offline_access');
  const requested = await call('/device/code', { client_id: clientId, scope: 'documents:read documents:write offline_access', resource }, undefined, true);
  expect(requested.status).toBe(200);
  const code = await requested.json();
  await call(`/device?user_code=${encodeURIComponent(code.user_code)}`, undefined, cookie);
  for (const scope of ['', 'documents:read reader:control']) {
    expect((await call('/device/approve?' + new URLSearchParams({ scope }), { userCode: code.user_code }, cookie)).status).toBe(400);
  }
  const approvals = await Promise.all([
    call('/device/approve?scope=documents%3Aread', { userCode: code.user_code }, cookie),
    call('/device/approve?scope=documents%3Aread', { userCode: code.user_code }, cookie),
  ]);
  expect(approvals.map(response => response.status).sort()).toEqual([200, 400]);
  const exchanged = await call('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    client_id: clientId, device_code: code.device_code, resource }, undefined, true);
  expect(exchanged.status).toBe(200);
  const token = await exchanged.json();
  expect(token.scope).toBe('documents:read');
  expect(token.refresh_token).toBeUndefined();
  expect(await principal(token.access_token)).toMatchObject({ userId, scopes: ['documents:read'] });
  await disconnectApp(userId, clientId);
});

test('bearer checks reject wrong audiences, issuers, expiry, signatures and cookie fallback', async () => {
  const token = await grant();
  const payload = JSON.parse(Buffer.from(token.access_token.split('.')[1], 'base64url').toString('utf8'));
  const { signJWT } = await import('better-auth/plugins');
  const plugin = auth.options.plugins!.find(plugin => plugin.id === 'jwt')!;
  const options = 'options' in plugin ? plugin.options as JwtOptions : undefined;
  for (const change of [{ aud: removedMcpResource }, { iss: 'https://foreign.test/api/auth' }, { exp: Math.floor(Date.now() / 1000) - 60 }]) {
    const wrong = await signJWT({ context: await auth.$context } as never, { options, header: { typ: 'at+jwt' }, payload: { ...payload, ...change } });
    expect((await principal(wrong) as Response).status).toBe(401);
  }
  const parts = token.access_token.split('.');
  parts[1] = Buffer.from(JSON.stringify({ ...payload, scope: 'documents:write' })).toString('base64url');
  expect((await principal(parts.join('.')) as Response).status).toBe(401);
  const { resolveApiPrincipal } = await import('@/lib/server/api/principal');
  const fallback = await resolveApiPrincipal(new NextRequest(`${resource}/me`, { headers: { cookie, authorization: 'Bearer invalid' } }), 'documents:read');
  expect((fallback as Response).status).toBe(401);
  const { GET } = await import('@/app/api/user/connected-apps/route');
  expect((await GET(new NextRequest(`${origin}/api/user/connected-apps`, { headers: { cookie, authorization: `Bearer ${token.access_token}` } }))).status).toBe(403);
});

test('a grant left over from the removed MCP server only issues public API tokens', async () => {
  const token = await grant();
  const database = new Database(databasePath);
  database.prepare('update oauth_consent set resources=? where user_id=? and client_id=?').run(JSON.stringify([resource, removedMcpResource]), userId, clientId);
  database.close();
  const params = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, scope: 'documents:read', resource: removedMcpResource,
    code_challenge: createHash('sha256').update('verifier').digest('base64url'), code_challenge_method: 'S256' });
  expect(new URL((await call(`/oauth2/authorize?${params}`, undefined, cookie)).headers.get('location') ?? origin, origin).pathname).not.toBe('/oauth/consent');
  const crossed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh_token, resource: removedMcpResource }, undefined, true);
  expect(crossed.status).toBe(400);
  expect((await call('/device/code', { client_id: clientId, scope: 'documents:read', resource: removedMcpResource }, undefined, true)).status).toBe(400);
  const refreshed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh_token, resource }, undefined, true);
  expect(refreshed.status).toBe(200);
  expect(await principal((await refreshed.json() as { access_token: string }).access_token)).toMatchObject({ userId });
  const { listConnectedApps, disconnectApp } = await import('@/lib/server/auth/connected-apps');
  expect((await listConnectedApps(userId)).data).toEqual([expect.objectContaining({ id: clientId })]);
  await disconnectApp(userId, clientId);
});

test('resources seeded before the reader scopes existed grant them once approved', async () => {
  const allowed = (identifier: string) => JSON.parse(sql<{ allowed_scopes: string }>('select allowed_scopes from oauth_resource where identifier=?', identifier)[0].allowed_scopes);
  expect(allowed(resource)).toEqual(expect.arrayContaining(['reader:read', 'reader:control']));
  // The removed MCP resource is no longer configured, so its row is left as it was.
  expect(allowed(removedMcpResource)).not.toContain('reader:read');
  const scopes = 'documents:read reader:read reader:control offline_access';
  const registered = await call('/oauth2/register', { client_name: 'Reader fixture', redirect_uris: [redirect], application_type: 'native',
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], scope: scopes, resources: [resource] });
  expect(registered.status).toBe(201);
  const readerClient = (await registered.json()).client_id as string;
  const token = await grant(scopes, resource, readerClient);
  const refreshed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: readerClient, refresh_token: token.refresh_token, resource }, undefined, true);
  expect(refreshed.status).toBe(200);
  expect((await refreshed.json() as { scope: string }).scope.split(' ').sort()).toEqual(scopes.split(' ').sort());
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  await disconnectApp(userId, readerClient);
});

test('suspension, a guest flag and client disabling immediately invalidate access', async () => {
  const token = await grant();
  const database = new Database(databasePath);
  for (const [change, restore] of [
    ["update user set access_status='suspended' where id=?", "update user set access_status='active' where id=?"],
    ['update user set is_anonymous=1 where id=?', 'update user set is_anonymous=0 where id=?'],
  ]) {
    database.prepare(change).run(userId);
    expect((await principal(token.access_token) as Response).status).toBe(401);
    database.prepare(restore).run(userId);
  }
  database.prepare('update oauth_client set disabled=1 where client_id=?').run(clientId);
  expect((await principal(token.access_token) as Response).status).toBe(401);
  database.prepare('update oauth_client set disabled=0 where client_id=?').run(clientId);
  database.close();
});

test('disconnect invalidates an approved device code before it is exchanged', async () => {
  const requested = await call('/device/code', { client_id: clientId, scope: 'documents:read offline_access', resource }, undefined, true);
  const code = await requested.json();
  await call(`/device?user_code=${encodeURIComponent(code.user_code)}`, undefined, cookie);
  expect((await call('/device/approve', { userCode: code.user_code }, cookie)).status).toBe(200);
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  await disconnectApp(userId, clientId);
  expect((await call('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: code.device_code, resource }, undefined, true)).status).toBe(400);
  expect((await call('/device/code', { client_id: 'not-a-registered-client', scope: 'documents:read', resource }, undefined, true)).status).toBe(400);
});

test('connected apps and disconnect are isolated to the approving user', async () => {
  const token = await grant();
  const other = addPerson('Other reader', 'other-reader@example.test');
  const { disconnectApp, listConnectedApps } = await import('@/lib/server/auth/connected-apps');
  expect((await listConnectedApps(other)).data).toHaveLength(0);
  await disconnectApp(other, clientId);
  expect(await principal(token.access_token)).toMatchObject({ userId });
  expect((await listConnectedApps(userId)).data).toHaveLength(1);
});

test.each([false, true])('a device exchange racing disconnect cannot recreate authorization (reconnect=%s)', async reconnect => {
  const requested = await call('/device/code', { client_id: clientId, scope: 'documents:read offline_access', resource }, undefined, true);
  const code = await requested.json();
  await call(`/device?user_code=${encodeURIComponent(code.user_code)}`, undefined, cookie);
  expect((await call('/device/approve', { userCode: code.user_code }, cookie)).status).toBe(200);
  const context = await auth.$context;
  const consume = context.adapter.consumeOne.bind(context.adapter);
  const { disconnectApp } = await import('@/lib/server/auth/connected-apps');
  const spy = vi.spyOn(context.adapter, 'consumeOne').mockImplementationOnce(async options => {
    expect(options.model).toBe('deviceCode');
    const claimed = await consume(options);
    // Pause after the provider consumes the code, before it signs a token.
    await disconnectApp(userId, clientId);
    if (reconnect) await grant();
    return claimed;
  });
  try {
    const response = await call('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: clientId, device_code: code.device_code, resource }, undefined, true);
    expect(spy).toHaveBeenCalled();
    expect(response.status).not.toBe(200);
    expect(sql('select id from oauth_consent where user_id=? and client_id=?', userId, clientId)).toHaveLength(reconnect ? 1 : 0);
  } finally { spy.mockRestore(); }
});

test('offline refresh remains usable after the browser session expires', async () => {
  const token = await grant();
  const database = new Database(databasePath);
  database.prepare('update session set expires_at=? where user_id=?').run(Date.now() - 1000, userId);
  database.close();
  const renewed = await call('/oauth2/token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh_token, resource }, undefined, true);
  expect(renewed.status).toBe(200);
  const result = await renewed.json();
  expect(await principal(result.access_token)).toMatchObject({ userId });
});

test('only a Bearer header is a token attempt', async () => {
  const { resolveApiPrincipal } = await import('@/lib/server/api/principal');
  const session = await sessionFor(userId);
  const proxy = await resolveApiPrincipal(new NextRequest(`${resource}/me`, { headers: { cookie: session, authorization: 'Basic dXNlcjpwYXNz' } }), 'documents:read');
  expect(proxy).toMatchObject({ userId });
  for (const authorization of ['Bearer', 'Bearer a b']) {
    const malformed = await resolveApiPrincipal(new NextRequest(`${resource}/me`, { headers: { cookie: session, authorization } }), 'documents:read');
    expect((malformed as Response).status).toBe(401);
  }
});

test('registration is the only way to manage a client', async () => {
  const created = await call('/oauth2/create-client', { client_name: 'Bypass', redirect_uris: [redirect], token_endpoint_auth_method: 'none' }, cookie);
  expect(created.status).toBe(404);
  expect((await call('/oauth2/get-clients', undefined, cookie)).status).toBe(404);
  expect((await call(`/oauth2/get-client?client_id=${clientId}`, undefined, cookie)).status).toBe(404);
  expect((await call('/oauth2/update-client', { client_id: clientId, update: { client_name: 'Renamed' } }, cookie)).status).toBe(404);
  expect((await call('/oauth2/delete-client', { client_id: clientId }, cookie)).status).toBe(404);
  expect((await call('/oauth2/client/rotate-secret', { client_id: clientId }, cookie)).status).toBe(404);
  expect(sql<{ name: string }>('select name from oauth_client where client_id=?', clientId)[0].name).toBe('OAuth flow fixture');
});

test.each([
  ['client_name', { client_name: 'n'.repeat(201) }],
  ['logo_uri', { logo_uri: `https://example.test/${'l'.repeat(2048)}` }],
  ['redirect_uris', { redirect_uris: Array.from({ length: 21 }, (_, index) => `http://127.0.0.1:${40000 + index}/callback`) }],
  ['contacts', { contacts: Array.from({ length: 11 }, () => 'a@example.test') }],
])('open registration refuses an oversized %s', async (field, oversized) => {
  const before = sql<{ count: number }>('select count(*) as count from oauth_client')[0].count;
  const response = await call('/oauth2/register', { client_name: 'Oversized', redirect_uris: [redirect], token_endpoint_auth_method: 'none', ...oversized });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: 'invalid_client_metadata', error_description: `${field} is too long.` });
  expect(sql<{ count: number }>('select count(*) as count from oauth_client')[0].count).toBe(before);
});

test('a custom scheme shows as itself, not as the host it names', async () => {
  const { oauthRedirectDestination } = await import('@/lib/server/auth/oauth-values');
  expect(oauthRedirectDestination('https://reader.example/callback')).toBe('https://reader.example');
  expect(oauthRedirectDestination('http://127.0.0.1:43210/callback')).toBe('http://127.0.0.1:43210');
  expect(oauthRedirectDestination('evil://claude.ai/callback')).toBe('evil://claude.ai');
  expect(oauthRedirectDestination('com.example.app:/callback')).toBe('com.example.app://');
  expect(() => oauthRedirectDestination('not a uri')).toThrow();
});

test('one user has at most one consent per client', () => {
  const database = new Database(databasePath);
  try {
    const index = database.prepare("select sql from sqlite_master where name='oauthConsent_userId_clientId_uidx'").get() as { sql: string };
    expect(index.sql).toContain('UNIQUE');
    expect(index.sql).toContain('`client_id`');
  } finally { database.close(); }
});

test('the cleanup task removes expired records and abandoned clients, and keeps the rest', async () => {
  const past = Date.now() - 1000, future = Date.now() + 3_600_000, old = Date.now() - 40 * 86_400_000;
  const database = new Database(databasePath);
  const addClient = (id: string, createdAt: number) => database.prepare(
    'insert into oauth_client (id, client_id, redirect_uris, created_at, updated_at) values (?, ?, ?, ?, ?)',
  ).run(id, id, JSON.stringify([redirect]), createdAt, createdAt);
  try {
    addClient('abandoned-client', old);
    addClient('recent-client', Date.now());
    addClient('approved-client', old);
    database.prepare('insert into oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) values (?, ?, ?, ?, ?, ?)')
      .run('kept-consent', 'approved-client', userId, '[]', old, old);
    const addDevice = database.prepare('insert into device_code (id, device_code, user_code, expires_at, status) values (?, ?, ?, ?, ?)');
    addDevice.run('expired-device', 'expired-device', 'EXPIRED', past, 'pending');
    addDevice.run('live-device', 'live-device', 'LIVE', future, 'pending');
  } finally { database.close(); }

  const { pruneApiRecords } = await import('@/lib/server/tasks/handlers/prune-api-records');
  const result = await pruneApiRecords({ deadlineAt: Date.now() + 30_000 } as never);

  expect(result).toMatchObject({ audiobookRequests: 0 });
  const clients = sql<{ client_id: string }>('select client_id from oauth_client').map(row => row.client_id);
  expect(clients).not.toContain('abandoned-client');
  expect(clients).toEqual(expect.arrayContaining(['recent-client', 'approved-client', clientId]));
  expect(sql<{ id: string }>('select id from device_code where id in (?, ?)', 'expired-device', 'live-device').map(row => row.id)).toEqual(['live-device']);
});

test('deleting a document or an account leaves no API records behind', () => {
  const database = new Database(databasePath);
  const now = Date.now();
  const addDocument = (id: string, owner: string) => database.prepare('insert into documents (id, user_id, name, type, size, last_modified, file_path) values (?, ?, ?, ?, ?, ?, ?)')
    .run(id, owner, 'a.txt', 'html', 1, now, id);
  const addRequest = (id: string, owner: string, document: string) => database.prepare('insert into audiobook_requests (id, user_id, document_id, document_version, format, speed, settings_json, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, owner, document, 1, 'mp3', 1, '{}', now);
  try {
    database.prepare('insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, ?, ?, ?)').run('leaving', 'Leaving', 'leaving@example.test', 0, now, now);
    addDocument('doc-kept', 'leaving'); addDocument('doc-removed', 'leaving');
    addRequest('request-kept', 'leaving', 'doc-kept'); addRequest('request-removed', 'leaving', 'doc-removed');
    database.prepare('insert into oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) values (?, ?, ?, ?, ?, ?)').run('leaving-consent', clientId, 'leaving', '[]', now, now);

    database.prepare('delete from documents where id=? and user_id=?').run('doc-removed', 'leaving');
    const ids = () => (database.prepare('select id from audiobook_requests where user_id=?').all('leaving') as Array<{ id: string }>).map(row => row.id);
    expect(ids()).toEqual(['request-kept']);

    database.prepare('delete from user where id=?').run('leaving');
    expect(ids()).toEqual([]);
    expect(database.prepare('select id from oauth_consent where user_id=?').all('leaving')).toEqual([]);
  } finally { database.close(); }
});
