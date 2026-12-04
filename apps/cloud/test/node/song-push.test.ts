// The song pushes (the user, 4 Dec 2026; src/ordering/song-pushes.ts, packages/protocol/song-push.ts): who gets pushed
// at a landing (a card of the round's type, the song on the round's side), how many at most, only fresh landings, and
// the message's words and shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPublicState, type JournalEntry, type PublicState } from '@quina/protocol';
import { buildSongPush, readSongPush, SONG_PUSH_STRINGS } from '../../../../packages/protocol/song-push.ts';
import type { PushResult } from '../../src/ordering/push-send.ts';
import { SONG_PUSHES } from '../../src/ordering/song-config.ts';
import type { SongLink } from '../../src/ordering/song-links.ts';
import { freshLandings, landingRound, pickTargets, readCardSongs, siteOrigin, songTargets, SongPushRoom } from '../../src/ordering/song-pushes.ts';

const song = (id: number) => ({ id, title: `Song ${String(id)}`, artist: 'A' });
const lines = (from: number) => [0, 1, 2].map((l) => [0, 1, 2, 3].map((i) => song(from + l * 4 + i)));
/** Card 123 (normal): side 1 songs 1–12, side 2 songs 21–32. Card 57 (normal): side 1 songs 5–16. Card 412 (especial): 1–12. */
const CARDS_JSON = [
  { id: 123, type: 'normal', sides: [{ side: 1, lines: lines(1) }, { side: 2, lines: lines(21) }] },
  { id: 57, type: 'normal', sides: [{ side: 1, lines: lines(5) }] },
  { id: 412, type: 'especial', lines: lines(1) },
];
const link = (subId: string, cards: number[]): SongLink => ({ subId, edition: '26', endpoint: `https://fcm.googleapis.com/fcm/send/${subId}`, p256dh: 'k', auth: 'a', cards, usedAtMs: 0 });
const NORMAL_1 = { cardType: 'normal', side: 1 };

test('cards.json: each card\'s type and songs by side (a card from before sides is side 1), and the titles', () => {
  const cards = readCardSongs(CARDS_JSON);
  assert.ok(cards);
  assert.equal(cards.cards.get(123)?.sides.get(2)?.has(21), true);
  assert.equal(cards.cards.get(412)?.sides.get(1)?.has(12), true);
  assert.equal(cards.titles.get(7), 'Song 7');
  assert.equal(readCardSongs('<!doctype html>'), null, 'the SPA page, not the file');
});

test("a landing pushes the phones with a card of the round's type holding the song on the round's side", () => {
  const cards = readCardSongs(CARDS_JSON);
  assert.ok(cards);
  const links = [link('a', [123, 412]), link('b', [57]), link('c', [412]), link('d', [999])];
  assert.deepEqual(songTargets(links, cards, NORMAL_1, 6).map((t) => [t.link.subId, t.cardIds]), [['a', [123]], ['b', [57]]], 'the especial card rests in a normal round; an unknown card holds nothing');
  assert.deepEqual(songTargets(links, cards, NORMAL_1, 14).map((t) => t.link.subId), ['b']);
  assert.deepEqual(songTargets(links, cards, { cardType: 'normal', side: 2 }, 6), [], 'side 2 plays other songs');
  assert.deepEqual(songTargets(links, cards, { cardType: 'especial', side: 1 }, 6).map((t) => [t.link.subId, t.cardIds]), [['a', [412]], ['c', [412]]]);
  const both = songTargets([link('e', [57, 123])], cards, NORMAL_1, 8);
  assert.deepEqual(both[0]?.cardIds, [57, 123], 'every card of the phone that holds it, in its order');
});

test('at most maxPerLanding phones per landing (the Free plan\'s 50 subrequests), a random share of them', () => {
  const many = Array.from({ length: 100 }, (_, i) => i);
  const picked = pickTargets(many, SONG_PUSHES.maxPerLanding, () => 0.5);
  assert.equal(picked.length, 40);
  assert.equal(new Set(picked).size, 40);
  assert.deepEqual(pickTargets([1, 2], 40, () => 0.99).sort(), [1, 2]);
});

test('only the landings the cloud hears within a minute push (a journal catching up stays quiet)', () => {
  const landed = (seq: number, atMs: number): JournalEntry => ({ kind: 'song.landed', gameId: 'g', seq, atMs, round: 1, position: seq, songId: seq }) as JournalEntry;
  const entries = [landed(1, 0), landed(2, 100_000), { kind: 'line.confirmed', gameId: 'g', seq: 3, atMs: 150_000, round: 1 } as JournalEntry, landed(4, 150_000)];
  assert.deepEqual(freshLandings(entries, (ms) => ms + 250, 160_000).map((e) => e.seq), [2, 4]);
});

test("the round's type and side from the public state (an older cloud's round: its kind's defaults)", () => {
  const state: PublicState = { ...emptyPublicState('26'), rounds: [{ number: 6, kind: 'normal', cardType: 'normal', side: 2, startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }, { number: 12, kind: 'special', startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }] };
  assert.deepEqual(landingRound(state, 6), { cardType: 'normal', side: 2 });
  assert.deepEqual(landingRound(state, 12), { cardType: 'especial', side: 1 });
  assert.equal(landingRound(state, 3), null);
});

test('the message: the song and the card numbers, a tap opens the first card; the service worker reads it back', () => {
  const message = buildSongPush({ songId: 64, title: 'Waka Waka', cardIds: [123, 57], atMs: 5 }, 'https://quina.barrakudesbegur.org', '26');
  assert.equal(message.notification.title, 'Ha sonat «Waka Waka»');
  assert.equal(message.notification.body, 'És als teus cartrons #123 i #57');
  assert.equal(SONG_PUSH_STRINGS.body([9]), 'És al teu cartró #9');
  assert.equal(SONG_PUSH_STRINGS.body([1, 2, 3]), 'És als teus cartrons #1, #2 i #3');
  assert.equal(message.notification.navigate, 'https://quina.barrakudesbegur.org/26/123');
  assert.deepEqual(readSongPush(JSON.parse(JSON.stringify(message))), message);
  assert.equal(readSongPush({ web_push: 8030, notification: { ...message.notification, data: { ...message.notification.data, kind: 'order' } } }), null);
  assert.equal(siteOrigin('https://quina.barrakudesbegur.org'), 'https://quina.barrakudesbegur.org');
  assert.equal(siteOrigin('mailto:someone@example.org'), null);
});

test('a landing: one push per phone holding the song, a gone subscription removed, nothing without links', async () => {
  const sent: { subId: string; message: unknown }[] = [];
  const removed: string[] = [];
  const outcomes: Record<string, PushResult> = { a: { outcome: 'sent', status: 201 }, b: { outcome: 'gone', status: 410 } };
  const room = new SongPushRoom({
    store: { live: async () => [link('a', [123]), link('b', [57]), link('c', [412])], remove: async (subId) => (removed.push(subId), true) },
    edition: '26',
    origin: 'https://quina.barrakudesbegur.org',
    fetchAsset: async () => Response.json(CARDS_JSON),
    signer: async () => ({ key: {} as CryptoKey, publicKey: 'p', subject: 's' }),
    send: async (l, message) => (sent.push({ subId: l.subId, message: JSON.parse(message) }), outcomes[l.subId] ?? { outcome: 'sent', status: 201 }),
    random: () => 0,
    log: () => undefined,
  });
  const state: PublicState = { ...emptyPublicState('26'), rounds: [{ number: 1, kind: 'normal', cardType: 'normal', startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }] };
  const landing = { kind: 'song.landed', gameId: 'g', seq: 9, atMs: 1000, round: 1, position: 3, songId: 6 } as Extract<JournalEntry, { kind: 'song.landed' }>;
  await room.landed([landing], state, (ms) => ms);
  assert.deepEqual(sent.map((s) => s.subId).sort(), ['a', 'b']);
  assert.equal(readSongPush(sent[0]?.message)?.notification.title, 'Ha sonat «Song 6»');
  assert.deepEqual(removed, ['b'], 'the push service says it is gone');
});
