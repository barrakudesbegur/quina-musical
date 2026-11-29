// The Check's ribbon (ANIMATIONS.md `check`; D315, D316, D334, D340): the one place a phone shows a Check and its
// result, the same on every phone. Each state, its words and what ends it; no Celebration screen and no «potra».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nextRibbon, type Ribbon } from '../../../../player/logic/ribbon.ts';
import { emptyPublicState, type PublicCheck, type PublicRound, type PublicState, type PublicWinner } from '../../../../player/feed/public.ts';
import { S } from '../../../../player/strings.ts';

const T = 1_000_000;
const round = (number = 3, kind: PublicRound['kind'] = 'normal'): PublicRound => ({
  number,
  kind,
  cardType: 'normal',
  startedAtMs: 0,
  lineConfirmed: false,
  ended: false,
  landings: [{ position: 0, songId: 5, atMs: 0 }],
});
const at = (patch: Partial<PublicState> = {}): PublicState => ({
  ...emptyPublicState('26'),
  gameId: 'g',
  scene: 'play',
  link: { online: true, sinceMs: 0 },
  rounds: [round()],
  ...patch,
});
const check = (result: PublicCheck['result'], kind: PublicCheck['kind'] = 'line', cardId = 332): Partial<PublicState> => ({
  scene: 'check',
  check: { round: 3, cardId, kind, result },
});
const win = (kind: PublicWinner['kind'], cardIds = [332]): PublicWinner => ({ round: 3, kind, cardIds });
/** Steps the ribbon through states in order, each at its time: what it shows after each one. */
function walk(steps: [PublicState, number][]): (Ribbon | null)[] {
  let r: Ribbon | null = null;
  return steps.map(([state, now]) => (r = nextRibbon(r, state, now)));
}
const shown = (r: Ribbon | null) => r && [r.result, r.kind, r.cardId];

test('the words: «Comprovant», then «… incorrecta!» or «… correcta!», «Tenim desgraciat!»; the number apart', () => {
  assert.equal(S.checking, 'Comprovant');
  assert.deepEqual(S.checkInvalid, { line: 'Línia incorrecta!', bingo: 'Quina incorrecta!', standing: 'Quina incorrecta!' });
  assert.deepEqual(S.checkValid, { line: 'Línia correcta!', bingo: 'Quina correcta!', standing: 'Tenim desgraciat!' });
  assert.equal(S.cardNumber(332), '#332');
});

test('«Comprovant #332» while the card is checked; a discarded Check takes it away', () => {
  const [pending, gone] = walk([
    [at(check('pending')), T],
    [at(), T + 1000],
  ]);
  assert.deepEqual(shown(pending), ['pending', 'line', 332]);
  assert.equal(gone, null, 'no result: nothing stays');
});

test('a failed Check: red until the next Spin starts, not before', () => {
  const spin = { startAtMs: T + 9000, landAtMs: T + 15000 };
  const steps = walk([
    [at(check('pending', 'bingo')), T],
    [at(check('invalid', 'bingo')), T + 1000],
    [at(), T + 2000], // back to play: the public Check is gone
    [at({ spin }), T + 3000], // the next Spin is announced, not started
    [at({ spin }), T + 9000], // it starts
  ]);
  assert.deepEqual(steps.map(shown), [
    ['pending', 'bingo', 332],
    ['invalid', 'bingo', 332],
    ['invalid', 'bingo', 332],
    ['invalid', 'bingo', 332],
    null,
  ]);
});

test('a Spin already running as the result came does not end it', () => {
  const running = { startAtMs: T - 500, landAtMs: T + 4000 };
  const [, red] = walk([
    [at(check('invalid')), T],
    [at({ spin: running }), T + 1000],
  ]);
  assert.deepEqual(shown(red), ['invalid', 'line', 332]);
});

test('a correct Line: green through its Celebration and back in play, until the next Spin starts', () => {
  const spin = { startAtMs: T + 20_000, landAtMs: T + 26_000 };
  const steps = walk([
    [at(check('valid')), T],
    [at({ scene: 'celebration', winners: [win('line')] }), T + 1000],
    [at({ winners: [win('line')] }), T + 15_000],
    [at({ winners: [win('line')], spin }), T + 20_000],
  ]);
  assert.deepEqual(steps.map(shown), [['valid', 'line', 332], ['valid', 'line', 332], ['valid', 'line', 332], null]);
});

test("two cards, the winner's checked first: its Celebration shows the winner's green ribbon live, not the failed card's (verify #4)", () => {
  const spin = { startAtMs: T + 40_000, landAtMs: T + 46_000 };
  const steps = walk([
    [at(check('valid', 'line', 175)), T],
    [at(check('pending', 'line', 12)), T + 3000],
    [at(check('invalid', 'line', 12)), T + 6000],
    [at({ scene: 'celebration', winners: [win('line', [175])] }), T + 9000],
    [at({ scene: 'celebration', winners: [win('line', [175])] }), T + 20_000],
    [at({ winners: [win('line', [175])] }), T + 30_000], // back in play: a Line's until the next Spin starts
    [at({ winners: [win('line', [175])], spin }), T + 40_000],
  ]);
  assert.deepEqual(steps.map(shown), [
    ['valid', 'line', 175],
    ['pending', 'line', 12],
    ['invalid', 'line', 12],
    ['valid', 'line', 175],
    ['valid', 'line', 175],
    ['valid', 'line', 175],
    null,
  ]);
  // A reloaded phone sees the same (the verify's reload showed it; now every phone does, without one).
  assert.deepEqual(shown(nextRibbon(null, at({ scene: 'celebration', winners: [win('line', [175])] }), T + 20_000)), ['valid', 'line', 175]);
  // Two winners: the one already shown stays.
  const [, both] = walk([
    [at(check('valid', 'bingo', 301)), T],
    [at({ scene: 'celebration', winners: [win('bingo', [301, 88])] }), T + 1000],
  ]);
  assert.deepEqual(shown(both), ['valid', 'bingo', 301]);
});

test('a correct Quina: green until the screen changes (the Break, a round\'s intro, the end), whatever spins', () => {
  for (const next of ['interval', 'roundStart', 'after'] as const) {
    const steps = walk([
      [at(check('valid', 'bingo')), T],
      [at({ scene: 'celebration', winners: [win('bingo')] }), T + 1000],
      [at({ scene: 'celebration', winners: [win('bingo')] }), T + 60_000],
      [at({ scene: next, winners: [win('bingo')] }), T + 61_000],
    ]);
    assert.deepEqual(steps.map(shown), [['valid', 'bingo', 332], ['valid', 'bingo', 332], ['valid', 'bingo', 332], null], next);
  }
});

test("the Desgraciat's end: green «Tenim desgraciat!» until the screen changes, the same on every phone", () => {
  const rounds = [round(3, 'desgraciat')];
  const steps = walk([
    [at({ rounds, ...check('valid', 'standing', 57) }), T],
    [at({ rounds, scene: 'celebration', winners: [win('standing', [57])] }), T + 1000],
    [at({ rounds, scene: 'interval', winners: [win('standing', [57])] }), T + 30_000],
  ]);
  assert.deepEqual(steps.map(shown), [['valid', 'standing', 57], ['valid', 'standing', 57], null]);
});

test('a phone that opens in a Celebration shows its prize green; the Quina over the Line', () => {
  const opened = nextRibbon(null, at({ scene: 'celebration', winners: [win('line', [12]), win('bingo', [301, 88])] }), T);
  assert.deepEqual(shown(opened), ['valid', 'bingo', 88], 'the last winning card');
  assert.equal(nextRibbon(null, at(), T), null, 'nothing in play');
  assert.equal(nextRibbon(null, null, T), null, 'nothing before the first state');
});

test("the next Check replaces the red ribbon; a new round ends a Line's", () => {
  const [, , next] = walk([
    [at(check('invalid', 'line', 332)), T],
    [at(), T + 1000],
    [at(check('pending', 'bingo', 57)), T + 2000],
  ]);
  assert.deepEqual(shown(next), ['pending', 'bingo', 57]);
  const [, , other] = walk([
    [at(check('valid')), T],
    [at({ winners: [win('line')] }), T + 1000],
    [at({ rounds: [round(), round(4)] }), T + 2000],
  ]);
  assert.equal(other, null);
});

test('unchanged, it returns the same ribbon (the model assigns only on a change)', () => {
  const first = nextRibbon(null, at(check('pending')), T);
  assert.equal(nextRibbon(first, at(check('pending')), T + 500), first);
  const red = nextRibbon(first, at(check('invalid')), T + 600);
  assert.notEqual(red, first);
  assert.equal(red?.sinceMs, T + 600, 'the result is timed from when it came');
  assert.equal(nextRibbon(red, at(), T + 700), red);
});

test('no Celebration screen on any phone and no «Quina potra!» (D315, D316, D331)', () => {
  const player = new URL('../../../../player/', import.meta.url);
  assert.equal(fs.existsSync(new URL('components/Celebration.svelte', player)), false);
  const files = fs.readdirSync(player, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(svelte|ts|css)$/.test(f) && !f.includes('node_modules'));
  for (const f of files) {
    const text = String(fs.readFileSync(new URL(f, player)));
    assert.ok(!/potra/i.test(text), `«potra» in ${f}`);
    assert.ok(!/class="celebration/.test(text), `a Celebration screen in ${f}`);
  }
  assert.ok(!/potra/i.test(String(fs.readFileSync(new URL('../../../../../packages/ui/i18n/ca.ts', import.meta.url)))));
});
