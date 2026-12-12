export type SystemCheckStatus = 'ok' | 'warn' | 'error';

export interface SystemCheckItem {
  id: string;
  label: string;
  status: SystemCheckStatus;
  detail: string;
  fix?: string;
}

/**
 * Server-side results plus the two addresses only the admin's browser can judge:
 * whether it can reach the worker's audio URL and whether it opened the app at an
 * address sign-in accepts.
 */
export interface SystemCheckReport {
  checks: SystemCheckItem[];
  baseUrl: string | null;
  /** BASE_URL plus AUTH_TRUSTED_ORIGINS, the origins sign-in accepts. */
  trustedOrigins: string[];
  workerPublicUrl: string | null;
}

export type WorkerProbeResult = 'reachable' | 'unreachable';

function parseUrl(value: string | null): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function evaluateBrowserChecks(input: {
  pageOrigin: string;
  baseUrl: string | null;
  trustedOrigins: string[];
  workerPublicUrl: string | null;
  workerProbe: WorkerProbeResult | null;
}): SystemCheckItem[] {
  const items: SystemCheckItem[] = [];
  const page = parseUrl(input.pageOrigin);
  const base = parseUrl(input.baseUrl);
  const worker = parseUrl(input.workerPublicUrl);

  if (page && base) {
    const matches = page.origin === base.origin;
    const trusted = matches || input.trustedOrigins.includes(page.origin);
    items.push({
      id: 'base-url',
      label: 'Address you opened',
      status: trusted ? 'ok' : 'warn',
      detail: matches
        ? `Matches BASE_URL (${base.origin}).`
        : trusted
          ? `Listed in AUTH_TRUSTED_ORIGINS. Links the app hands out, such as share links and connected-app addresses, use BASE_URL (${base.origin}).`
          : `You opened ${page.origin}, but BASE_URL is ${base.origin}. Sign-in cookies and trusted origins follow BASE_URL, so other addresses can fail to sign in.`,
      fix: trusted ? undefined : 'Open OpenReader at BASE_URL, or change BASE_URL to the address people use. List extra addresses in AUTH_TRUSTED_ORIGINS.',
    });
  }

  if (page && worker) {
    if (input.workerProbe === 'reachable') {
      items.push({
        id: 'worker-public-url',
        label: 'Playback audio URL (this browser)',
        status: 'ok',
        detail: `This browser can reach ${worker.origin}.`,
      });
    } else if (input.workerProbe === 'unreachable') {
      items.push({
        id: 'worker-public-url',
        label: 'Playback audio URL (this browser)',
        status: 'error',
        detail: `This browser cannot reach ${worker.origin}, so playback audio will not load.`,
        fix: 'Open OpenReader in a browser on the computer that runs it.',
      });
    }
  }

  return items;
}
