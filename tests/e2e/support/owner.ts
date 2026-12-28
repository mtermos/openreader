import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { E2E_DATABASE_PATH, E2E_RUNTIME_DIR } from './runtime';

const SESSION_COOKIE = 'better-auth.session_token';

/**
 * Runs `task` while no other test does. An open SQLite transaction is the lock,
 * so the system releases it if a test worker dies.
 */
async function alone<T>(task: () => Promise<T>): Promise<T> {
  const lock = new DatabaseSync(join(E2E_RUNTIME_DIR, 'owner-lock.db'), { timeout: 0 });
  try {
    await expect.poll(() => {
      try {
        lock.exec('BEGIN EXCLUSIVE');
        return 'held';
      } catch (error) {
        return String(error);
      }
    }, { message: 'waiting for another test to open the app', timeout: 20_000, intervals: [50] }).toBe('held');
    return await task();
  } finally {
    lock.close();
  }
}

/** Makes a person with an empty library the owner of the app under test. */
function recordNewOwner() {
  const database = new DatabaseSync(E2E_DATABASE_PATH, { timeout: 10_000 });
  try {
    const userId = randomUUID();
    database.exec('BEGIN IMMEDIATE');
    database.prepare(`INSERT INTO user (id, name, email, email_verified, is_anonymous, is_admin, admin_source, access_status)
      VALUES (?, 'Owner', ?, 0, 0, 1, 'managed', 'active')`).run(userId, `owner-${userId}@openreader.localhost`);
    database.prepare(`INSERT INTO admin_settings (key, value_json, source, updated_at) VALUES ('desktopOwner', ?, 'admin', ?)
      ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`)
      .run(JSON.stringify({ version: 1, userId }), Date.now());
    database.exec('COMMIT');
  } finally {
    database.close();
  }
}

/**
 * Gives a test an owner of its own. The app has one owner and every browser on
 * this computer becomes that owner, so tests sharing the stack would share a
 * library. `open` must make the app start its session (`/api/auth/local/session`)
 * for a browser without one. The session belongs to the owner recorded at that
 * moment and keeps working after the next test records another.
 */
export async function asNewOwner(context: BrowserContext, open: () => Promise<unknown>) {
  await alone(async () => {
    recordNewOwner();
    await open();
    await expect.poll(async () => (await context.cookies()).some((cookie) => cookie.name === SESSION_COOKIE),
      { message: 'waiting for the app to start the owner’s session', timeout: 15_000, intervals: [50] }).toBe(true);
  });
}

/** Opens a page of the app in a browser that has never opened it. */
export async function openAsNewOwner(page: Page, url: string) {
  await asNewOwner(page.context(), () => page.goto(url, { waitUntil: 'commit' }));
}
