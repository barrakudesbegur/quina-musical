// The claimed cards' strip: order, warnings, "complete since song N", which ones can be checked by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { summarizeClaims } from '../../../../console/logic/claims.ts';
import type { ClaimInfo } from '../../../../../packages/ui/flow.ts';

const NOW = 1_800_000_000_000;

const claim = (over: Partial<ClaimInfo>): ClaimInfo => ({
  claimId: 'cl-1',
  round: 3,
  cardId: 1,
  kind: 'line',
  atMs: NOW,
  position: 20,
  status: 'queued',
  outcome: null,
  completeSince: null,
  warnings: [],
  markedCard: [],
  revealUntil: null,
  cueNext: false,
  ...over,
});

test('the fixture: the checking claim is current, the queued one is flagged unsold and can be checked by hand', () => {
  const s = FIXTURES.check(NOW).state;
  const summary = summarizeClaims(s.claims ?? [], s.check ?? null);
  assert.deepEqual(summary.items.map((c) => [c.cardId, c.current, c.notSold, c.canCheck]), [
    [57, true, false, false],
    [204, false, true, true],
  ]);
  assert.equal(summary.open, 2);
  assert.equal(summary.allDecided, false);
});

test('claims are listed oldest first: the first to claim wins', () => {
  const summary = summarizeClaims([claim({ claimId: 'b', atMs: NOW + 5, cardId: 2 }), claim({ claimId: 'a', atMs: NOW, cardId: 1 })], null);
  assert.deepEqual(summary.items.map((c) => c.cardId), [1, 2]);
});

test('"complete since song N" is the 1-based song number', () => {
  const [view] = summarizeClaims([claim({ completeSince: 33, outcome: 'complete', status: 'checking' })], null).items;
  assert.equal(view.completeSinceSong, 34);
  const [none] = summarizeClaims([claim({ completeSince: null })], null).items;
  assert.equal(none.completeSinceSong, null);
});

test('settled claims (valid, invalid, discarded) are counted; only a queued one can be checked by hand', () => {
  const summary = summarizeClaims(
    [
      claim({ claimId: 'a', status: 'valid' }),
      claim({ claimId: 'b', status: 'invalid' }),
      claim({ claimId: 'c', status: 'discarded' }),
      claim({ claimId: 'd', status: 'reviewing' }),
      claim({ claimId: 'e', status: 'queued' }),
    ],
    null,
  );
  assert.equal(summary.valid, 1);
  assert.equal(summary.invalid, 1);
  assert.equal(summary.open, 2);
  assert.equal(summary.allDecided, false);
  assert.deepEqual(summary.items.map((c) => c.canCheck), [false, false, false, false, true]);
  assert.equal(summarizeClaims([claim({ status: 'discarded' })], null).allDecided, true);
  assert.equal(summarizeClaims([claim({ status: 'valid' })], null).allDecided, true);
  assert.equal(summarizeClaims([], null).allDecided, false);
});

test('"claimed at song N": the 1-based number of the last counted song', () => {
  const [view] = summarizeClaims([claim({ position: 23 })], null).items;
  assert.equal(view.claimedAtSong, 24);
});

test("F64: a Quina's Check lists only the Quina's claims, never the Line's cards checked before it", () => {
  const claims = [
    claim({ claimId: 'cl-1', kind: 'line', cardId: 12, atMs: NOW, status: 'valid' }),
    claim({ claimId: 'cl-2', kind: 'line', cardId: 40, atMs: NOW + 1, status: 'invalid' }),
    claim({ claimId: 'cl-3', kind: 'bingo', cardId: 57, atMs: NOW + 9000, status: 'checking' }),
  ];
  const check = { ...FIXTURES.check(NOW).state.check!, claimId: 'cl-3', cardId: 57, kind: 'bingo' as const };
  const summary = summarizeClaims(claims, check);
  assert.deepEqual(summary.items.map((c) => c.cardId), [57], 'one card: the strip stays hidden (D110: 2 or more)');
  assert.deepEqual([summary.open, summary.valid, summary.invalid, summary.allDecided], [1, 0, 0, false]);
  // A second Quina claim: two cards, both the Quina's.
  const two = summarizeClaims([...claims, claim({ claimId: 'cl-4', kind: 'bingo', cardId: 204, atMs: NOW + 9500 })], check);
  assert.deepEqual(two.items.map((c) => [c.cardId, c.current]), [[57, true], [204, false]]);
  // The Line's own Check still lists both of its cards.
  const line = summarizeClaims(claims, { ...check, claimId: 'cl-2', cardId: 40, kind: 'line' });
  assert.deepEqual(line.items.map((c) => c.cardId), [12, 40]);
  assert.equal(line.allDecided, true);
});

test('F64: with no Check on screen (after a Back), the strip follows the newest claim: its kind, its round', () => {
  const claims = [
    claim({ claimId: 'cl-1', kind: 'line', cardId: 12, atMs: NOW, status: 'valid' }),
    claim({ claimId: 'cl-3', kind: 'bingo', cardId: 57, atMs: NOW + 9000, status: 'queued' }),
    claim({ claimId: 'cl-4', kind: 'bingo', cardId: 204, atMs: NOW + 9500, status: 'queued' }),
  ];
  assert.deepEqual(summarizeClaims(claims, null).items.map((c) => c.cardId), [57, 204]);
  // Another round's claim of the same kind never joins (the engine starts each round with none).
  const old = claim({ claimId: 'cl-0', round: 2, kind: 'bingo', cardId: 99, atMs: NOW - 60000, status: 'valid' });
  assert.deepEqual(summarizeClaims([old, ...claims], null).items.map((c) => c.cardId), [57, 204]);
});
