import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedWorktrees, reviewable, type PR } from './changes.ts';

const head = 'a'.repeat(40);
const feature: PR = {
  headRefOid: head, headRefName: 'codex/music', number: 1, title: '🤖 Music', url: '',
  state: 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: 'main', autoMergeRequest: null,
  labels: [],
};

test('merge requests bind an open local PR to the exact reviewed commit', () => {
  reviewable(feature, head);
  for (const change of [
    { state: 'CLOSED' }, { state: 'MERGED' }, { isCrossRepository: true },
    { baseRefName: 'dev' }, { headRefOid: 'b'.repeat(40) }, { autoMergeRequest: {} },
    { labels: [{ name: 'blocked' }] },
  ]) assert.throws(() => reviewable({ ...feature, ...change }, head));
  assert.throws(() => reviewable({ ...feature, headRefOid: 'abc' }, 'abc'));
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
