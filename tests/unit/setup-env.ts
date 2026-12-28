import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inject } from 'vitest';

// Each test file gets its own copy of the migrated database. A file's process
// can end with its connection open, and on Windows another process opening the
// same database at that moment fails with SQLITE_IOERR_TRUNCATE.
const templatePath = inject('sqliteTemplatePath');
const databasePath = path.join(path.dirname(templatePath), `${randomUUID()}.db`);
fs.copyFileSync(templatePath, databasePath);
process.env.SQLITE_DB_PATH = databasePath;

if (!process.env.AUTH_SECRET?.trim()) {
  process.env.AUTH_SECRET = 'vitest-auth-secret';
}

if (!process.env.BASE_URL?.trim()) {
  process.env.BASE_URL = 'http://localhost:3003';
}
