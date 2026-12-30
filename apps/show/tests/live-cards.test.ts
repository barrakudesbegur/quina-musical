import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFollowedCards, projectorMessage, replayJournal, type FollowedCards, type JournalEntry } from '@quina/protocol';
import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
import { setup, type Harness } from './support/harness.ts';

const deck = [1, 2, 3, 4, 5, 6, 8, 10].map((id) => ({
  id, type: id === 10 ? 'especial' : 'normal', lines: [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]],
}));
const songs = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, title: 'Song', artist: 'Artist' }));
const options = { shuffled: false, cards: deck, songs, fixedQueue: songs.map((s) => s.id), settings: { autoAdvance: false } };
const entries = (h: Harness) => h.log.flatMap((e): JournalEntry[] => e.type === 'journal' ? [e.entry] : []);
const toggle = (h: Harness, on = true) => h.send('setLiveCards', { targetGame: h.show.gameId, on });
function observe(h: Harness, cards: number[], override: Partial<FollowedCards> = {}) {
  const effects = h.show.followCards({
    v: 1, type: 'cloud.followed', gameId: h.show.gameId, since: h.show.liveCards?.since ?? 1, edition: SAMPLE_PLAN.edition, cards, ...override,
  });
  h.log.push(...effects);
  return effects;
}
function doors() {
  const h = setup(options);
  h.show.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  return h;
}

test('live cards are opt-in, private and bound to this Game, edition and activation', () => {
  const h = doors();
  assert.deepEqual(observe(h, [1]), []);
  assert.ok(h.send('setLiveCards', { targetGame: 'past', on: true }).some((e) => e.type === 'reject'));
  h.show.rehearsal = true;
  assert.ok(toggle(h).some((e) => e.type === 'reject'));
  h.show.rehearsal = false;
  toggle(h);
  assert.equal(h.show.cardsInPlayText, '');
  assert.deepEqual(observe(h, [1], { edition: '99' }), []);
  assert.deepEqual(observe(h, [1], { gameId: 'stale' }), []);
  assert.deepEqual(observe(h, [1], { since: 0 }), []);
  assert.equal(isFollowedCards({ v: 1, type: 'cloud.followed', gameId: h.show.gameId, since: 1, edition: '26', cards: [1, '2'] }), false);
  observe(h, [1, 1, 9999, 3, 10]);
  assert.deepEqual(h.show.cardsInPlay, [1, 3, 10], 'no missing numbers guessed and no unprinted numbers');
  assert.equal(h.show.snapshot().cards.validCount, 2, 'only normal cards count for the next normal round');
  assert.deepEqual(observe(h, [1, 3, 10, 9999]), []);
  assert.doesNotMatch(JSON.stringify(projectorMessage({ v: 1, ...h.show.snapshot() })), /liveCards|liveGame|excluded/);
  const since = h.show.liveCards!.since;
  toggle(h, false);
  assert.deepEqual(observe(h, [4]), []);
  toggle(h);
  assert.deepEqual(observe(h, [4], { since }), []);
  assert.deepEqual(h.show.cardsInPlay, [1, 3, 10]);
  assert.equal(doors().show.liveCards, undefined);
});

test('manual paper additions and exclusions survive late follows, reconnects and journal recovery', () => {
  const h = doors();
  h.send('addCardsInPlay', { ranges: '6' });
  toggle(h);
  observe(h, [1, 3]);
  h.send('removeCardsInPlay', { ranges: '2-3' }); // also exclude one that has not arrived yet
  observe(h, [1, 2, 3, 4]);
  assert.deepEqual(h.show.cardsInPlay, [1, 4, 6]);
  assert.deepEqual(h.show.liveCards?.seen, [1, 2, 3, 4]);
  assert.deepEqual(h.show.liveCards?.excluded, [2, 3]);
  assert.deepEqual(entries(h).flatMap((e) => e.kind === 'cards.followed' ? [e.cards] : []), [[1, 3], [2, 4]], 'each sighting saved only once');
  const restore = replayJournal(entries(h));
  assert.deepEqual(restore, h.show.record());
  const r = setup({ ...options, restore });
  r.show.setPlan(SAMPLE_PLAN);
  r.send('unlock');
  assert.deepEqual(observe(r, [1, 2, 3, 4]), []);
  r.send('addCardsInPlay', { ranges: '2' });
  assert.deepEqual(r.show.liveCards?.excluded, [3]);
  assert.deepEqual(r.show.cardsInPlay, [1, 2, 4, 6]);
  r.send('setCardsInPlay', { ranges: '3' });
  observe(r, [1, 2, 3, 4, 6, 8]);
  assert.deepEqual(r.show.cardsInPlay, [3, 8]);
});

test('late additions refresh future wins without drawing again, awarding a card or preventing paper checks', () => {
  const h = doors();
  toggle(h);
  observe(h, [10]);
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  const queue = [...h.show.queue];
  const draw = h.show.record().round;
  assert.equal(draw?.cardsAtShuffle, '10');
  assert.equal(h.show.future(), null);
  observe(h, [1, 10]);
  assert.deepEqual(h.show.future()?.lineAt, 3);
  assert.deepEqual(h.show.queue, queue);
  assert.deepEqual(h.show.record().round, draw);
  assert.deepEqual(replayJournal(entries(h)).round, draw);
  assert.equal(h.show.claims.length, 0);
  h.send('claim', { cardId: 2, kind: 'line' });
  assert.equal(h.show.claims[0]?.cardId, 2, 'an unseen printed number can be checked');
  assert.deepEqual(h.show.claims[0]?.warnings, ['notSold']);
});
