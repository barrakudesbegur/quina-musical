// Admin's «L'app del Mac» (Eines, D379): the download is the dmg the release workflow publishes on `mac-latest`, in
// this repository, and the releases page is beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MANAGE_CONFIG } from '../../../../admin/config.ts';
import { S } from '../../../../admin/strings.ts';

const REPO = path.resolve(import.meta.dirname, '../../../../..');
const read = (f: string) => fs.readFileSync(path.join(REPO, f), 'utf8');

test('the download is the release workflow’s dmg on mac-latest, in this repository', () => {
  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: REPO, encoding: 'utf8' }).trim();
  const repo = /github\.com[:/](.+?\/.+?)(\.git)?$/.exec(remote)?.[1];
  assert.ok(repo, `origin is on GitHub (${remote})`);
  assert.equal(MANAGE_CONFIG.macApp.releasesUrl, `https://github.com/${repo}/releases`);
  assert.equal(MANAGE_CONFIG.macApp.downloadUrl, `https://github.com/${repo}/releases/download/mac-latest/QuinaMusical.dmg`);
  // The workflow uploads exactly that file to exactly that release.
  const workflow = read('.github/workflows/mac-release.yml');
  assert.match(workflow, /gh release upload mac-latest "\$WORK\/QuinaMusical\.dmg" --clobber/);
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
