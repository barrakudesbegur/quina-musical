// Runs on the prepared Mac. Gate, signing, deployment and live verification
// are distinct milestones. A stopped run never implies successful publication.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gh, git, resumeChecks, startChecks } from './priority.ts';

const site = 'https://quina.barrakudesbegur.org';
const json = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' });
const lock = () => {
  assert(process.env.CODEX_THREAD_ID, 'Set a stable release owner ID.');
  run('sh', 'tools/git/release.sh', 'check');
};
function pinned(head: string, snapshot = false) {
  lock();
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain', '-uall'), '', 'Release checkout must be clean.');
  git('fetch', 'origin', 'main');
  if (snapshot) git('merge-base', '--is-ancestor', head, 'origin/main');
  else assert.equal(git('rev-parse', 'origin/main'), head, 'main moved. Reconcile before publishing.');
}
interface Deployment { created_on: string; versions: { percentage: number; version_id: string }[] }
export function currentWorker(history: Deployment[]) {
  const latest = history.toSorted((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on))[0];
  assert(latest && latest.versions.length === 1 && latest.versions[0]!.percentage === 100, 'Unknown or split Worker deployment.');
  const id = latest.versions[0]!.version_id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  return id;
}
function worker() {
  return currentWorker(JSON.parse(execFileSync('../../node_modules/.bin/wrangler',
    ['deployments', 'list', '--name', 'quina-cloud', '--json'], { cwd: 'apps/cloud', encoding: 'utf8' })));
}
async function live(route: string, redirect: 'manual' | 'follow' = 'follow') {
  return fetch(site + route, { redirect, signal: AbortSignal.timeout(20000), cache: 'no-store' });
}
async function feed() {
  const response = await live('/mac/appcast.xml', 'manual');
  const version = response.headers.get('location')?.match(/\/download\/mac-v(\d+\.\d+\.\d+)\/appcast.xml$/)?.[1];
  assert(version, 'Unrecognised live appcast.');
  return version;
}
export function checkVersion(version: string, previous: string) {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert(version.localeCompare(previous, 'en', { numeric: true }) >= 0, 'Never downgrade a live Mac.');
  return version !== previous;
}
async function signedMac(head: string, tag: string) {
  const ref = 'refs/tags/' + tag;
  if (!git('ls-remote', 'origin', ref)) {
    pinned(head, true);
    if (!git('tag', '--list', tag)) git('tag', '-a', tag, head, '-m', '🤖 Release ' + tag);
    assert.equal(git('rev-parse', tag + '^{}'), head);
    git('push', 'origin', ref);
  }
  git('fetch', 'origin', 'tag', tag);
  assert.equal(git('rev-parse', tag + '^{}'), head, 'Tag already belongs to another commit.');
  for (let i = 0; i < 30; i++) {
    const list: {databaseId: number; headBranch: string; headSha: string}[] = JSON.parse(gh('run', 'list',
      '--workflow', 'mac-release.yml', '--limit', '10', '--json', 'databaseId,headBranch,headSha'));
    const match = list.find(r => r.headBranch === tag && r.headSha === head);
    if (match) {
      run('gh', 'run', 'watch', String(match.databaseId), '--exit-status', '--compact');
      const release = JSON.parse(gh('release', 'view', tag, '--json', 'isDraft,assets'));
      assert(!release.isDraft);
      for (const name of ['appcast.xml', 'QuinaMusical.dmg'])
        assert(release.assets.some((a: {name: string; size: number}) => a.name === name && a.size > 0));
      return;
    }
    await delay(5000);
  }
  throw new Error('Tag exists but no matching signing run. Reconcile before retrying.');
}
async function verify(version: string, deployed: string) {
  run('npm', 'run', 'verify-live', '-w', '@quina/cloud', '--', '--repeat', '4', '--every', '60');
  assert.equal(worker(), deployed);
  assert.equal(await feed(), version);
  const appcast = await live('/mac/appcast.xml');
  assert(appcast.ok && (await appcast.text()).includes('<sparkle:version>' + version + '</sparkle:version>'));
  const dmg = await live('/mac/QuinaMusical.dmg', 'manual');
  const url = 'https://github.com/barrakudesbegur/quina-musical/releases/download/mac-v' + version + '/QuinaMusical.dmg';
  assert.equal(dmg.headers.get('location'), url);
  assert((await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20000) })).ok);
  assert.deepEqual(await (await live('/version.json?verify=' + Date.now())).json(), json('apps/cloud/dist/version.json'));
}
async function checks(head: string) {
  const id = startChecks(head);
  const jobs = [['npm', 'run', 'gate'], ['gh', 'run', 'watch', id, '--exit-status', '--compact']];
  const results = await Promise.allSettled(jobs.map(async ([cmd, ...args]) => {
    const child = spawn(cmd!, args, { stdio: 'inherit' });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, cmd + ' checks failed');
  }));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
}
export function sessionOnly(output: string) {
  return output.trim().split('\n').every(line => JSON.parse(line).type === 'wrangler-session');
}
export function deployedWorker(output: string) {
  const events = output.trim().split('\n').map(line => JSON.parse(line))
    .filter(x => x.type === 'deploy' && x.worker_name === 'quina-cloud');
  assert.equal(events.length, 1, 'Expected one Wrangler deployment record.');
  const id: string = events[0].version_id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  return id;
}

const stateDir = () => path.resolve(git('rev-parse', '--git-common-dir'), 'quina-production');
const markerFor = (head: string) => 'production-' + head.slice(0, 12);
async function publish(head: string, previous: string) {
  assert(!fs.existsSync(stateDir()), 'An earlier rollout needs recovery. Inspect before resuming.');
  assert(!git('tag', '--list', markerFor(head)), 'Check the existing production tag first.');
  assert(!git('ls-remote', 'origin', 'refs/tags/' + markerFor(head)), 'Already released.');
  pinned(head);
  assert.equal(worker(), previous, 'Worker changed since preflight.');
  const version = json('apps/mac/package.json').version;
  const before = await feed();
  const bump = checkVersion(version, before);
  const tag = 'mac-v' + version;
  git('fetch', 'origin', '--tags');
  if (!bump) {
    git('merge-base', '--is-ancestor', tag, head);
    assert(!git('diff', '--name-only', tag, head, '--', 'apps/mac', 'apps/show', 'apps/stage', 'apps/console', 'packages',
      'apps/admin', 'apps/player', 'apps/cloud/laptop', 'data/repertoires', 'data/projectors.json', 'package-lock.json',
      ':(exclude)**/*.md', ':(exclude)**/*.test.ts', ':(exclude)apps/show/tools/preview.ts',
      ':(exclude)apps/mac/Tests/**', ':(exclude)apps/show/tests/**'), 'Mac sources changed. Prepare the version PR first.');
  }
  for (const file of ['cards.json', 'card-types.json']) json('data/media/2026/cards/' + file);
  try { await checks(head); } finally { resumeChecks(); }
  pinned(head);
  fs.mkdirSync(stateDir(), { mode: 0o700 });
  fs.writeFileSync(path.join(stateDir(), 'plan.json'), JSON.stringify({ head, previous, before, version }));
  await resume(head);
}

// Only a successful gate creates this checkpoint. Later merges belong to the
// next release. Recheck the live deployment even if a separate clone is active.
async function resume(head: string) {
  pinned(head, true);
  const dir = stateDir();
  const plan = json(path.join(dir, 'plan.json'));
  assert.equal(plan.head, head);
  const { previous, before, version } = plan;
  assert.equal(json('apps/mac/package.json').version, version);
  const tag = 'mac-v' + version;
  const output = path.join(dir, 'wrangler.ndjson');
  if (fs.existsSync(output) && sessionOnly(fs.readFileSync(output, 'utf8'))) {
    assert.equal(worker(), previous, 'Interrupted Wrangler session. Inspect the live Worker before retrying.');
    assert.equal(await feed(), before);
    fs.renameSync(output, output + '.interrupted');
  }
  if (!fs.existsSync(output)) {
    assert.equal(worker(), previous);
    assert.equal(await feed(), before);
    if (checkVersion(version, before)) await signedMac(head, tag);
    pinned(head, true);
    assert.equal(await feed(), before);
    assert.equal(worker(), previous);
    run('npm', 'run', 'build');
    pinned(head, true);
    process.env.QUINA_REPERTOIRE = '2026';
    process.env.QUINA_STRICT_DEPLOY = '1';
    process.env.QUINA_LIVE_ORIGIN = site;
    process.env.QUINA_EXPECTED_WORKER = previous;
    delete process.env.WRANGLER_OUTPUT_FILE_PATH;
    process.env.QUINA_RECEIPT = output;
    run('npm', 'run', 'deploy', '-w', '@quina/cloud');
  }
  const deployed = deployedWorker(fs.readFileSync(output, 'utf8'));
  assert.notEqual(deployed, previous);
  assert.equal(worker(), deployed);
  console.log('Worker', previous, '→', deployed, 'verification pending');
  await verify(version, deployed);
  lock();
  const marker = markerFor(head);
  const note = '🤖 Verified ' + tag + ' and Worker ' + deployed + ' (previous ' + previous + ')';
  if (!git('tag', '--list', marker)) git('tag', '-a', marker, head, '-m', note);
  assert.equal(git('rev-parse', marker + '^{}'), head);
  assert.equal(git('tag', '--list', marker, '--format=%(contents:subject)'), note);
  git('push', 'origin', 'refs/tags/' + marker);
  assert.equal(git('ls-remote', 'origin', 'refs/tags/' + marker + '^{}').split('\t')[0], head);
  fs.rmSync(output + '.interrupted', { force: true });
  fs.unlinkSync(output);
  fs.unlinkSync(path.join(dir, 'plan.json'));
  fs.rmdirSync(dir);
  console.log('Verified production', marker, head, deployed);
}
if (import.meta.main) {
  const [cmd, head, previous] = process.argv.slice(2);
  if (cmd === 'inspect') {
    console.log('Worker', worker(), 'Mac', await feed());
    if (fs.existsSync(stateDir())) console.log('Verification pending', json(path.join(stateDir(), 'plan.json')));
  } else if (cmd === 'resume-checks') { lock(); resumeChecks(); }
  else if (cmd === 'resume' && head) await resume(head);
  else if (cmd === 'deploy-worker') {
    const cwd = process.cwd();
    process.chdir(path.resolve(import.meta.dirname, '../..'));
    run('sh', 'tools/git/release.sh', 'check');
    if (process.env.QUINA_EXPECTED_WORKER) {
      delete process.env.WRANGLER_OUTPUT_FILE_PATH;
      lock();
      assert.equal(worker(), process.env.QUINA_EXPECTED_WORKER);
      assert(process.env.QUINA_RECEIPT);
      process.env.WRANGLER_OUTPUT_FILE_PATH = process.env.QUINA_RECEIPT;
    }
    process.chdir(cwd);
    run('wrangler', 'deploy');
  } else {
    assert(cmd === 'publish' && head && previous, 'Use inspect, resume-checks, resume SHA or publish FULL_MAIN_SHA PREVIOUS_WORKER_ID');
    lock();
    await publish(head, previous);
  }
}
