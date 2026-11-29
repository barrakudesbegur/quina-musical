// The Mac app's stable links (D379): Admin's download and every app's Sparkle feed. The repository has GitHub's
// immutable releases on, so no fixed release can take each version's files: /mac/QuinaMusical.dmg and /mac/appcast.xml
// redirect to the newest versioned release, `mac-v<version>`, whose files never change. The version is
// apps/mac/package.json's, read when the Worker is built (no GitHub API at run time), so the cloud is deployed only
// once that version's release workflow has succeeded (docs/requirements/operations.md): before, these would 404.
import macPackage from '../../../mac/package.json' with { type: 'json' };

/** The Mac app's version this build of the Worker redirects to. */
export const MAC_VERSION: string = macPackage.version;
/** The tag, and the release, the workflow (.github/workflows/mac-release.yml) creates for that version. */
export const MAC_RELEASE_TAG = `mac-v${MAC_VERSION}`;
export const MAC_RELEASES_URL = 'https://github.com/barrakudesbegur/quina-musical/releases';
/** The two files on each release, by their path on the cloud. */
export const MAC_FILES: Readonly<Record<string, string>> = Object.freeze({
  '/mac/QuinaMusical.dmg': 'QuinaMusical.dmg',
  '/mac/appcast.xml': 'appcast.xml',
});
/** Short, so a new release reaches the apps and Admin within minutes of a deploy. */
export const MAC_REDIRECT_CACHE_CONTROL = 'public, max-age=300';

/** Where a /mac/ path redirects, or null. */
export function macReleaseUrl(pathname: string): string | null {
  const file = Object.hasOwn(MAC_FILES, pathname) ? MAC_FILES[pathname] : undefined;
  return file ? `${MAC_RELEASES_URL}/download/${MAC_RELEASE_TAG}/${file}` : null;
}
