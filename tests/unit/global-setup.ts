import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    sqliteTemplatePath: string;
  }
}

const migrationsFolder = fileURLToPath(new URL('../../packages/database/migrations/sqlite', import.meta.url));

/** Migrates one database per run, never the dev one. `setup-env.ts` copies it for each test file. */
export default function setup(project: TestProject) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openreader-vitest-'));
  const templatePath = path.join(directory, 'template.db');
  const sqlite = new Database(templatePath);
  migrate(drizzle(sqlite), { migrationsFolder });
  sqlite.close();
  project.provide('sqliteTemplatePath', templatePath);
  return () => fs.rmSync(directory, { recursive: true, force: true });
}
