/**
 * The GitHub repository that publishes OpenReader's releases (desktop builds,
 * browser extension, release notes) and hosts its README.
 */
export const GITHUB_REPOSITORY = 'richardr1126/openreader';
export const GITHUB_REPOSITORY_URL = `https://github.com/${GITHUB_REPOSITORY}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPOSITORY_URL}/releases`;
/** Public, CORS-enabled and unauthenticated; read straight from the browser. */
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases`;
