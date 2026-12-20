import test from 'node:test';
import assert from 'node:assert/strict';
import { checkScope, eligible, linkedWorktrees, manifest, versionOnly, type PR } from './changes.ts';

const head = 'a'.repeat(40);
const feature: PR = {
  headRefOid: head, headRefName: 'codex/music', number: 1, title: '🤖 Music', url: '', body: '',
  state: 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: 'main', mergeCommit: null,
  labels: [{ name: 'approved' }],
};

test('a PR label cannot transfer approval to a later push', () => {
  assert(eligible(feature, head));
  assert(!eligible({ ...feature, headRefOid: 'b'.repeat(40) }, head));
  assert(!eligible(feature, null));
  assert(!eligible({ ...feature, labels: [] }, head));
});

test('paused, blocked, draft, closed, external and integration changes stay out', () => {
  for (const change of [
    { isDraft: true }, { state: 'CLOSED' }, { state: 'MERGED' }, { isCrossRepository: true },
    { baseRefName: 'dev' }, { headRefName: 'codex/release-1' },
    ...['paused', 'blocked'].map(name => ({ labels: [...feature.labels, { name }] })),
  ]) assert(!eligible({ ...feature, ...change }, head));
});

test('batch handoff requires distinct PRs and full revisions', () => {
  const item = 'Include #12 ' + head;
  assert.deepEqual(manifest('🤖 Batch\r\n' + item + '\r\nDetails'), [{ n: 12, head }]);
  assert.throws(() => manifest(item.slice(0, -1)));
  assert.throws(() => manifest(item + '\n' + item));
  assert.throws(() => manifest(''));
});

test('a version cut cannot introduce code or lower the published version', () => {
  const before = '{"version":"0.1.9","name":"@quina/mac"}';
  const after = before.replace('1.9', '1.10');
  const lock = (pkg: string) => JSON.stringify({ packages: { 'apps/mac': JSON.parse(pkg) } });
  versionOnly(before, after, lock(before), lock(after));
  assert.throws(() => versionOnly(after, before, lock(after), lock(before)));
  assert.throws(() => versionOnly(before, after.replace('mac', 'unrelated'), lock(before), lock(after)));
  assert.throws(() => versionOnly(before, after, lock(before), lock(before)));
});

test('a stacked feature cannot silently integrate an unselected PR', () => {
  const draft = { ...feature, number: 2, headRefOid: 'b'.repeat(40), isDraft: true };
  const open = [feature, draft];
  checkScope(open, [1], new Set([head]));
  assert.throws(() => checkScope(open, [1], new Set([head, draft.headRefOid])), /unselected PR #2/);
});

test('worktree inventory distinguishes the primary checkout, open PR heads and local exceptions', () => {
  const primary = 'worktree /project\0HEAD ' + head + '\0branch refs/heads/main\0\0';
  const linked = 'worktree /a b\0HEAD ' + head + '\0branch refs/heads/codex/music\0\0';
  const detached = 'worktree /old\0HEAD ' + head + '\0detached\0locked active preview\0\0';
  assert.deepEqual(linkedWorktrees(primary, []), []);
  assert.deepEqual(linkedWorktrees(primary + linked + detached, [feature]), [
    '"/a b" codex/music aaaaaaaaaa #1 same HEAD',
    '"/old" detached aaaaaaaaaa locked',
  ]);
  assert.match(linkedWorktrees(primary + linked, [{ ...feature, headRefOid: 'b'.repeat(40) }])[0]!, /different HEAD/);
  assert.match(linkedWorktrees(primary + linked, [{ ...feature, isCrossRepository: true }])[0]!, /no open PR/);
  assert.match(linkedWorktrees(primary + detached.replace('locked active preview', 'prunable missing'), [])[0]!, /prunable/);
});
