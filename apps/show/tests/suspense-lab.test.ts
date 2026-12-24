// The Suspense lab's mashup (tools/suspense-lab): who joins, in which key and tempo, and who sings when. How it sounds is
// judged by ear.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, canEnd, clock, company, PLAN_BARS, ride, tempoAt, turnOf, wayIn, wordEnd, type Parts } from '../tools/suspense-lab/mashup.ts';

const SCALE = [0, 2, 4, 5, 7, 9, 11];
/** A song on the C major scale moved `key` semitones, its bass on I, V, vi and IV. */
function song(songId: number, bpm: number, key = 0, more: Partial<Parts> = {}): Parts {
  const row = (pcs: readonly number[]) => Array.from({ length: 12 }, (_, i) => (pcs.some((p) => (p + key) % 12 === i) ? 1 : 0));
  const beats = Array.from({ length: 37 }, (_, k) => 20 + (k * 60) / bpm);
  const bass = beats.slice(1).map((_, k) => row([[0, 7, 9, 5][Math.floor(Math.max(0, k - 4) / 4) % 4]]));
  const voice = beats.slice(1).map((_, k) => row([SCALE[k % 7], [0, 7, 9, 5][Math.floor(Math.max(0, k - 4) / 4) % 4]]));
  const level = (db: number) => beats.slice(1).map(() => db);
  return { songId, title: `Song ${songId}`, artist: `Artist ${songId}`, bpm, wobblePct: 0.2, cents: 0, before: 4, beats, notes: { vocals: voice, other: voice, bass }, levelDb: { vocals: level(-18), other: level(-20), bass: level(-20), drums: level(-18), mix: level(-14) },
    voice: { stepSec: 0.02, level: Array.from({ length: Math.round((36 * 60) / bpm / 0.02) }, () => 1) }, lines: [[-0.5, 7.4], [7.5, 15.6]], kick: { db: -20, steady: 1 }, windowStartSample: 0, groove: null, riff: null, ...more };
}

test('a slow song rides at double time, and one too far off does not ride at all', () => {
  assert.equal(ride(65, 130)?.per, 0.5);
  assert.equal(ride(128, 130)?.per, 1);
  assert.equal(ride(105, 130), null);
});

test('a guest moves the least that puts it in the groove’s key, its tuning too', () => {
  const near = { ...song(3, 126, 1), cents: 20 };
  const c = company(song(1, 128), song(2, 130), [near, song(4, 127, 6), song(5, 129)]);
  const guests = [c.first, c.second];
  const moved = guests.find((g) => g.song.songId === 3)!;
  assert.ok(Math.abs(moved.shift - -1.2) < 1e-9, `${moved.shift}`);
  assert.ok(guests.every((g) => g.song.songId !== 4), 'a tritone away stays out');
  assert.equal(c.base.shift, 0);
});

test('the tempo holds, then glides to the next song’s when it is within reach', () => {
  const c = company(song(1, 120), song(2, 128), [song(3, 124), song(4, 125)]);
  assert.ok(c.tempo.meets);
  assert.equal(tempoAt(c.tempo, 8), 120);
  assert.equal(tempoAt(c.tempo, 40), 128);
  const beats = clock(c.tempo);
  assert.equal(beats.length, PLAN_BARS * 4 + 1);
  assert.ok(beats.every((t, i) => i === 0 || t > beats[i - 1]));
  assert.ok(!company(song(1, 120), song(2, 100), [song(3, 124), song(4, 125)]).tempo.meets);
});

test('a ballad stands on another song’s groove', () => {
  const soft = song(1, 64, 0, { groove: false });
  const c = company(soft, song(2, 130), [song(3, 128), song(4, 126)]);
  assert.notEqual(c.base.song.songId, 1);
  assert.equal(c.a.per, 0.5);
});

/** Four songs that go together. */
const four = (more: Partial<Parts> = {}) => company(song(1, 120, 0, more), song(2, 128), [song(3, 124), song(4, 125)]);

test('one singer at a time, a riff at most with them, and the lines end up shorter', () => {
  for (const c of [four(), { ...four(), next: null }, four({ lines: [[0, 10.9], [10.8, 15.9]] })]) {
    const turns = arrange(c);
    for (let bar = 0; bar < PLAN_BARS; bar += 0.5) {
      const now = turns.filter((t) => t.bar <= bar && t.bar + t.bars > bar);
      assert.equal(now.filter((t) => t.part === 'voice').length, 1, `bar ${bar}`);
      assert.ok(now.length <= 2);
    }
    assert.deepEqual(new Set(turns.map((t) => t.who).filter((w) => w !== 'next')), new Set(['a', 'first', 'second']));
    for (let bar = 0; bar < PLAN_BARS - 2; bar++) assert.ok([1, 2].some((k) => canEnd(turns, bar + k)), 'it can end within two bars of any moment');
    // The playing song's own line falls on its own bars of the groove.
    assert.equal(turns.find((t) => t.who === 'a')!.bar % 4, 0);
  }
});

test('a turn lasts what its sentence lasts', () => {
  const says = (lines: [number, number][], most: number, per = 1) => turnOf({ song: song(1, 120, 0, { lines }), per }, most);
  assert.equal(says([[-0.5, 7.4], [7.5, 15.2]], 4), 4);
  assert.equal(says([[-0.5, 7.4], [7.5, 15.2]], 2), 2);
  assert.equal(says([[-0.4, 10.9], [10.8, 15.9]], 2), null, 'two bars would cut it in the middle');
  assert.equal(says([[-0.4, 10.9], [10.8, 15.9]], 4), 4);
  assert.equal(says([[0, 3.8]], 2, 0.5), 2, 'a slow song at half the beats');
});

test('a voice is cut between words, and brings its own way in', () => {
  const step = 0.02;
  const level = Array.from({ length: 400 }, (_, i) => (Math.abs(i * step - 5.9) < 0.05 ? 0 : 1));
  assert.ok(Math.abs(wordEnd({ voice: { stepSec: step, level }, beats: Array.from({ length: 17 }, (_, k) => k * 0.5) }, 6, 0.4, 0.1) - 5.9) < 0.06);
  const line = (lines: [number, number][], from = 0) => wayIn({ lines, voice: { stepSec: step, level: level.map((v, i) => (i * step < from ? 0 : v)) }, beats: Array.from({ length: 17 }, (_, k) => k * 0.5), before: 4 });
  assert.equal(line([[-1.3, 3.8]]), 1.3);
  assert.equal(line([[-3.9, 5.9]]), 0, 'the hook is the middle of a sentence');
  assert.ok(Math.abs(line([[0.4, 7.9]], 1.6) - 0.8) < 0.05, 'the sentence starts late, but the voice does not');
});
