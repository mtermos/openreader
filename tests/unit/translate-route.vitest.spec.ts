import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { cloneComputeLimitPolicyDocument } from '@openreader/runtime-config/compute-limits';
import { startSessionApp, type Account } from './helpers/session-app';

/**
 * The real route, sessions, stored preferences, provider key and usage limits,
 * calling a real model server on this machine. Nothing here is mocked.
 */
const PROVIDER_KEY = 'provider-key-only-for-the-translate-test';
const CHARACTER_LIMIT = 20;

type ModelCall = { path: string; authorization: string | undefined; body: { model: string; messages: Array<{ role: string; content: string }> } };
let modelServer: Server;
let modelOrigin: string;
let modelReply: { status: number; body: string; location?: string };
const modelCalls: ModelCall[] = [];

let translate: typeof import('@/app/api/translate/route').POST;
let putPreferences: typeof import('@/app/api/user/state/preferences/route').PUT;
let app: Awaited<ReturnType<typeof startSessionApp>>;
let reader: Account;
let admin: Account;
let guest: Account;

/** Saved through the same route the settings page uses. */
async function chooseModel(account: Account, translationModel: Record<string, unknown>) {
  const response = await putPreferences(app.request('/api/user/state/preferences', 'PUT', account, {
    patch: { translationModel }, clientUpdatedAtMs: Date.now(),
  }));
  expect(response.status, await response.clone().text()).toBe(200);
}

async function ask(account: Account | null, body: unknown = { text: 'Bonjour le monde', source: 'fr', target: 'en' }) {
  const response = await translate(app.request('/api/translate', 'POST', account, body));
  return { status: response.status, headers: response.headers, body: await response.json() as Record<string, unknown> };
}

function charged(account: Account): number {
  return app.withDatabase((database) => (database.prepare(
    "select coalesce(sum(units), 0) as units from compute_limit_events where user_id = ? and action = 'tts_synthesis'",
  ).get(account.id) as { units: number }).units);
}

const providerModel = { placement: 'api', model: 'chat-model', providerRef: 'chat', baseUrl: '' };
const localModel = () => ({ placement: 'local', model: 'chat-model', providerRef: '', baseUrl: `${modelOrigin}/v1` });

beforeAll(async () => {
  modelServer = createServer((incoming, outgoing) => {
    let raw = '';
    incoming.on('data', (chunk) => { raw += chunk; });
    incoming.on('end', () => {
      modelCalls.push({ path: incoming.url ?? '', authorization: incoming.headers.authorization, body: JSON.parse(raw) });
      outgoing.writeHead(modelReply.status, {
        'content-type': 'application/json', ...(modelReply.location ? { location: modelReply.location } : {}),
      });
      outgoing.end(modelReply.body);
    });
  });
  await new Promise<void>((resolve) => { modelServer.listen(0, '127.0.0.1', resolve); });
  modelOrigin = `http://127.0.0.1:${(modelServer.address() as AddressInfo).port}`;

  app = await startSessionApp();
  const { setRuntimeConfigKey } = await import('@/lib/server/admin/settings');
  const { createAdminProvider } = await import('@/lib/server/admin/providers');
  const policy = cloneComputeLimitPolicyDocument();
  policy.actions.tts_synthesis.enabled = true;
  policy.actions.tts_synthesis.usage = [{
    scope: 'user', audience: 'authenticated', metric: 'characters', window: 'utc_day', limit: CHARACTER_LIMIT, boundary: 'soft_unit',
  }];
  await setRuntimeConfigKey('computeLimitPolicies', policy);
  await createAdminProvider({
    slug: 'chat', displayName: 'Chat', providerType: 'custom-openai', baseUrl: `${modelOrigin}/v1`, apiKey: PROVIDER_KEY,
  });

  ({ POST: translate } = await import('@/app/api/translate/route'));
  ({ PUT: putPreferences } = await import('@/app/api/user/state/preferences/route'));
  reader = await app.account('reader');
  admin = await app.account('admin');
  guest = await app.guest();
  app.withDatabase((database) => database.prepare("update user set is_admin = 1, admin_source = 'managed' where id = ?").run(admin.id));
}, 60_000);

afterAll(async () => {
  await app.stop();
  await new Promise<void>((resolve) => { modelServer.close(() => resolve()); });
});

beforeEach(() => {
  modelCalls.length = 0;
  modelReply = { status: 200, body: JSON.stringify({ choices: [{ message: { content: ' Hello world ' } }] }) };
  app.withDatabase((database) => database.exec('delete from compute_limit_events; delete from compute_limit_buckets;'));
});

describe('POST /api/translate', () => {
  test('needs a session, and an account that has chosen a model', async () => {
    expect((await ask(null)).status).toBe(401);
    expect(await ask(reader)).toMatchObject({ status: 409, body: { code: 'TRANSLATION_MODEL_UNSET' } });
    expect(modelCalls).toEqual([]);
  });

  test('translates with the shared provider, keeps its key private and charges the characters', async () => {
    await chooseModel(reader, providerModel);
    const answer = await ask(reader);

    expect(answer).toMatchObject({ status: 200, body: { translation: 'Hello world' } });
    expect(modelCalls).toEqual([expect.objectContaining({ path: '/v1/chat/completions', authorization: `Bearer ${PROVIDER_KEY}` })]);
    expect(modelCalls[0].body.model).toBe('chat-model');
    expect(modelCalls[0].body.messages.at(-1)).toEqual({ role: 'user', content: 'Bonjour le monde' });
    expect(JSON.stringify(answer.body)).not.toContain(PROVIDER_KEY);
    expect(charged(reader)).toBe('Bonjour le monde'.length);
  });

  test('stops at the character limit before calling the provider', async () => {
    await chooseModel(reader, providerModel);
    expect((await ask(reader)).status).toBe(200);
    expect((await ask(reader)).status).toBe(200);
    const refused = await ask(reader);

    expect(refused).toMatchObject({ status: 429, body: { code: 'COMPUTE_USAGE_LIMITED' } });
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(modelCalls).toHaveLength(2);
    // The unit that crosses the limit is admitted whole; the next one is not.
    expect(charged(reader)).toBe(2 * 'Bonjour le monde'.length);
  });

  test('a guest cannot spend the shared provider key', async () => {
    await chooseModel(guest, providerModel);
    expect(await ask(guest)).toMatchObject({ status: 403, body: { code: 'TRANSLATION_ACCOUNT_REQUIRED' } });
    expect(modelCalls).toEqual([]);
  });

  test('only an administrator can have the server call its own machine, without a key or a charge', async () => {
    await chooseModel(guest, localModel());
    await chooseModel(reader, localModel());
    expect(await ask(guest)).toMatchObject({ status: 403, body: { code: 'TRANSLATION_LOCAL_ADMIN_ONLY' } });
    expect(await ask(reader)).toMatchObject({ status: 403, body: { code: 'TRANSLATION_LOCAL_ADMIN_ONLY' } });
    expect(modelCalls).toEqual([]);

    await chooseModel(admin, localModel());
    expect(await ask(admin)).toMatchObject({ status: 200, body: { translation: 'Hello world' } });
    expect(modelCalls).toEqual([expect.objectContaining({ authorization: undefined })]);
    expect(charged(admin)).toBe(0);
  });

  test('hides what the upstream answered, and never follows its redirect', async () => {
    await chooseModel(admin, localModel());
    modelReply = { status: 418, body: '{"secret":"internal"}' };
    const refused = await ask(admin);
    expect(refused.status).toBe(502);
    expect(JSON.stringify(refused.body)).not.toMatch(/418|internal/);

    modelReply = { status: 302, body: '{}', location: `${modelOrigin}/elsewhere` };
    expect((await ask(admin)).status).toBe(502);
    modelReply = { status: 200, body: 'not json' };
    expect((await ask(admin)).status).toBe(502);
    expect(modelCalls.map((call) => call.path)).not.toContain('/elsewhere');
  });

  test.each([
    ['no text', { text: '  ', source: 'fr', target: 'en' }],
    ['one language', { text: 'Bonjour', source: 'fr', target: 'fr' }],
    ['a language it does not offer', { text: 'Hola', source: 'es', target: 'en' }],
    ['too much text', { text: 'x'.repeat(2_001), source: 'fr', target: 'en' }],
    ['an oversized body', `{"text":"Bonjour","source":"fr","target":"en","padding":"${'x'.repeat(16_000)}"}`],
    ['a body that is not JSON', 'Bonjour'],
  ])('refuses %s before calling a model', async (_name, body) => {
    await chooseModel(reader, providerModel);
    expect((await ask(reader, body)).status).toBe(400);
    expect(modelCalls).toEqual([]);
    expect(charged(reader)).toBe(0);
  });

  test('a provider the administrator turned off is not used', async () => {
    const { getAdminProviderBySlug, updateAdminProvider } = await import('@/lib/server/admin/providers');
    const provider = await getAdminProviderBySlug('chat');
    await chooseModel(reader, providerModel);
    await updateAdminProvider(provider!.id, { enabled: false });
    try {
      expect(await ask(reader)).toMatchObject({ status: 409, body: { code: 'TRANSLATION_PROVIDER_UNAVAILABLE' } });
      expect(modelCalls).toEqual([]);
    } finally {
      await updateAdminProvider(provider!.id, { enabled: true });
    }
  });
});
