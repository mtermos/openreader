import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

// The icon module is JSX, which this node test project does not transform.
vi.mock('@/components/icons/Icons', () => {
  const icon = () => null;
  return {
    BookIcon: icon, DatabaseIcon: icon, InfoIcon: icon, LinkIcon: icon, MicrophoneIcon: icon, PaletteIcon: icon,
    ServerStackIcon: icon, SparkleIcon: icon, UserIcon: icon, WrenchIcon: icon,
  };
});
import {
  navLayoutIds,
  SETTINGS_SECTIONS,
  settingsNavGroups,
  visibleSettingsSections,
} from '@/components/settings/settings-sections';
import { findDesktopAppViolations } from '../../scripts/check-desktop-app.mjs';

function groups(isAdmin = true, enableTtsProvidersTab = true) {
  return settingsNavGroups(visibleSettingsSections({ isAdmin, enableTtsProvidersTab })).map((group) => ({
    label: group.label,
    sections: group.sections.map((section) => `${section.id}:${section.label}`),
  }));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('desktopApp derivation', () => {
  test('is true exactly when a launch token is configured', async () => {
    const { resolveDesktopApp } = await import('@/lib/server/runtime-config');
    vi.stubEnv('DESKTOP_LAUNCH_TOKEN', '');
    expect(resolveDesktopApp()).toBe(false);
    vi.stubEnv('DESKTOP_LAUNCH_TOKEN', '   ');
    expect(resolveDesktopApp()).toBe(false);
    vi.stubEnv('DESKTOP_LAUNCH_TOKEN', 'a'.repeat(43));
    expect(resolveDesktopApp()).toBe(true);
  });

  test('is not an admin-editable runtime setting', async () => {
    const { RUNTIME_CONFIG_SCHEMA } = await import('@/lib/server/admin/settings');
    expect(Object.keys(RUNTIME_CONFIG_SCHEMA)).not.toContain('desktopApp');
    expect(Object.keys(RUNTIME_CONFIG_SCHEMA)).not.toContain('computeLocation');
  });
});

describe('computeLocation derivation', () => {
  test('says cloud only on Vercel and this device otherwise', async () => {
    const { resolveComputeLocation } = await import('@/lib/server/runtime-config');
    const { computeLocationPhrase } = await import('@/lib/shared/compute-location');
    vi.stubEnv('VERCEL', '');
    expect(resolveComputeLocation()).toBe('device');
    expect(computeLocationPhrase('device')).toBe('on this device');
    vi.stubEnv('VERCEL', '1');
    expect(resolveComputeLocation()).toBe('cloud');
    expect(computeLocationPhrase('cloud')).toBe('in the cloud');
  });
});

describe('settings sections', () => {
  test('groups sections under General, Advanced and About', () => {
    expect(groups()).toEqual([
      { label: 'General', sections: ['customize:Customize', 'api:Model & Voice', 'providers:Providers', 'storage:Library and storage', 'account:Profile', 'words:Word bank', 'connected-apps:Connected apps'] },
      { label: 'Advanced', sections: ['features:Features', 'maintenance:Maintenance'] },
      { label: 'About', sections: ['about:About'] },
    ]);
  });

  test('admin-only sections stay admin-only', () => {
    const nonAdmin = groups(false).flatMap((group) => group.sections);
    expect(nonAdmin).toEqual(['customize:Customize', 'api:Model & Voice', 'storage:Library and storage', 'account:Profile', 'words:Word bank', 'connected-apps:Connected apps', 'about:About']);
  });

  test('respects the per-user provider tab flag', () => {
    const ids = groups(true, false).flatMap((group) => group.sections);
    expect(ids).not.toContain('api:Model & Voice');
  });

  test('every section has a place in the layout', () => {
    expect([...navLayoutIds()].sort()).toEqual(SETTINGS_SECTIONS.map((section) => section.id).sort());
  });
});

describe('desktopApp boundary check', () => {
  let root: string | null = null;
  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = null;
  });

  test('the repository passes', () => {
    expect(findDesktopAppViolations(process.cwd())).toEqual([]);
  });

  test('flags desktopApp in API routes, auth modules and proxy', () => {
    root = mkdtempSync(join(tmpdir(), 'openreader-desktop-app-'));
    mkdirSync(join(root, 'src/app/api/example'), { recursive: true });
    mkdirSync(join(root, 'src/lib/server/auth'), { recursive: true });
    mkdirSync(join(root, 'src/components'), { recursive: true });
    writeFileSync(join(root, 'src/app/api/example/route.ts'), 'if (config.desktopApp) allow();\n');
    writeFileSync(join(root, 'src/lib/server/auth/guard.ts'), "import { resolveDesktopApp } from '@/lib/server/runtime-config';\n");
    writeFileSync(join(root, 'src/proxy.ts'), 'const ok = true;\nconst desktop = runtime.desktopApp;\n');
    writeFileSync(join(root, 'src/components/Menu.tsx'), 'const desktop = runtimeConfig.desktopApp;\n');
    expect(findDesktopAppViolations(root)).toEqual(expect.arrayContaining([
      { file: 'src/app/api/example/route.ts', line: 1 },
      { file: 'src/lib/server/auth/guard.ts', line: 1 },
      { file: 'src/proxy.ts', line: 2 },
    ]));
    expect(findDesktopAppViolations(root)).toHaveLength(3);
  });
});
