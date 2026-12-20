import test from 'node:test';
import assert from 'node:assert/strict';
import { currentChecks } from './priority.ts';
import { checkVersion, currentWorker, deployedWorker, sessionOnly } from './production.ts';

const id = 'a'.repeat(36);
const run = { workflowName: 'CI', status: 'queued', conclusion: '', event: 'pull_request',
  headSha: 'a'.repeat(40), headBranch: 'codex/one', databaseId: 10 };
const pr = { headRefName: run.headBranch, headRefOid: run.headSha, isDraft: false, isCrossRepository: false };

test('only current checks of open same-repo PRs yield to a release', () => {
  assert(currentChecks(run, [pr], [run]));
  for (const change of [{ event: 'push' }, { event: 'workflow_dispatch' }, { workflowName: 'Mac release' }])
    assert(!currentChecks({ ...run, ...change }, [pr], [run]));
  for (const change of [{ isCrossRepository: true }, { isDraft: true }, { headRefOid: 'b'.repeat(40) }])
    assert(!currentChecks(run, [{ ...pr, ...change }], [run]));
  assert(!currentChecks(run, [], []));
  assert(!currentChecks(run, [pr], [{ ...run, databaseId: 11 }]));
});

test('reject a split rollout and select the newest Worker regardless of API ordering', () => {
  const active = { created_on: '2026-12-01', versions: [{ percentage: 100, version_id: id }] };
  const old = { created_on: '2026-11-30', versions: [] };
  assert.equal(currentWorker([old, active]), id);
  assert.equal(currentWorker([active, old]), id);
  assert.throws(() => currentWorker([]));
  assert.throws(() => currentWorker([{ ...active, versions: [{ percentage: 50, version_id: id }] }]));
});

test('require exactly one successful quina-cloud deployment receipt', () => {
  const receipt = JSON.stringify({ type: 'deploy', worker_name: 'quina-cloud', version_id: id });
  assert.equal(deployedWorker('{}\n' + receipt + '\n'), id);
  for (const invalid of ['', '{}', receipt.replace('quina-cloud', 'staging'), receipt + '\n' + receipt, receipt.replace(id, '')])
    assert.throws(() => deployedWorker(invalid));
});

test('compare Mac releases numerically and refuse downgrades', () => {
  assert(checkVersion('0.1.10', '0.1.9'));
  assert(!checkVersion('0.1.10', '0.1.10'));
  assert.throws(() => checkVersion('0.1.9', '0.1.10'));
  assert.throws(() => checkVersion('latest', '0.1.10'));
});

test('an interrupted Wrangler session is distinguishable from a deploy receipt', () => {
  const started = JSON.stringify({ type: 'wrangler-session' });
  assert(sessionOnly(started));
  assert(!sessionOnly(started + '\n{"type":"deploy"}'));
  assert(!sessionOnly('{"type":"unexpected"}'));
  assert.throws(() => sessionOnly('{'));
  assert.throws(() => deployedWorker(started));
});
