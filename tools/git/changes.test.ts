import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedWorktrees, merge, reviewable, type PR } from './changes.ts';

const head = 'a'.repeat(40);
const feature: PR = {
  id: 'PR_1', headRefOid: head, headRefName: 'codex/music', number: 1, title: '🤖 Music', url: '',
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

const second = 'b'.repeat(40);
const read = (number: number) => ({ ...feature, number, id: 'PR_' + number, headRefOid: number === 1 ? head : second });
const empty = () => new Set<number>();

test('queue one or more exact revisions in the requested order', () => {
  for (const ids of [[1], [5, 4, 3, 2, 1]]) {
    const submitted: PR[] = [];
    merge(ids.flatMap(n => [String(n), read(n).headRefOid]), read, p => submitted.push(p), empty);
    assert.deepEqual(submitted, ids.map(read));
  }
});

test('a bad selection or inactive queue makes no submissions', () => {
  const submitted: PR[] = [];
  const submit = (p: PR) => submitted.push(p);
  const batch = ['1', head, '2', second];
  for (const args of [[], ['1', head, '2'], ['1', head, '1', head], ['1', head, '2', head]]) {
    assert.throws(() => merge(args, read, submit, empty));
  }
  for (const change of [{ isDraft: true }, { labels: [{ name: 'blocked' }] }, { autoMergeRequest: {} }]) {
    assert.throws(() => merge(batch, n => n === 2 ? { ...read(n), ...change } : read(n), submit, empty));
  }
  assert.throws(() => merge(batch, read, submit, () => null));
  assert.throws(() => merge(batch, read, submit, () => new Set([2])));
  assert.deepEqual(submitted, []);
});

test('an uncertain submission stops the batch without retries or rollback', () => {
  const attempted: number[] = [];
  assert.throws(() => merge(['1', head, '2', second, '3', second], read, p => {
    attempted.push(p.number);
    if (p.number === 2) throw new Error('timeout');
  }, empty), /Stopped at #2/);
  assert.deepEqual(attempted, [1, 2]);
});

test('a later PR blocked during submission is left out even at the same SHA', () => {
  const submitted: number[] = [];
  const refresh = (n: number) => ({
    ...read(n), labels: submitted.length && n === 2 ? [{ name: 'blocked' }] : [],
  });
  assert.throws(() => merge(['1', head, '2', second], refresh, p => submitted.push(p.number), empty), /Stopped at #2/);
  assert.deepEqual(submitted, [1]);
});
