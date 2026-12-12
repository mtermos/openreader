import { describe, expect, test } from 'vitest';

import {
  changelogFromGitHubReleases,
  findCurrentVersionIndex,
  normalizeVersion,
  sortReleases,
  tagsMatchVersion,
  type ChangelogRelease,
} from '../../src/lib/shared/changelog';

const release = (tag: string, publishedAt: string): ChangelogRelease => ({
  tag_name: tag,
  name: tag,
  published_at: publishedAt,
  html_url: `https://example.com/${tag}`,
  prerelease: false,
  body: '',
});

describe('changelog utilities', () => {
  test('normalizes version strings with and without v prefix', () => {
    expect(normalizeVersion('v2.2.0')).toBe('2.2.0');
    expect(normalizeVersion('2.2.0')).toBe('2.2.0');
    expect(normalizeVersion(' V2.2.0 ')).toBe('2.2.0');
  });

  test('matches tag and version reliably', () => {
    expect(tagsMatchVersion('v2.2.0', '2.2.0')).toBe(true);
    expect(tagsMatchVersion('2.2.0', 'v2.2.0')).toBe(true);
    expect(tagsMatchVersion('v2.2.1', '2.2.0')).toBe(false);
  });

  test('finds the running version index in the release list', () => {
    const entries = [release('v2.3.0', '2026-05-01T00:00:00.000Z'), release('v2.2.0', '2026-04-01T00:00:00.000Z')];

    expect(findCurrentVersionIndex(entries, '2.2.0')).toBe(1);
    expect(findCurrentVersionIndex(entries, 'v2.3.0')).toBe(0);
    expect(findCurrentVersionIndex(entries, '1.0.0')).toBe(-1);
  });

  test('sorts releases newest first by published_at', () => {
    const entries = [
      release('v2.1.0', '2026-03-01T00:00:00.000Z'),
      release('v2.3.0', '2026-05-01T00:00:00.000Z'),
      release('v2.2.0', '2026-04-01T00:00:00.000Z'),
    ];

    expect(sortReleases(entries).map((entry) => entry.tag_name)).toEqual(['v2.3.0', 'v2.2.0', 'v2.1.0']);
  });

  test('maps the GitHub release list, skipping drafts and malformed entries', () => {
    const entries = changelogFromGitHubReleases([
      { tag_name: 'v2.1.0', name: null, published_at: '2026-03-01T00:00:00Z', html_url: 'https://github.com/r/1', prerelease: false, draft: false, body: null },
      { tag_name: 'v2.2.0', name: 'Spring', published_at: '2026-04-01T00:00:00Z', html_url: 'https://github.com/r/2', prerelease: true, draft: false, body: '## Notes' },
      { tag_name: 'v2.3.0', name: 'Draft', published_at: null, created_at: '2026-05-01T00:00:00Z', html_url: 'https://github.com/r/3', prerelease: false, draft: true, body: 'x' },
      { name: 'no tag', html_url: 'https://github.com/r/4' },
      null,
    ]);

    expect(entries).toEqual([
      { tag_name: 'v2.2.0', name: 'Spring', published_at: '2026-04-01T00:00:00Z', html_url: 'https://github.com/r/2', prerelease: true, body: '## Notes' },
      { tag_name: 'v2.1.0', name: 'v2.1.0', published_at: '2026-03-01T00:00:00Z', html_url: 'https://github.com/r/1', prerelease: false, body: '' },
    ]);
    expect(() => changelogFromGitHubReleases({ message: 'rate limited' })).toThrow(/invalid/i);
  });
});
