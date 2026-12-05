// Every page the cloud serves moves to a new deploy by itself (the user, 5 Dec 2026: "if we make a hotfix during the
// event ALL phones must get the update as soon as possible, even if the players dont refresh the screen"): the build
// comparison (packages/protocol/site-version.ts), the tries' backoff and the reload rule (packages/ui/client/
// live-update.ts), each screen's holds (the projector's, the console's), and the covers' content keys.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerBuild, metaBuild, pageBuildOf, readPageBuild, readSiteVersion } from '@quina/protocol';
import { checkDue, LIVE_UPDATE, nextCheckInMs, olderSeen, readTries, recordTry, reloadNow, rollbackConfirmed, tryDueAtMs, type Activity } from '../../../../packages/ui/client/live-update.ts';
import { readCoverIndex } from '../../../../packages/ui/data/cover-index.ts';
import { coverFiles } from '../../../../packages/ui/data/cover-source.ts';
import { projectorHolds } from '../../../stage/model/update-holds.ts';
import { consoleHolds } from '../../../console/logic/update-holds.ts';

const A = { id: 'aaaaaaaaaaaa', deployedAtMs: 1_000 };
const B = { id: 'bbbbbbbbbbbb', deployedAtMs: 2_000 };

test('a page moves only to other code from a later deploy; an unstamped page never moves', () => {
  assert.equal(isNewerBuild(A, B), true);
  assert.equal(isNewerBuild(B, A), false, 'an edge still serving the old /version.json never sends a page back');
  assert.equal(isNewerBuild(A, { ...A, deployedAtMs: 3_000 }), false, 'a deploy that changed nothing of the page: no reload');
  assert.equal(isNewerBuild(A, { id: A.id.replace('a', 'c'), deployedAtMs: 3_000 }), true, 'a rollback is a later deploy too');
  assert.equal(isNewerBuild(null, B), false);
  assert.equal(isNewerBuild(A, null), false);
});

test("an older build counts only once it stays: a rollback, never an edge's few seconds of lag", () => {
  const first = olderSeen(null, A.id, 1_000);
  assert.deepEqual(first, { id: A.id, sinceMs: 1_000 });
  assert.equal(olderSeen(first, A.id, 9_000), first, 'the same one keeps its first sighting');
  assert.deepEqual(olderSeen(first, 'cccccccccccc', 9_000), { id: 'cccccccccccc', sinceMs: 9_000 }, 'another starts over');
  assert.equal(rollbackConfirmed(first, 1_000 + LIVE_UPDATE.rollbackConfirmMs - 1), false);
  assert.equal(rollbackConfirmed(first, 1_000 + LIVE_UPDATE.rollbackConfirmMs), true);
  assert.equal(LIVE_UPDATE.rollbackConfirmMs, 30_000);
});

test('/version.json, the meta and the snapshot are read strictly', () => {
  const version = readSiteVersion({ deployedAtMs: 2_000, pages: { player: B.id, projector: 'not-hex', admin: 'cccccccccccc', other: 'dddddddddddd' } });
  assert.deepEqual(version, { deployedAtMs: 2_000, pages: { player: B.id, admin: 'cccccccccccc' } });
  assert.deepEqual(pageBuildOf(version, 'player'), B);
  assert.equal(pageBuildOf(version, 'projector'), null);
  assert.equal(readSiteVersion({ pages: {} }), null);
  assert.equal(readSiteVersion('nope'), null);
  assert.deepEqual(metaBuild(B.id, '2000'), B);
  assert.equal(metaBuild(null, '2000'), null);
  assert.equal(metaBuild(B.id, 'soon'), null);
  assert.deepEqual(readPageBuild({ id: B.id, deployedAtMs: 2_000, extra: 1 }), B);
  assert.equal(readPageBuild({ id: 'B', deployedAtMs: 2_000 }), null);
});

test('the tries for one build: the first at once, then 30 s, 1, 2, 5 and every 10 minutes; another build starts over', () => {
  const t0 = 10_000_000;
  assert.equal(tryDueAtMs(null, B.id, t0), Number.NEGATIVE_INFINITY);
  let tries = recordTry(null, B.id, t0);
  assert.deepEqual(tries, { target: B.id, count: 1, lastAtMs: t0 });
  assert.equal(tryDueAtMs(tries, B.id, t0 + 1), t0 + 30_000, 'the reloaded page is still the old code: wait');
  const waits: number[] = [];
  for (let i = 0; i < 7; i++) {
    const due = tryDueAtMs(tries, B.id, tries.lastAtMs);
    waits.push(due - tries.lastAtMs);
    tries = recordTry(tries, B.id, due);
  }
  assert.deepEqual(waits, [30_000, 60_000, 120_000, 300_000, 600_000, 600_000, 600_000], 'never a loop: at most one try per 10 minutes');
  assert.equal(tryDueAtMs(tries, 'cccccccccccc', tries.lastAtMs + 1), Number.NEGATIVE_INFINITY, 'a newer build is tried at once');
  assert.equal(tryDueAtMs(tries, B.id, tries.lastAtMs - 5), Number.NEGATIVE_INFINITY, 'a clock that went back: due');
  assert.deepEqual(readTries(JSON.stringify(tries)), tries);
  for (const bad of [null, '', '{', '[]', JSON.stringify({ target: 'x', count: 0, lastAtMs: 1 }), JSON.stringify({ target: 'x', count: 1 })]) assert.equal(readTries(bad), null, String(bad));
});

test('looking at /version.json: at most every 10 s, and about every minute with jitter', () => {
  assert.ok(checkDue(null, 0));
  assert.ok(!checkDue(1_000, 1_000 + LIVE_UPDATE.minCheckGapMs - 1));
  assert.ok(checkDue(1_000, 1_000 + LIVE_UPDATE.minCheckGapMs));
  assert.ok(checkDue(5_000, 1_000), 'a clock that went back');
  assert.equal(nextCheckInMs(0), 60_000);
  assert.ok(nextCheckInMs(0.999) < 75_000);
});

const still: Activity = { hidden: false, pressing: false, editing: false, sinceInputMs: 60_000 };
const free = { keep: false, onScreen: false };

test('the reload rule: a text field or a kept thing holds it everywhere; hidden goes at once; on screen it waits out gestures', () => {
  assert.equal(reloadNow(free, still, 3_000), true);
  assert.equal(reloadNow({ ...free, keep: true }, { ...still, hidden: true }, 3_000), false);
  assert.equal(reloadNow(free, { ...still, editing: true, hidden: true }, 3_000), false);
  assert.equal(reloadNow({ ...free, onScreen: true }, still, 3_000), false);
  assert.equal(reloadNow({ ...free, onScreen: true }, { ...still, hidden: true }, 3_000), true);
  assert.equal(reloadNow(free, { ...still, pressing: true }, 3_000), false);
  assert.equal(reloadNow(free, { ...still, sinceInputMs: 2_999 }, 3_000), false);
  assert.equal(reloadNow(free, { ...still, hidden: true, sinceInputMs: 0 }, 3_000), true);
});

test("the projector waits out a Check, a Celebration and a running Shuffle; the console never reloads mid-Check, with its pad or a dialog open", () => {
  assert.deepEqual(projectorHolds(null), free);
  assert.deepEqual(projectorHolds({ scene: 'play', shuffle: null }), free);
  for (const scene of ['check', 'celebration'] as const) assert.equal(projectorHolds({ scene, shuffle: null }).onScreen, true, scene);
  assert.equal(projectorHolds({ scene: 'roundStart', shuffle: { round: 1, startAtMs: 1, endAtMs: 2, songIds: [1, 2] } }).onScreen, true);
  assert.deepEqual(consoleHolds({ scene: 'play', padOpen: false, dialogOpen: false }), free);
  assert.equal(consoleHolds({ scene: 'check', padOpen: false, dialogOpen: false }).keep, true);
  assert.equal(consoleHolds({ scene: 'play', padOpen: true, dialogOpen: false }).keep, true);
  assert.equal(consoleHolds({ scene: 'play', padOpen: false, dialogOpen: true }).keep, true);
  assert.deepEqual(consoleHolds({ scene: 'celebration', padOpen: false, dialogOpen: false }), { keep: false, onScreen: true });
});

test("the covers' index: content-keyed names on the cloud, plain names elsewhere, none for a song it doesn't name", () => {
  const keyed = readCoverIndex(JSON.stringify({ base: '/assets/covers/', keys: { '12': '3f9a1c0b7d22', '13': 'nothex', x: '3f9a1c0b7d22' } }));
  assert.ok(keyed);
  assert.deepEqual([...keyed.keys], [[12, '3f9a1c0b7d22']]);
  assert.deepEqual(coverFiles(12, { base: '/covers/', jxl: true, keyed }), { jpg: '/assets/covers/12.3f9a1c0b7d22.jpg', jxl: '/assets/covers/12.3f9a1c0b7d22.jxl' });
  assert.equal(coverFiles(13, { base: '/covers/', jxl: true, keyed }), null, 'no key: no cover (the fallback), never a plain name');
  assert.deepEqual(coverFiles(12, { base: '/covers/', jxl: false }), { jpg: '/covers/12.jpg', jxl: null }, 'the relay');
  assert.deepEqual(coverFiles({ src: '/holdcovers/a.jpg' }, { base: '/covers/', jxl: true, keyed }), { jpg: '/holdcovers/a.jpg', jxl: null });
  for (const bad of [null, '', '{', JSON.stringify({ base: 'assets/', keys: {} }), JSON.stringify({ base: '/a/' })]) assert.equal(readCoverIndex(bad), null, String(bad));
});
