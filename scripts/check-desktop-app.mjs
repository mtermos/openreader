import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// desktopApp only chooses what the Electron window shows. It must never take
// part in an authorization decision, so it may not appear in API routes, auth
// code or the proxy. The desktop exchange route authorizes with its launch token.
export const GUARDED_PATHS = ['src/app/api', 'src/lib/server/auth', 'src/proxy.ts'];
const PATTERN = /desktopApp/i;
const SOURCE_FILE = /\.(ts|tsx|js|mjs|cjs)$/;

function collect(target, files) {
  if (!fs.existsSync(target)) return;
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    if (SOURCE_FILE.test(target)) files.push(target);
    return;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    collect(path.join(target, entry.name), files);
  }
}

export function findDesktopAppViolations(root) {
  const files = [];
  for (const guarded of GUARDED_PATHS) collect(path.join(root, guarded), files);
  const violations = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (PATTERN.test(line)) violations.push({ file: path.relative(root, file).split(path.sep).join('/'), line: index + 1 });
    });
  }
  return violations;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = findDesktopAppViolations(process.cwd());
  if (violations.length > 0) {
    console.error('[desktop-app] desktopApp is presentation only; remove it from authorization code:');
    for (const violation of violations) console.error(`- ${violation.file}:${violation.line}`);
    process.exit(1);
  }
  console.info('[desktop-app] OK: no API route, auth module or proxy reads desktopApp');
}
