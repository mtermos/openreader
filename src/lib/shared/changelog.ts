/** One GitHub release, as the in-app changelog renders it. */
export interface ChangelogRelease {
  tag_name: string;
  name: string;
  published_at: string;
  html_url: string;
  prerelease: boolean;
  /** Release notes, GitHub-flavoured Markdown. */
  body: string;
}

export function normalizeVersion(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.startsWith('v') ? trimmed.slice(1) : trimmed;
}

export function tagsMatchVersion(tag: string, version: string): boolean {
  const left = normalizeVersion(tag);
  const right = normalizeVersion(version);
  return !!left && !!right && left === right;
}

export function sortReleases(entries: ChangelogRelease[]): ChangelogRelease[] {
  return [...entries].sort((a, b) => {
    const aMs = Date.parse(a.published_at);
    const bMs = Date.parse(b.published_at);
    if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
      return bMs - aMs;
    }
    return b.tag_name.localeCompare(a.tag_name);
  });
}

export function findCurrentVersionIndex(entries: ChangelogRelease[], appVersion: string): number {
  return entries.findIndex((entry) => tagsMatchVersion(entry.tag_name, appVersion));
}

export function shouldOpenChangelogForVersionChange(
  lastSeenVersion: string | null | undefined,
  currentVersion: string | null | undefined,
): boolean {
  const normalizedCurrent = normalizeVersion(currentVersion ?? '');
  if (!normalizedCurrent) return false;
  const normalizedLastSeen = normalizeVersion(lastSeenVersion ?? '');
  return normalizedLastSeen !== normalizedCurrent;
}

/** The fields of a GitHub REST release the changelog reads. */
interface GitHubRelease {
  tag_name?: unknown;
  name?: unknown;
  published_at?: unknown;
  created_at?: unknown;
  html_url?: unknown;
  prerelease?: unknown;
  draft?: unknown;
  body?: unknown;
}

/** Maps GitHub's release list to changelog entries, newest first; drafts and malformed entries are dropped. */
export function changelogFromGitHubReleases(releases: unknown): ChangelogRelease[] {
  if (!Array.isArray(releases)) throw new Error('Invalid GitHub releases response');
  const entries = (releases as GitHubRelease[]).flatMap((release): ChangelogRelease[] => {
    if (!release || release.draft === true) return [];
    const publishedAt = typeof release.published_at === 'string' ? release.published_at : release.created_at;
    if (typeof release.tag_name !== 'string' || typeof release.html_url !== 'string' || typeof publishedAt !== 'string') return [];
    return [{
      tag_name: release.tag_name,
      name: typeof release.name === 'string' && release.name ? release.name : release.tag_name,
      published_at: publishedAt,
      html_url: release.html_url,
      prerelease: release.prerelease === true,
      body: typeof release.body === 'string' ? release.body : '',
    }];
  });
  return sortReleases(entries);
}
