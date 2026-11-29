// The Mac app's stable links (D379): the Worker redirects /mac/ to the release the workflow creates for
// apps/mac/package.json's version, and the app's feed and Admin's download are those links on this cloud's name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MAC_RELEASE_TAG, MAC_VERSION, macReleaseUrl } from '../../src/domain/mac-release.ts';

const CLOUD = path.resolve(import.meta.dirname, '../..');
const REPO = path.resolve(CLOUD, '../..');
const read = (f: string) => fs.readFileSync(path.join(REPO, f), 'utf8');

test("the Worker's version is apps/mac/package.json's", () => {
  const mac = JSON.parse(read('apps/mac/package.json')) as { version: string };
  assert.match(mac.version, /^\d+\.\d+\.\d+$/);
  assert.equal(MAC_VERSION, mac.version);
  assert.equal(MAC_RELEASE_TAG, `mac-v${mac.version}`);
});

test('the redirects target the tag the release workflow creates, with both files on it', () => {
  const workflow = read('.github/workflows/mac-release.yml');
  // The workflow runs only for a tag that is apps/mac/package.json's version, and creates the release of that tag.
  assert.match(workflow, /version=\$\(node -p "require\('\.\/apps\/mac\/package\.json'\)\.version"\)\n\s+if \[ "\$GITHUB_REF_NAME" != "mac-v\$version" \]; then/);
  assert.match(workflow, /gh release create "\$GITHUB_REF_NAME" "\$WORK\/QuinaMusical\.dmg" "\$WORK\/appcast\/appcast\.xml" --verify-tag/);
  assert.match(workflow, /dmg_url="\$GITHUB_SERVER_URL\/\$GITHUB_REPOSITORY\/releases\/download\/\$GITHUB_REF_NAME\/QuinaMusical\.dmg"/);
  const github = 'https://github.com/barrakudesbegur/quina-musical/releases/download';
  assert.equal(macReleaseUrl('/mac/QuinaMusical.dmg'), `${github}/${MAC_RELEASE_TAG}/QuinaMusical.dmg`);
  assert.equal(macReleaseUrl('/mac/appcast.xml'), `${github}/${MAC_RELEASE_TAG}/appcast.xml`);
  for (const p of ['/mac/', '/mac/toString', '/mac/hasOwnProperty', '/QuinaMusical.dmg']) assert.equal(macReleaseUrl(p), null, p);
});

test("the app's feed and Admin's download are these links on the cloud's name; the Worker runs for them", () => {
  const wrangler = read('apps/cloud/wrangler.jsonc');
  const host = /"pattern": "([^"]+)", "custom_domain": true/.exec(wrangler)?.[1];
  assert.equal(host, 'quina.barrakudesbegur.org');
  assert.match(read('apps/mac/tools/bundle.ts'), new RegExp(`export const SPARKLE_FEED_URL = 'https://${host}/mac/appcast\\.xml';`));
  assert.match(read('apps/admin/config.ts'), new RegExp(`downloadUrl: 'https://${host}/mac/QuinaMusical\\.dmg',`));
  // Static assets come first otherwise, and the player's page would answer a browser's download (SPA fallback).
  assert.match(wrangler, /"run_worker_first": \[[^\]]*"\/mac\/\*"[^\]]*\]/);
});
