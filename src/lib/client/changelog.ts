import { changelogFromGitHubReleases, type ChangelogRelease } from '@/lib/shared/changelog';
import { GITHUB_RELEASES_API_URL } from '@/lib/shared/repository';

/** Reads the newest releases, notes included, from GitHub's public API. */
export async function fetchChangelog(signal?: AbortSignal): Promise<ChangelogRelease[]> {
  const res = await fetch(`${GITHUB_RELEASES_API_URL}?per_page=100`, {
    signal,
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`GitHub releases answered HTTP ${res.status}`);
  }
  return changelogFromGitHubReleases(await res.json());
}
