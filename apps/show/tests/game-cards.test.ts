// D341: the sold cards belong to the Game. They are journaled (`cards.set`), so a reload of the show page or a resume
// from the cloud copy keeps them; a new Game (`?fresh=1`, a new laptop) starts with none, whatever an earlier Game had,
// until «Cartrons venuts»; Plan B (`resumeAt`) still needs them entered first.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { makeCommand, replayJournal, type JournalEntry } from '@quina/protocol';
import { LocalJournal, chooseResume, type CloudCopy, type KeyValueStorage } from '../engine/src/journal-store.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { setup, allCards, type Harness } from './support/harness.ts';

const HOUR = 3_600_000;
const SOLD = '1-150';
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejections = (effects: readonly Effect[]) => effects.flatMap((e) => (e.type === 'reject' ? [e.reason] : []));

function storage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
/** The page's journal, as main.ts keeps it: every entry the show writes. */
function keep(h: Harness, journal: LocalJournal) {
  for (const e of journalOf(h.log)) journal.append(e);
}
/** A Game at the doors with the sold cards entered on a console, as the night starts. */
function doorsWithCards(seed = 3) {
  const h = setup({ shuffled: false, seed, cards: allCards, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('addCardsInPlay', { ranges: SOLD });
  return h;
}
/** Then round 1 introduced, shuffled and played for `songs` songs. */
function playing(h: Harness, songs: number) {
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  for (let i = 0; i < songs; i++) {
    const p = h.show.position;
    h.send('next');
    h.until(() => h.show.position === p + 1 && h.show.status === 'playing');
  }
  return h;
}
const cloudOf = (gameId: string, entries: JournalEntry[]): CloudCopy => ({ resume: async () => null, current: async () => gameId, journal: async (id) => (id === gameId ? entries : null) });

test('a new Game starts with no cards in play, whatever the last Game on this page had, until they are entered for it', () => {
  const last = playing(doorsWithCards(), 3);
  assert.equal(last.show.cardsInPlay.length, 150);
  const local = new LocalJournal(storage());
  keep(last, local);
  // `?fresh=1`: a new Game on the same page (the old journal stays, unread).
  const fresh = setup({ shuffled: false, seed: 4, cards: allCards, settings: { autoAdvance: false } });
  const cards = fresh.show.snapshot().cards;
  assert.deepEqual([cards.inPlay, cards.inPlayCount, cards.validCount], ['', 0, 0]);
  assert.ok(!journalOf(fresh.log).some((e) => e.kind === 'cards.set'), 'nothing journaled for cards nobody entered');
  fresh.send('unlock');
  fresh.send('addCardsInPlay', { ranges: '1-40' });
  assert.equal(fresh.show.snapshot().cards.inPlayCount, 40, 'only the cards entered for this Game');
  assert.equal(replayJournal(journalOf(fresh.log)).cardsInPlay, '1-40', 'in its own journal');
});

test("a reload keeps the Game's cards: at the doors, and in a round, from the page's own journal", async () => {
  for (const songs of [-1, 4]) {
    const h = doorsWithCards(5);
    if (songs >= 0) playing(h, songs);
    const local = new LocalJournal(storage());
    keep(h, local);
    const last = journalOf(h.log).at(-1)!.atMs;
    const choice = await chooseResume({ local, cloud: null, nowMs: last + 60_000, maxAgeMs: 12 * HOUR });
    assert.ok(choice.source === 'local', choice.source);
    const r = setup({ seed: 99, cards: allCards, restore: choice.record, startSec: 0.5 });
    assert.equal(r.show.cardsInPlayText, SOLD, songs < 0 ? 'at the doors' : 'in round 1');
    assert.equal(r.show.snapshot().cards.inPlayCount, 150);
    assert.equal(journalOf(r.log).length, 0, 'resuming journals nothing, the cards included');
    assert.deepEqual(r.show.record(), choice.record);
  }
});

test("a resume from the cloud copy (a new laptop) keeps the Game's cards; the page's `?cards=` can't replace them", async () => {
  const h = playing(doorsWithCards(6), 3);
  h.send('addCardsInPlay', { ranges: '400-409' }); // sold late, mid-round
  const entries = journalOf(h.log);
  const choice = await chooseResume({ local: new LocalJournal(storage()), cloud: cloudOf(h.show.gameId, entries), nowMs: entries.at(-1)!.atMs + HOUR, maxAgeMs: 12 * HOUR });
  assert.ok(choice.source === 'cloud', choice.source);
  const r = setup({ seed: 98, cards: allCards, restore: choice.record, startSec: 0.5, cardsInPlay: '1-10' });
  assert.equal(r.show.cardsInPlayText, '1-150, 400-409');
  assert.equal(r.show.snapshot().cards.inPlayCount, 160);
  assert.deepEqual(r.show.possibleWinners(), h.show.possibleWinners(), 'the same Phase and possible winners');
  // A Game that cleared its cards comes back with none, not with the page's: in a round, and at the doors.
  h.send('setCardsInPlay', { ranges: '' });
  const cleared = setup({ seed: 97, cards: allCards, restore: replayJournal(journalOf(h.log)), startSec: 0.5, cardsInPlay: '1-10' });
  assert.equal(cleared.show.snapshot().cards.inPlayCount, 0);
  const doors = doorsWithCards(8);
  doors.send('setCardsInPlay', { ranges: '' });
  const reopened = setup({ shuffled: false, seed: 95, cards: allCards, restore: replayJournal(journalOf(doors.log)), startSec: 0.5, cardsInPlay: '1-10' });
  assert.equal(reopened.show.scene, 'before');
  assert.equal(reopened.show.snapshot().cards.inPlayCount, 0);
  assert.equal(journalOf(reopened.log).length, 0, 'nothing journaled by resuming');
});

test('Plan B on a new Game: the sold cards entered first, then the code; a reload after it keeps both', () => {
  const a = playing(doorsWithCards(7), 4);
  const token = a.show.snapshot().resume;
  assert.ok(token);
  const { text: _text, ...point } = token;
  const b = setup({ shuffled: false, seed: 77, cards: allCards, settings: { autoAdvance: false } });
  assert.deepEqual(rejections(b.dispatch(makeCommand('resumeAt', point))), ['noCardsInPlay'], 'a new Game has none yet');
  b.send('unlock');
  b.send('addCardsInPlay', { ranges: SOLD });
  assert.deepEqual(rejections(b.dispatch(makeCommand('resumeAt', point))), []);
  assert.deepEqual(b.show.queue, a.show.queue);
  const r = setup({ seed: 96, cards: allCards, restore: replayJournal(journalOf(b.log)), startSec: 0.5 });
  assert.equal(r.show.cardsInPlayText, SOLD);
  assert.deepEqual([r.show.queue, r.show.position], [a.show.queue, a.show.position]);
});
