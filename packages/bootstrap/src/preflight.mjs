function isBlank(value) {
  return !value || !value.trim();
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Evaluates startup configuration and returns every problem that stops startup
 * at once, so it can be fixed in one pass instead of restarting to discover the next.
 */
export function evaluateStartupConfig(env, { hasNatsBinary = true, hasWeedBinary = true } = {}) {
  const errors = [];

  if (isBlank(env.AUTH_SECRET)) {
    errors.push({
      message: 'AUTH_SECRET is not set.',
      fix: 'Set a stable random value (openssl rand -base64 32) and keep it the same across restarts. It also encrypts saved provider API keys.',
    });
  }

  const baseUrl = isBlank(env.BASE_URL) ? null : parseUrl(env.BASE_URL.trim());
  if (isBlank(env.BASE_URL)) {
    errors.push({
      message: 'BASE_URL is not set.',
      fix: 'Set it to the address you open OpenReader at, for example http://127.0.0.1:3003.',
    });
  } else if (!baseUrl || !/^https?:$/.test(baseUrl.protocol)) {
    errors.push({
      message: `BASE_URL is not a valid http(s) URL: ${env.BASE_URL.trim()}`,
      fix: 'Use a full URL such as http://127.0.0.1:3003.',
    });
  }

  // desktop/runtime-binaries.json pins the versions the desktop app bundles.
  if (!hasWeedBinary) {
    errors.push({
      message: '`weed` (SeaweedFS) was not found on PATH. OpenReader stores documents and audio in it.',
      fix: 'Install the SeaweedFS release pinned in desktop/runtime-binaries.json and put its `weed` binary on PATH.',
    });
  }
  if (!hasNatsBinary) {
    errors.push({
      message: '`nats-server` was not found on PATH. The compute worker needs it.',
      fix: 'Install the nats-server release pinned in desktop/runtime-binaries.json and put it on PATH.',
    });
  }

  // Set only by the desktop shell, which generates 32 random bytes per launch.
  const desktopToken = env.DESKTOP_LAUNCH_TOKEN?.trim();
  if (desktopToken && desktopToken.length < 32) {
    errors.push({
      message: 'DESKTOP_LAUNCH_TOKEN is too short to protect the desktop owner session.',
      fix: 'Leave it unset outside the desktop app; the desktop shell generates a 32-byte value on every launch.',
    });
  }

  return { errors };
}

function formatEntries(entries) {
  return entries.map(({ message, fix }) => `  - ${message}\n    ${fix}`).join('\n');
}

export function formatConfigProblems({ errors }) {
  return `OpenReader cannot start until ${errors.length === 1 ? 'this is' : 'these are'} fixed:\n${formatEntries(errors)}\n\nSee .env.example for every setting.`;
}
