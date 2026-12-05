// The song pushes (the user, 4 Dec 2026; src/ordering/song-pushes.ts, packages/protocol/song-push.ts): who gets pushed
// at a landing (a card of the round's type, the song on the round's side), how many at most, only fresh landings, and
// the message's words and shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPublicState, type JournalEntry, type PublicState } from '@quina/protocol';
import { buildSongPush, readSongPush, SONG_PUSH_STRINGS } from '../../../../packages/protocol/song-push.ts';
import type { PushResult } from '../../src/ordering/push-send.ts';
import { freshLandings, landingRound, queuedLandings, readCardSongs, siteOrigin, songTargets, SongPushRoom, type QueuedLanding, type SongLink, type SongPushDeps } from '../../src/ordering/song-pushes.ts';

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

test('the message: the song\'s name, then the card numbers; the cover; mutable; a tap opens the first card; the service worker reads it back', () => {
  const message = buildSongPush({ songId: 64, title: 'Waka Waka', cardIds: [123, 57], atMs: 5 }, 'https://quina.barrakudesbegur.org', '26');
  assert.equal(message.notification.title, 'Waka Waka', "the song's name alone, no quotes (the user, 5 Dec)");
  assert.equal(message.notification.body, '#123 i #57 la tenen');
  assert.equal(SONG_PUSH_STRINGS.body(['#9']), '#9 la té');
  assert.equal(SONG_PUSH_STRINGS.body(['Àvia', '#2', '#3']), 'Àvia, #2 i #3 la tenen');
  assert.equal(message.notification.icon, 'https://quina.barrakudesbegur.org/covers/64.jpg', 'the small JPEG, absolute, on the player\'s origin');
  assert.equal(message.mutable, true, "Safari 26.2+ hands it to the worker, which writes the cards' names in");
  assert.equal(message.notification.navigate, 'https://quina.barrakudesbegur.org/26/123');
  assert.equal(message.notification.tag, 'quina-song');
  assert.deepEqual(readSongPush(JSON.parse(JSON.stringify(message))), message);
  assert.equal(readSongPush({ web_push: 8030, mutable: true, notification: { ...message.notification, data: { ...message.notification.data, kind: 'order' } } }), null);
  assert.equal(readSongPush({ ...message, mutable: undefined }), null, 'a message from before the cover and the names');
  assert.equal(readSongPush({ ...message, notification: { ...message.notification, icon: undefined } }), null);
  assert.equal(siteOrigin('https://quina.barrakudesbegur.org'), 'https://quina.barrakudesbegur.org');
  assert.equal(siteOrigin('mailto:someone@example.org'), null);
});

test('a song push stays well under the 4 KB a push service carries, even with 30 cards holding the song', () => {
  const ids = Array.from({ length: 30 }, (_, i) => 1000 + i);
  const bytes = new TextEncoder().encode(JSON.stringify(buildSongPush({ songId: 135, title: 'x'.repeat(120), cardIds: ids, atMs: 1_800_000_000_000 }, 'https://quina.barrakudesbegur.org', '26'))).length;
  assert.ok(bytes < 3000, `${String(bytes)} bytes`);
});

/** The GameRoom's queue, in memory: its rows in landing order, and every write it took. */
function memoryQueue(rows: QueuedLanding[]) {
  const writes: string[] = [];
  const queue = {
    rows,
    writes,
    pending: () => [...queue.rows].sort((a, b) => a.atMs - b.atMs || a.seq - b.seq),
    advance: (landing: QueuedLanding, cursor: string) => {
      writes.push(`advance ${String(landing.seq)} ${cursor}`);
      queue.rows = queue.rows.map((r) => (r.seq === landing.seq ? { ...r, cursor } : r));
    },
    done: (landing: QueuedLanding) => {
      writes.push(`done ${String(landing.seq)}`);
      queue.rows = queue.rows.filter((r) => r.seq !== landing.seq);
    },
  };
  return queue;
}

const NOW = 1_000_000;
const landing = (seq: number, songId: number, atMs = NOW - 1000): QueuedLanding => ({ gameId: 'g', seq, cardType: 'normal', side: 1, songId, atMs, cursor: '' });
/** `n` phones, each with card 123 (songs 1–12 on side 1), ids sortable as their number. */
const phones = (n: number) => Array.from({ length: n }, (_, i) => link(`p${String(i).padStart(4, '0')}`, [123]));

function room(links: SongLink[], queue: ReturnType<typeof memoryQueue>, extra: Partial<SongPushDeps> = {}) {
  const sent: { subId: string; songId: number | undefined }[] = [];
  let later = 0;
  const deps: SongPushDeps = {
    store: { live: async () => links, remove: async () => true },
    queue,
    edition: '26',
    origin: 'https://quina.barrakudesbegur.org',
    fetchAsset: async () => Response.json(CARDS_JSON),
    signer: async () => ({ key: {} as CryptoKey, publicKey: 'p', subject: 's' }),
    send: async (l, message) => {
      sent.push({ subId: l.subId, songId: readSongPush(JSON.parse(message))?.notification.data.songId });
      return { outcome: 'sent', status: 201 };
    },
    later: () => void later++,
    now: () => NOW,
    log: () => undefined,
    ...extra,
  };
  return { songs: new SongPushRoom(deps), sent, laters: () => later };
}

test('a landing: every phone holding the song, once; a gone subscription removed; the landing then leaves the queue', async () => {
  const removed: string[] = [];
  const queue = memoryQueue([landing(9, 6)]);
  const outcomes: Record<string, PushResult> = { b: { outcome: 'gone', status: 410 } };
  const pushed: { subId: string; title: string | undefined }[] = [];
  const { songs } = room([], queue, {
    store: { live: async () => [link('a', [123]), link('b', [57]), link('c', [412])], remove: async (subId) => (removed.push(subId), true) },
    send: async (l, message) => {
      pushed.push({ subId: l.subId, title: readSongPush(JSON.parse(message))?.notification.title });
      return outcomes[l.subId] ?? { outcome: 'sent', status: 201 };
    },
  });
  await songs.drain();
  assert.deepEqual(pushed, [{ subId: 'a', title: 'Song 6' }, { subId: 'b', title: 'Song 6' }], 'the especial card rests in a normal round');
  assert.deepEqual(removed, ['b'], 'the push service says it is gone');
  assert.deepEqual(queue.rows, []);
});

test('600 phones subscribed, 200 holding the song: every one pushed once, six at a time, the cursor after each six', async () => {
  const holding = phones(200);
  const others = Array.from({ length: 400 }, (_, i) => link(`q${String(i)}`, [57]));
  const queue = memoryQueue([landing(1, 2)]);
  const { songs, sent, laters } = room([...holding, ...others], queue);
  await songs.drain();
  assert.equal(sent.length, 200);
  assert.equal(new Set(sent.map((s) => s.subId)).size, 200, 'nobody twice');
  assert.deepEqual(queue.rows, []);
  assert.equal(laters(), 0, 'one drain holds it (2,000 subrequests)');
  assert.equal(queue.writes.filter((w) => w.startsWith('advance')).length, Math.ceil(200 / 6));
});

test("a queue bigger than one drain's subrequests goes on in the alarm's, from the cursor, in landing order, none twice", async () => {
  const holding = phones(20);
  const queue = memoryQueue([landing(2, 3, NOW - 500), landing(1, 2, NOW - 900)]);
  // 25 subrequests a drain: the D1 read, then 3 per push (a try, its retry, a delete): 6 + 2 pushes, never more.
  const { songs, sent, laters } = room(holding, queue, { budget: 25 });
  await songs.drain();
  assert.equal(sent.length, 6, 'the first six, then out of budget');
  assert.equal(laters(), 1, 'it asks for the alarm');
  assert.equal(queue.rows.find((r) => r.seq === 1)?.cursor, 'p0005');
  for (let run = 0; run < 20 && queue.rows.length > 0; run++) await songs.drain();
  assert.equal(sent.length, 40, 'twenty phones, two landings');
  assert.deepEqual(sent.slice(0, 20).map((s) => s.songId), Array(20).fill(2), 'the first landing first');
  assert.deepEqual(sent.slice(20).map((s) => s.songId), Array(20).fill(3));
  for (const songId of [2, 3]) assert.equal(new Set(sent.filter((s) => s.songId === songId).map((s) => s.subId)).size, 20, `song ${String(songId)}: each phone once`);
  assert.deepEqual(queue.rows, []);
});

test('a drain that stops mid-landing (the room restarting) resumes after the cursor', async () => {
  const queue = memoryQueue([{ ...landing(1, 2), cursor: 'p0011' }]);
  const { songs, sent } = room(phones(20), queue);
  await songs.drain();
  assert.deepEqual(sent.map((s) => s.subId), phones(20).slice(12).map((l) => l.subId));
});

test('one drain at a time; a landing queued meanwhile is pushed by the drain running', async () => {
  const queue = memoryQueue([landing(1, 2)]);
  const { songs, sent } = room(phones(3), queue, {});
  const first = songs.drain();
  queue.rows = [...queue.rows, landing(2, 3)];
  const second = songs.drain();
  await Promise.all([first, second]);
  assert.deepEqual(sent.map((s) => s.songId), [2, 2, 2, 3, 3, 3]);
});

test('a landing gone stale while queued, pushes off, or the cards unreadable: dropped from the queue, nothing sent', async () => {
  const stale = memoryQueue([landing(1, 2, NOW - 6 * 60_000)]);
  const a = room(phones(3), stale);
  await a.songs.drain();
  assert.deepEqual([a.sent.length, stale.rows.length], [0, 0]);
  const off = memoryQueue([landing(1, 2)]);
  const b = room(phones(3), off, { signer: async () => null });
  await b.songs.drain();
  assert.deepEqual([b.sent.length, off.rows.length], [0, 0]);
  const noCards = memoryQueue([landing(1, 2)]);
  const c = room(phones(3), noCards, { fetchAsset: async () => new Response('<!doctype html>', { status: 200 }) });
  await c.songs.drain();
  assert.deepEqual([c.sent.length, noCards.rows.length], [0, 0]);
});

test('the queue keeps fresh landings with the round as the landing found it', () => {
  const state: PublicState = { ...emptyPublicState('26'), rounds: [{ number: 6, kind: 'normal', cardType: 'normal', side: 2, startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }] };
  const entries = [{ kind: 'song.landed', gameId: 'g', seq: 4, atMs: 100, round: 6, position: 0, songId: 21 } as JournalEntry, { kind: 'song.landed', gameId: 'g', seq: 5, atMs: 100, round: 7, position: 0, songId: 22 } as JournalEntry];
  assert.deepEqual(queuedLandings(entries, state, (ms) => ms + 50, 1000), [{ gameId: 'g', seq: 4, cardType: 'normal', side: 2, songId: 21, atMs: 150, cursor: '' }], 'a round the state lacks: none');
});
