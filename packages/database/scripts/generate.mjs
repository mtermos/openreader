import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import * as dotenv from 'dotenv';

function loadEnvFiles() {
  // Approximate Next.js behavior enough for server-side scripts.
  // Load .env first, then .env.local (local overrides).
  const cwd = process.cwd();
  const envPath = path.join(cwd, '.env');
  const envLocalPath = path.join(cwd, '.env.local');

  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
  if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath, override: true });
  }
}

loadEnvFiles();

// Ensure AUTH_SECRET and BASE_URL are set so Better Auth CLI can evaluate the config.
const env = { ...process.env };
if (!env.AUTH_SECRET) env.AUTH_SECRET = 'generate-placeholder-secret-value-32chars!!';
if (!env.BASE_URL) env.BASE_URL = 'http://localhost:3003';

const extraArgs = process.argv.slice(2);

// ---------------------------------------------------------------------------
// Step 1: Generate the Better Auth schema file.
//
// The Better Auth CLI reads our auth config and produces a Drizzle schema file
// for its SQLite adapter. The file is checked in and should NOT be hand-edited.
// ---------------------------------------------------------------------------
console.log('\n--- Generating Better Auth schema (SQLite) ---');
{
  const result = spawnSync('npx', [
    '@better-auth/cli', 'generate',
    '--output', 'packages/database/src/schema_auth_sqlite.ts',
    '--yes',
  ], { stdio: 'inherit', env });
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}

// ---------------------------------------------------------------------------
// Step 2: Generate Drizzle migrations.
// ---------------------------------------------------------------------------
{
  const configFile = 'packages/database/drizzle.config.sqlite.ts';
  console.log(`\n--- Drizzle generate (${configFile}) ---`);
  const result = spawnSync('drizzle-kit', ['generate', '--config', configFile, ...extraArgs], {
    stdio: 'inherit',
    env,
  });

  if ((result.status ?? 1) !== 0) {
    process.exit(result.status ?? 1);
  }
}

process.exit(0);
