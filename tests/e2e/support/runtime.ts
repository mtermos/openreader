import { resolve } from 'node:path';

/** The disposable state of the stack Playwright starts (`playwright.config.ts`). */
export const E2E_RUNTIME_DIR = resolve('tests/results/runtime');
export const E2E_DATABASE_PATH = resolve(E2E_RUNTIME_DIR, 'sqlite3.db');
