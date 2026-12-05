// The printed cards' balanced draw (apps/cards/src/balance.ts, the user's 5 Dec ask): every song on as many cards as the
// others at every number, no line sharing 3 songs with another, few songs shared between any two cards, the same cards
// from the same seed. And the fairness report's rounds (apps/cards/src/fairness.ts) follow the engine's rules: the first
// Line and Quina and their ties (game/cards.ts firstWinAt, game/shuffle.ts hasTie) and the Desgraciat's last card
// standing (standingRun, D180).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BalanceError, balancedSides } from '../../../cards/src/balance.ts';
import { roundOutcome, structure, winSpread } from '../../../cards/src/fairness.ts';
import { firstWinAt, standingRun, type Card } from '../../engine/src/game/cards.ts';
import { seededQueue } from '../../engine/src/game/shuffle.ts';

const pool = Array.from({ length: 70 }, (_, i) => i + 1);
const normal = balancedSides({ songs: pool, amount: 450, seed: 'test-normal' });

test('the same songs and seed give the same cards; another seed, other cards', () => {
  assert.deepEqual(balancedSides({ songs: pool, amount: 40, seed: 'test-normal' }), normal.slice(0, 40), 'a shorter run is the same first cards');
  assert.notDeepEqual(balancedSides({ songs: pool, amount: 40, seed: 'other' }), normal.slice(0, 40));
});

test('every side: 3 lines of 4 different songs from the pool', () => {
  for (const side of normal) {
    assert.deepEqual(side.map((l) => l.length), [4, 4, 4]);
    const ids = side.flat();
    assert.equal(new Set(ids).size, 12);
    assert.ok(ids.every((id) => pool.includes(id)));
  }
});

test('balanced at every number, no line shares 3 songs with another, two cards share at most 5 songs', () => {
  const st = structure(pool, normal);
  assert.ok(st.songMax - st.songMin <= 1, `450 cards: each song on ${st.songMin}–${st.songMax} cards`);
  assert.ok(st.worstPrefixGap <= 2, `after any card, the most and least used songs differ by ${st.worstPrefixGap}`);
  assert.equal(st.linePairs3, 0);
  assert.ok(st.maxShared <= 5, `two cards share ${st.maxShared} songs`);
  assert.ok((st.firstPairRepeat ?? Infinity) >= 30, `the first ${(st.firstPairRepeat ?? 0) - 1} cards have no pair of songs twice in a line`);
});

test('the run fails, printing nothing, when the pool is too small or the rules can\'t be kept', () => {
  assert.throws(() => balancedSides({ songs: pool.slice(0, 11), amount: 1, seed: 's' }), BalanceError);
  assert.throws(() => balancedSides({ songs: pool.slice(0, 16), amount: 20, seed: 's', maxShared: 2 }), /card \d+ of 20: no draw keeps the rules/);
  assert.throws(() => balancedSides({ songs: [1, 1, ...pool.slice(2, 14)], amount: 1, seed: 's' }), /listed twice/);
});

test('fits refuses a side, and taken hears each side as it is kept', () => {
  const refused = new Set<string>();
  const kept: number[] = [];
  const key = (lines: number[][]) => lines.flat().sort((a, b) => a - b).join(',');
  const first = balancedSides({ songs: pool, amount: 1, seed: 'test-normal' })[0];
  refused.add(key(first));
  const sides = balancedSides({ songs: pool, amount: 3, seed: 'test-normal', fits: (lines) => !refused.has(key(lines)), taken: (_, i) => kept.push(i) });
  assert.notEqual(key(sides[0]), key(first));
  assert.deepEqual(kept, [0, 1, 2]);
});

test("the report's rounds follow the engine: the first Line and Quina, their ties, the last card standing", () => {
  const sides = normal.slice(0, 60);
  const cards: Card[] = sides.map((lines, i) => ({ id: i, type: 'normal', lines }));
  let ties = 0;
  for (let k = 0; k < 400; k++) {
    const queue = seededQueue(pool, 1234, k);
    const got = roundOutcome(pool, sides, queue);
    const line = firstWinAt(cards, queue, 'line')!;
    const quina = firstWinAt(cards, queue, 'bingo')!;
    assert.equal(got.line, line.index);
    assert.equal(got.lineCards, line.cardIds.length);
    assert.equal(got.lineCard, line.cardIds[0]);
    assert.equal(got.quina, quina.index);
    assert.equal(got.quinaCards, quina.cardIds.length);
    assert.equal(got.quinaCard, quina.cardIds[0]);
    assert.equal(got.lastStanding, standingRun(cards, queue).lastCardId ?? -1);
    if (line.cardIds.length > 1 || quina.cardIds.length > 1) ties++;
  }
  assert.ok(ties > 0, 'some rounds tie, so the tie counts are checked too');
});

test('winSpread: equal wins are perfectly fair; the noise ratio is about 1 for chance alone', () => {
  assert.deepEqual(winSpread([5, 5, 5, 5]).cv, 0);
  const s = winSpread([90, 110, 100, 95, 105, 100]);
  assert.equal(s.expected, 100);
  assert.equal(s.min, 90);
  assert.equal(s.max, 110);
  assert.ok(Math.abs(s.noiseCv - Math.sqrt(100 * (5 / 6)) / 100) < 1e-12);
});
