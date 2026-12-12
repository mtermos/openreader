import { ensureAdminSeed } from '@/lib/server/admin/seed';
import {
  getRuntimeConfig,
  getRuntimeConfigWithSources,
  type RuntimeConfig,
  type RuntimeConfigKey,
  type RuntimeConfigSource,
} from '@/lib/server/admin/settings';
import { isComputeWorkerAvailable } from '@/lib/server/compute-worker/client';
import { isGutenbergCatalogEnabled } from '@/lib/server/admin/gutendex-settings';
import { configuredDesktopLaunchToken } from '@/lib/server/auth/desktop-launch-token';

export type ResolvedRuntimeConfig = RuntimeConfig & {
  computeAvailable: boolean;
  gutenbergCatalogEnabled: boolean;
  /** Running inside the Electron shell. Presentation only, never authorization. */
  desktopApp: boolean;
};

/**
 * Derived fact, not an admin setting: true exactly when the desktop shell
 * configured a launch token. It only chooses what the Electron window shows
 * (`pnpm check:desktop-app` keeps it out of authorization code).
 */
export function resolveDesktopApp(): boolean {
  return Boolean(configuredDesktopLaunchToken());
}

export type PublicRuntimeConfig = Omit<ResolvedRuntimeConfig, 'computeLimitPolicies'>;

export function publicRuntimeConfig(config: ResolvedRuntimeConfig): PublicRuntimeConfig {
  const { computeLimitPolicies, ...publicConfig } = config;
  void computeLimitPolicies;
  return publicConfig;
}

function assertServerRuntime(caller: string): void {
  if (typeof window !== 'undefined') {
    throw new Error(`${caller} must be called on the server`);
  }
}

/**
 * Returns the resolved site-wide runtime config in the shape consumed by
 * the client via SSR injection. Triggers the boot-time seed on first call
 * so env values land in the DB before the first read.
 */
export async function getResolvedRuntimeConfig(): Promise<ResolvedRuntimeConfig> {
  assertServerRuntime('getResolvedRuntimeConfig');
  await ensureAdminSeed();
  const [values, gutenbergCatalogEnabled] = await Promise.all([
    getRuntimeConfig(),
    isGutenbergCatalogEnabled().catch(() => false),
  ]);
  return {
    ...values,
    computeAvailable: isComputeWorkerAvailable(),
    gutenbergCatalogEnabled,
    desktopApp: resolveDesktopApp(),
  };
}

export async function getResolvedRuntimeConfigWithSources(): Promise<{
  values: RuntimeConfig;
  sources: Record<RuntimeConfigKey, RuntimeConfigSource | 'default'>;
}> {
  assertServerRuntime('getResolvedRuntimeConfigWithSources');
  await ensureAdminSeed();
  return getRuntimeConfigWithSources();
}

export type { RuntimeConfig, RuntimeConfigKey };
