import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFollowedCards, projectorMessage, replayJournal, type FollowedCards, type JournalEntry } from '@quina/protocol';
import { nextSavedCode, readResume, resumeCommand } from '../../../packages/rules/resume.ts';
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
  assert.equal(h.show.snapshot().cards.lastRemove?.excluded, '2-3', 'Admin can explain exclusions outside the active list');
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

function reverseRound() {
  const special = (id: number, first: number) => ({
    id, type: 'especial', lines: [[first, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]],
  });
  const game = { ...options, cards: [special(1, 1), special(2, 1), special(3, 13), special(4, 14)], settings: { autoAdvance: true } };
  const h = setup(game);
  h.show.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  toggle(h);
  observe(h, [1, 2]);
  h.send('roundIntro', { kind: 'desgraciat', number: 1 });
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  // Both would fall on this song, so D180 keeps both.
  h.show.position = 0;
  h.show.landings = [{ songId: 1, position: 0, atMs: h.env.nowMs(), T: h.env.now(), undone: false }];
  h.show.journal({ kind: 'song.landed', songId: 1, position: 0, round: 1 });
  h.log.push(...h.show.flush());
  return { h, game };
}

test('a late phone cannot reinterpret a Desgraciat landing, even after a restart', () => {
  const { h, game } = reverseRound();
  assert.deepEqual(h.show.standing()?.cardIds, [1, 2]);
  const before = h.show.future();
  observe(h, [1, 2, 3]);
  assert.deepEqual(h.show.liveCards?.seen, [1, 2, 3]);
  assert.deepEqual(h.show.standing()?.cardIds, [1, 2]);
  assert.deepEqual(h.show.future(), before);
  assert.equal(h.show.autoAdvanceAllowed(), true);
  assert.equal(h.show.snapshot().cards.inPlay, '1-2');
  const restore = replayJournal(entries(h));
  assert.deepEqual(restore, h.show.record());
  const r = setup({ ...game, restore });
  assert.deepEqual(r.show.standing()?.cardIds, [1, 2]);
  assert.deepEqual(r.show.liveCards?.seen, [1, 2, 3]);
  assert.ok(h.send('finale', { cardIds: [1, 3] }).some((e) => e.type === 'reject'));
  h.send('finale', { cardIds: [1, 2] });
  const finale = h.show.finaleInfo();
  observe(h, [4]);
  assert.deepEqual(h.show.finaleInfo(), finale);
  assert.deepEqual(finale?.standing, [1, 2]);
  h.send('finale', { cardIds: [] });
  h.send('claim', { cardId: 1, kind: 'standing' });
  assert.equal(h.show.claims[0]?.outcome, 'complete');
});

test('manual paper adjustments take effect now and deferred follows join only after the Desgraciat', () => {
  const { h } = reverseRound();
  observe(h, [3, 4]);
  h.send('addCardsInPlay', { ranges: '3' });
  assert.deepEqual(h.show.standing()?.cardIds, [3]);
  h.send('removeCardsInPlay', { ranges: '3' });
  assert.deepEqual(h.show.standing()?.cardIds, [1, 2]);
  toggle(h, false);
  h.show.setScene('interval');
  h.log.push(...h.show.flush());
  assert.deepEqual(h.show.cardsInPlay, [1, 2, 4]);
  assert.equal(replayJournal(entries(h)).cardsInPlay, '1-2, 4');
  h.show.newRound(2, 'special', 'especial', 1);
  assert.deepEqual(h.show.phaseModel.valid.map(c => c.id), [1, 2, 4]);
});

test('Plan B uses the actual draw at home and on a fresh spare after a late follow changes the tie check', () => {
  const shuffled = { ...options, fixedQueue: null };
  const h = setup(shuffled);
  h.show.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  toggle(h);
  observe(h, [1]);
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  h.show.position = 0;
  const first = h.show.queue[0];
  h.show.landings = [{ songId: first, position: 0, atMs: h.env.nowMs(), T: h.env.now(), undone: false }];
  h.show.journal({ kind: 'song.landed', songId: first, position: 0, round: 1 });
  h.log.push(...h.show.flush());
  // The next layout is identical, so every draw would now tie. It was absent at the Shuffle.
  observe(h, [2]);
  const token = h.show.snapshot().resume!;
  const original = [...h.show.queue];
  const command = resumeCommand(readResume(token.text).point!);
  h.show.setScene('interval');
  h.log.push(...h.show.flush());
  assert.ok(h.send('resumeAt', { ...command, round: 2 }).some(e => e.type === 'reject'), 'never borrow the previous round’s field');
  assert.deepEqual(h.send('resumeAt', command).filter(e => e.type === 'reject'), []);
  assert.deepEqual(h.show.queue, original);
  assert.equal(h.show.cardsAtShuffle, '1');
  assert.equal(h.show.cardsInPlayText, '1-2');
  const saved = nextSavedCode(null, token)!;
  assert.equal(saved.split('|')[0], token.text, 'paper code unchanged');
  const pasted = resumeCommand(readResume(saved).point!);
  const fresh = () => setup(shuffled);
  const spare = fresh();
  assert.deepEqual(spare.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
  assert.deepEqual(spare.show.queue, original);
  assert.equal(spare.show.position, 0);
  assert.equal(spare.show.landings[0].songId, first);
  assert.equal(spare.show.cardsAtShuffle, '1');
  assert.equal(spare.show.cardsInPlayText, '1-2');
  const restored = replayJournal(entries(spare));
  assert.deepEqual(restored, spare.show.record());
  assert.equal(restored.round?.cardsAtShuffle, '1');
  for (const bad of [{ shuffleSeed: 1 }, { position: 2 }, { side: 2 }, { round: 2 }, { shuffleAttempts: 1 }, { lastSongId: 999 }, { recovery: token.text + '|9999|1-2' }]) {
    const b = fresh();
    assert.ok(b.send('resumeAt', { ...pasted, ...bad }).some(e => e.type === 'reject'));
    assert.equal(b.show.cardsInPlayText, '', 'a refused attempt changes nothing');
    assert.deepEqual(b.show.queue, []);
  }
  const manual = fresh();
  assert.ok(manual.send('resumeAt', command).some(e => e.type === 'reject' && e.reason === 'noCardsInPlay'));
  manual.send('unlock');
  manual.send('addCardsInPlay', { ranges: '1' });
  assert.deepEqual(manual.send('resumeAt', command).filter(e => e.type === 'reject'), []);
  assert.deepEqual(manual.show.queue, original);
});

test('Plan B distinguishes an explicitly empty live list from a bare code on a fresh spare', () => {
  for (const original of ['', '1']) {
    const shuffled = { ...options, fixedQueue: null };
    const h = setup(shuffled);
    h.show.setPlan(SAMPLE_PLAN);
    h.send('unlock');
    toggle(h);
    if (original) observe(h, [1]);
    h.send('roundIntro');
    h.send('newRound');
    h.until(() => h.show.scene === 'play');
    if (original) h.send('removeCardsInPlay', { ranges: original });
    const token = h.show.snapshot().resume!;
    const saved = nextSavedCode(null, token)!;
    assert.equal(saved, token.text + '|' + original + '|');
    const spare = setup(shuffled);
    const bare = resumeCommand(readResume(token.text).point!);
    assert.ok(spare.send('resumeAt', bare).some(e => e.type === 'reject' && e.reason === 'noCardsInPlay'));
    const pasted = resumeCommand(readResume(saved).point!);
    assert.ok(spare.send('resumeAt', { ...pasted, shuffleAttempts: 1 }).some(e => e.type === 'reject'));
    assert.equal(spare.show.journalSeq, 0);
    assert.deepEqual(spare.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
    assert.deepEqual(spare.show.queue, h.show.queue);
    assert.equal(spare.show.cardsAtShuffle, original);
    assert.equal(spare.show.cardsInPlayText, '');
    assert.deepEqual(replayJournal(entries(spare)), spare.show.record());
    const manual = setup({ ...shuffled, cardsInPlay: '6' });
    assert.deepEqual(manual.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
    assert.equal(manual.show.cardsInPlayText, '6');
  }
});
