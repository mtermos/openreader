import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { SentenceTranslation } from '@/lib/shared/sentence-translation';
import type { WordBankEntry } from '@/lib/shared/word-bank';
import { startSessionApp, type Account } from './helpers/session-app';

/** Study data is account data: the real route, sessions and database, nothing mocked. */
let app: Awaited<ReturnType<typeof startSessionApp>>;
let route: typeof import('@/app/api/user/state/preferences/route');

beforeAll(async () => {
  app = await startSessionApp();
  route = await import('@/app/api/user/state/preferences/route');
}, 60_000);
afterAll(async () => { await app.stop(); });

const saved: WordBankEntry = {
  id: '11111111-1111-4111-8111-111111111111', sourceLanguage: 'fr', targetLanguage: 'en', word: 'maison', translation: 'house',
  sentence: '', score: 0, reviewOn: null, knowledge: 'new', place: null,
};
const goal = { minutes: 20, day: '2026-12-23', seconds: 90 };
const translation: SentenceTranslation = {
  id: '22222222-2222-4222-8222-222222222222', documentId: 'a'.repeat(64), segmentKey: 'segment', source: 'fr', target: 'en', text: 'Bonjour.', translation: 'Hello.',
};

async function save(account: Account, patch: Record<string, unknown>, clientUpdatedAtMs: number) {
  const response = await route.PUT(app.request('/api/user/state/preferences', 'PUT', account, { patch, clientUpdatedAtMs }));
  expect(response.status).toBe(200);
  return await response.json() as { applied: boolean };
}
async function stored(account: Account) {
  const response = await route.GET(app.request('/api/user/state/preferences', 'GET', account));
  expect(response.status).toBe(200);
  return (await response.json()).preferences as Record<string, unknown> & { wordBank?: WordBankEntry[] };
}

describe('study preferences', () => {
  test('stay with the account that saved them', async () => {
    const [first, second] = [await app.account('first'), await app.account('second')];
    await save(first, { wordBank: [saved], listeningGoal: goal, sentenceTranslations: [translation] }, 1_000);

    expect(await stored(first)).toMatchObject({
      wordBank: [saved], listeningGoal: goal, sentenceTranslations: [translation],
    });
    expect((await stored(second)).wordBank ?? []).toEqual([]);
    expect((await route.GET(app.request('/api/user/state/preferences', 'GET', null))).status).toBe(401);
  });

  test('a save keeps what another tab or device wrote while it was being merged', async () => {
    const account = await app.account('together');
    await save(account, { interfaceLanguage: 'fr' }, 1_000);
    // Another instance counts listening time between this save's read and its write.
    const prepare = Database.prototype.prepare;
    let interleaved = false;
    const spy = vi.spyOn(Database.prototype, 'prepare').mockImplementation(function (this: Database.Database, sql: string) {
      if (!interleaved && /^(insert into|update) "user_preferences"/i.test(sql)) {
        interleaved = true;
        app.withDatabase((database) => database.prepare('update user_preferences set data_json = ?, updated_at = updated_at + 1 where user_id = ?')
          .run(JSON.stringify({ interfaceLanguage: 'fr', listeningGoal: goal }), account.id));
      }
      return prepare.call(this, sql);
    } as typeof prepare);
    try {
      expect(await save(account, { wordBank: [saved] }, 2_000)).toMatchObject({ applied: true });
    } finally { spy.mockRestore(); }
    expect(interleaved).toBe(true);
    expect(await stored(account)).toMatchObject({ interfaceLanguage: 'fr', wordBank: [saved], listeningGoal: goal });
  });

  test('a late write from an older change does not replace a newer one', async () => {
    const account = await app.account('late');
    await save(account, { listeningGoal: { ...goal, minutes: 60 } }, 5_000);
    expect(await save(account, { listeningGoal: goal }, 4_000)).toMatchObject({ applied: false });
    expect((await stored(account)).listeningGoal).toMatchObject({ minutes: 60 });
  });
});
