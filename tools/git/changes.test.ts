import test from 'node:test';
import assert from 'node:assert/strict';
import { eligible, manifest, type PR } from './changes.ts';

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
