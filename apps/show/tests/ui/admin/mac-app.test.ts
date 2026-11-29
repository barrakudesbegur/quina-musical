// Admin's «L'app del Mac» (Eines, D379): the download is the cloud's /mac/QuinaMusical.dmg, which redirects to the dmg
// the release workflow publishes on the newest `mac-vX.Y.Z`, in this repository, and the releases page is beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MANAGE_CONFIG } from '../../../../admin/config.ts';
import { S } from '../../../../admin/strings.ts';
import { MAC_RELEASES_URL, macReleaseUrl } from '../../../../cloud/src/domain/mac-release.ts';

const REPO = path.resolve(import.meta.dirname, '../../../../..');
const read = (f: string) => fs.readFileSync(path.join(REPO, f), 'utf8');

test('the download is the cloud’s redirect to the release workflow’s dmg, in this repository', () => {
  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: REPO, encoding: 'utf8' }).trim();
  const repo = /github\.com[:/](.+?\/.+?)(\.git)?$/.exec(remote)?.[1];
  assert.ok(repo, `origin is on GitHub (${remote})`);
  assert.equal(MANAGE_CONFIG.macApp.releasesUrl, `https://github.com/${repo}/releases`);
  assert.equal(MAC_RELEASES_URL, MANAGE_CONFIG.macApp.releasesUrl, 'the cloud redirects into this repository');
  const download = new URL(MANAGE_CONFIG.macApp.downloadUrl);
  assert.equal(download.href, 'https://quina.barrakudesbegur.org/mac/QuinaMusical.dmg');
  const version = (JSON.parse(read('apps/mac/package.json')) as { version: string }).version;
  assert.equal(macReleaseUrl(download.pathname), `https://github.com/${repo}/releases/download/mac-v${version}/QuinaMusical.dmg`);
  // The workflow publishes exactly that file on exactly that release.
  const workflow = read('.github/workflows/mac-release.yml');
  assert.match(workflow, /gh release create "\$GITHUB_REF_NAME" "\$WORK\/QuinaMusical\.dmg" /);
});

test('Eines shows the block, its help line and both links', () => {
  const panel = read('apps/admin/components/ToolsPanel.svelte');
  assert.match(panel, /\{S\.tools\.macAppTitle\}/);
  assert.match(panel, /\{S\.tools\.macAppHelp\}/);
  assert.match(panel, /<a href=\{MANAGE_CONFIG\.macApp\.downloadUrl\}>\{S\.tools\.macAppDownload\}<\/a>/);
  assert.match(panel, /<a href=\{MANAGE_CONFIG\.macApp\.releasesUrl\} target="_blank" rel="noopener">\{S\.tools\.macAppReleases\}<\/a>/);
  assert.equal(S.tools.macAppTitle, "L'app del Mac");
  assert.equal(S.tools.macAppDownload, "Descarrega l'app per a Mac");
  assert.equal(S.tools.macAppReleases, 'Què hi ha de nou');
});
