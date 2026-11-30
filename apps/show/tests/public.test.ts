// The public feed (protocol/public.ts) that phones and the cloud share: a pure reducer, a gap means a fresh
// snapshot, jittered reconnects. The cloud's projection is tested in cloud/test/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL_VERSION,
  applyPublic,
  cardsParam,
  emptyPublicState,
  followFeed,
  newGamePublicState,
  parseCardsParam,
  PUBLIC_FEED,
  reconnectDelayMs,
  roundGameEnd,
  type PublicChange,
  type PublicState,
  type ShowState,
} from '@quina/protocol';
import { projectEvent } from '../../cloud/src/domain/projection.ts';
import { setup, allCards } from './support/harness.ts';
import { dataTest } from './support/data.ts';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

const round1: PublicChange = { kind: 'round', round: { number: 1, kind: 'normal', startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] } };

test('applyPublic never changes the state it is given', () => {
  const state = deepFreeze(applyPublic(emptyPublicState('26'), [round1]));
  const changes: PublicChange[] = [
    { kind: 'landed', round: 1, landing: { position: 1, songId: 9, atMs: 2 } },
    { kind: 'landed', round: 1, landing: { position: 0, songId: 4, atMs: 1 } },
    { kind: 'undone', round: 1, position: 1 },
    { kind: 'line', round: 1 },
    { kind: 'winner', winner: { round: 1, kind: 'line', cardIds: [5] } },
    { kind: 'winner', winner: { round: 1, kind: 'line', cardIds: [3, 5] } },
    { kind: 'roundEnded', round: 1 },
    { kind: 'notice', notice: 'Hola' },
  ];
  const next = applyPublic(state, changes);
  assert.deepEqual(next.rounds[0]?.landings, [{ position: 0, songId: 4, atMs: 1 }], 'kept in Queue order; Back removed one');
  assert.equal(next.rounds[0]?.lineConfirmed, true);
  assert.equal(next.rounds[0]?.ended, true);
  assert.deepEqual(next.winners, [{ round: 1, kind: 'line', cardIds: [5, 3] }], 'a shared prize is one entry');
  assert.equal(next.notice, 'Hola');
});

test('a round restarted with the same number replaces the old one', () => {
  const state = applyPublic(emptyPublicState('26'), [round1, { kind: 'landed', round: 1, landing: { position: 0, songId: 4, atMs: 1 } }, round1]);
  assert.equal(state.rounds.length, 1);
  assert.deepEqual(state.rounds[0]?.landings, []);
});

test('a new Game resets the rounds but keeps the edition: plan, banner, sound default and link', () => {
  const before: PublicState = applyPublic(emptyPublicState('26'), [round1, { kind: 'notice', notice: 'x' }, { kind: 'sounds', soundsDefault: false }, { kind: 'link', link: { online: true, sinceMs: 5 } }]);
  const fresh = newGamePublicState(before, 'game-2');
  assert.equal(fresh.gameId, 'game-2');
  assert.deepEqual(fresh.rounds, []);
  assert.equal(fresh.notice, 'x');
  assert.equal(fresh.soundsDefault, false);
  assert.deepEqual(fresh.link, { online: true, sinceMs: 5 });
  assert.equal(fresh.edition, '26');
});

test("the phones' LÍNIA!/QUINA! switch and the beat: on and none at first, applied as sent, reset by a new Game", () => {
  const empty = emptyPublicState('26');
  assert.equal(empty.announceWins, true);
  assert.equal(empty.beat, null);
  const beat = { bpm: 124, beatsPerBar: 4, downbeatAtMs: 1_000 };
  const state = deepFreeze(applyPublic(empty, [{ kind: 'announceWins', announceWins: false }, { kind: 'beat', beat }]));
  assert.equal(state.announceWins, false);
  assert.deepEqual(state.beat, beat);
  const after = applyPublic(state, [{ kind: 'announceWins', announceWins: true }, { kind: 'beat', beat: null }]);
  assert.equal(after.announceWins, true);
  assert.equal(after.beat, null);
  // They are the Game's: a new Game starts with the announcements on and no beat.
  const fresh = newGamePublicState(state, 'game-2');
  assert.equal(fresh.announceWins, true);
  assert.equal(fresh.beat, null);
});

test('followFeed: a snapshot, then deltas in order; a gap or a delta first means reconnect', () => {
  const snapshot = { v: PROTOCOL_VERSION, type: 'public.state', seq: 7, nowMs: 0, state: emptyPublicState('26') };
  const delta = (seq: number) => ({ v: PROTOCOL_VERSION, type: 'public.delta', seq, nowMs: 0, changes: [round1] });
  assert.deepEqual(followFeed(null, delta(1)), { kind: 'resync' });
  const first = followFeed(null, snapshot);
  assert.equal(first.kind, 'ok');
  const view = first.kind === 'ok' ? first.view : null;
  const second = followFeed(view, delta(8));
  assert.equal(second.kind === 'ok' && second.view.state.rounds.length, 1);
  assert.deepEqual(followFeed(view, delta(9)), { kind: 'resync' }, 'seq 8 is missing');
  assert.deepEqual(followFeed(view, delta(7)), { kind: 'resync' }, 'an old delta');
  for (const odd of [null, 'x', { v: 2, type: 'public.state', seq: 1, nowMs: 0, state: {} }, { v: 1, type: 'state' }]) {
    assert.deepEqual(followFeed(view, odd), { kind: 'ignore' });
  }
});

test('reconnect delays: full jitter under a ceiling that doubles up to 30 s', () => {
  assert.equal(reconnectDelayMs(0, () => 0), 0);
  assert.equal(reconnectDelayMs(0, () => 0.999), 999);
  assert.equal(reconnectDelayMs(3, () => 0.5), 4000);
  assert.equal(reconnectDelayMs(PUBLIC_FEED.reconnectSlowAfter - 1, () => 0.999), Math.floor(0.999 * PUBLIC_FEED.reconnectCapMs));
  const many = Array.from({ length: 400 }, () => reconnectDelayMs(5));
  assert.ok(many.every((d) => d >= 0 && d < 30_000));
  assert.ok(new Set(many.map((d) => Math.floor(d / 1000))).size > 20, '400 phones spread out over the window');
});

test('reconnect delays: after 10 failures in a row the phones wait up to 3 min, so a cloud that stays down is not flooded', () => {
  assert.equal(PUBLIC_FEED.reconnectSlowAfter, 10);
  assert.equal(PUBLIC_FEED.reconnectSlowCapMs, 180_000);
  assert.equal(reconnectDelayMs(10, () => 0.999), Math.floor(0.999 * 180_000), 'the 11th try: a ceiling of 3 min');
  assert.equal(reconnectDelayMs(40, () => 0.999), Math.floor(0.999 * 180_000), 'and it stays there');
  assert.equal(reconnectDelayMs(10, () => 0.5), 90_000);
  // The whole room: the 11th wait is spread over 3 min (mean 90 s, one try every 1.5 min instead of 15 s).
  const many = Array.from({ length: 400 }, () => reconnectDelayMs(12));
  assert.ok(many.every((d) => d >= 0 && d < 180_000));
  const meanMs = many.reduce((a, b) => a + b, 0) / many.length;
  assert.ok(meanMs > 60_000 && meanMs < 120_000, `mean ${meanMs} ms`);
  // A caller with its own cap (the laptop link, the media sync) keeps it at every attempt.
  assert.equal(reconnectDelayMs(40, () => 0.999, 1000, 5000), 4995);
  assert.equal(reconnectDelayMs(12, () => 0.5, PUBLIC_FEED.reconnectFirstMs, PUBLIC_FEED.reconnectCapMs), 15_000);
});

test('cards in the URL: unique and sorted, card numbers only, at most 30', () => {
  assert.equal(cardsParam([123, 12, 123]), '12,123');
  assert.deepEqual(parseCardsParam('123,12,12'), [12, 123]);
  assert.deepEqual(parseCardsParam(null), []);
  assert.deepEqual(parseCardsParam(''), []);
  for (const bad of ['0', '-1', '1.5', '12a', '012', '10000', ',', '1,,2', Array.from({ length: 31 }, (_, i) => i + 1).join(',')]) {
    assert.equal(parseCardsParam(bad), null, bad);
  }
});

test('the Game end is rounded to 5 minutes', () => {
  const step = PUBLIC_FEED.gameEndRoundingMs;
  assert.equal(roundGameEnd(3 * step + 0.49 * step), 3 * step);
  assert.equal(roundGameEnd(3 * step + 0.51 * step), 4 * step);
  assert.equal(roundGameEnd(null), null);
});

dataTest('the console\'s private data never reaches the public feed: the Futur tab, Aguanta, the possible winners', () => {
  const h = setup({ seed: 12, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  for (let k = 0; k < 4; k++) {
    h.send('next');
    h.until(() => h.show.position === k && h.show.status === 'playing');
  }
  h.send('hold', { on: true, duck: false });
  const state: ShowState = { v: PROTOCOL_VERSION, ...h.show.snapshot() };
  // The private fields are there for the console…
  assert.ok(state.future && state.future.markCounts.length > 0 && state.hold?.ducked === false && state.possibleWinners);
  // …and the cloud's projection of the same snapshot carries none of them.
  const changes = projectEvent(emptyPublicState('26'), state, { toCloudMs: (ms) => ms });
  const json = JSON.stringify(changes);
  for (const key of ['future', 'lineAt', 'bingoAt', 'toLine', 'toBingo', 'markCounts', 'ducked', 'possibleWinners', 'cardId']) {
    assert.ok(!json.includes(`"${key}"`), `${key} in the public feed: ${json}`);
  }
});

dataTest("in a Break the phones' «Fi» stays put from one state to the next (F73): the engine's night end waits for the Break's end", () => {
  const h = setup({ seed: 12, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('claim', { cardId: 1, kind: 'bingo' });
  const claimId = h.show.claims.at(-1)?.claimId ?? '';
  h.send('checkReview', { claimId });
  h.send('reviewEnd', { claimId, outcome: 'win' });
  h.send('interval');
  h.send('intervalEnd', { endMs: h.show.interval!.sinceMs + 20 * 60_000 }); // a long Break: past one rounding step
  let state = applyPublic(emptyPublicState('26'), []);
  const ends: (number | null)[] = [];
  for (let i = 0; i < 12 * 15; i++) {
    h.advance(5);
    state = applyPublic(state, projectEvent(state, { v: PROTOCOL_VERSION, ...h.show.snapshot() }, { toCloudMs: (ms) => ms }));
    ends.push(state.gameEndMs);
  }
  assert.equal(h.show.scene, 'interval');
  assert.equal(new Set(ends).size, 1, `15 minutes into the Break, one «Fi»: ${[...new Set(ends)].join(', ')}`);
});
