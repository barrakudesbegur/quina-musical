// `mark-bob` (ANIMATIONS.md, the user, 28 Nov): the beat adapter (the feed's `state.beat`, or a demo's `&bpm=`), the
// pulse's grid by tempo and bar, put on the document timeline from the downbeat on the cloud's clock, and when it bobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOB, bobOn, heardBeat, landingAccent, pulseGrid, pulseStyle, songBeat, songMarksBob, type BobClock } from '../../../../player/logic/beat.ts';
import { beatsPerSide } from '../../../../../packages/rules/beat-glide.ts';
import { yourSongOf } from '../../../../player/logic/your-song.ts';
import type { PublicBeat, PublicState } from '../../../../player/feed/public.ts';

const state = (beat: unknown) => ({ scene: 'play', beat }) as unknown as PublicState;
const LANDING = { position: 3, songId: 7, atMs: 1_000_000 };

test('the adapter reads state.beat; absent or null is no beat', () => {
  const beat: PublicBeat = { bpm: 120, beatsPerBar: 4, downbeatAtMs: 5000 };
  assert.deepEqual(songBeat(state(beat), LANDING), beat);
  assert.equal(songBeat(state(undefined), LANDING), null, 'an older feed: no field');
  assert.equal(songBeat(state(null), LANDING), null, 'no song heard');
  assert.equal(songBeat(null, null), null);
  assert.equal(songBeat(state({ bpm: -1, beatsPerBar: 4, downbeatAtMs: 0 }), LANDING), null, 'a bad bpm');
  assert.equal(songBeat(state({ bpm: 120, beatsPerBar: 4 }), LANDING), null, 'no downbeat');
  assert.deepEqual(songBeat(state({ bpm: 120, downbeatAtMs: 9 }), LANDING), { bpm: 120, beatsPerBar: 4, downbeatAtMs: 9 }, 'no bar: 4');
});

test("a demo's &bpm= builds a 4-beat bar from the latest landing; the feed's own beat wins", () => {
  assert.deepEqual(songBeat(state(undefined), LANDING, 120), { bpm: 120, beatsPerBar: BOB.demoBeatsPerBar, downbeatAtMs: LANDING.atMs });
  assert.equal(songBeat(state(undefined), null, 120), null, 'nothing landed yet: no song heard');
  const sent: PublicBeat = { bpm: 98, beatsPerBar: 3, downbeatAtMs: 42 };
  assert.deepEqual(songBeat(state(sent), LANDING, 120), sent);
});

test('one side per beat; a fast pulse takes two beats a side (a bar in 3/4), never off the beat', () => {
  const side = (bpm: number, bar: number) => beatsPerSide(bpm, bar, BOB.maxSidesPerMinute);
  assert.equal(side(120, 4), 1);
  assert.equal(side(136.19, 4), 1, 'a 136 bpm dance song: still every beat');
  assert.equal(side(140, 4), 1);
  assert.equal(side(158, 4), 1);
  assert.equal(side(171, 4), 1, 'Shin Chan pulses on every beat');
  assert.equal(side(184, 3), 3, 'a 3/4 bar: one side per bar, never a half bar (off the beat)');
  assert.equal(side(184, 2), 2);
  assert.equal(side(380, 4), 4, 'very fast: a bar a side');
  assert.equal(side(60, 4), 1, 'slow songs: still one side per beat');
});

/** A phone whose clock is 250 ms behind the cloud's, whose page opened 10 s ago (timeline 10 000 at local 2 000 000). */
const clock = (localNowMs: number): BobClock => ({ offsetMs: 250, localNowMs, timelineNowMs: localNowMs - 1_990_000 });

test("the pulse's grid: a side per cycle, from the downbeat put on the document timeline", () => {
  // The downbeat at cloud 1 999 750 = local 1 999 500 = timeline 9 500 (half a second ago).
  assert.deepEqual(pulseGrid({ bpm: 120, beatsPerBar: 4, downbeatAtMs: 1_999_750 }, clock(2_000_000)), { periodMs: 500, anchorMs: 9500 });
  assert.deepEqual(pulseGrid({ bpm: 171, beatsPerBar: 4, downbeatAtMs: 1_999_750 }, clock(2_000_000))?.periodMs, 60_000 / 171, 'dance tracks keep their full beat');
  // A cloud 50 ms further ahead: the downbeat 50 ms earlier on the phone.
  assert.equal(pulseGrid({ bpm: 120, beatsPerBar: 4, downbeatAtMs: 1_999_750 }, { ...clock(2_000_000), offsetMs: 300 })?.anchorMs, 9450);
  // A Spin's landing ahead stays ahead: the pulse glides to it (packages/rules/beat-glide.ts).
  assert.equal(pulseGrid({ bpm: 120, beatsPerBar: 4, downbeatAtMs: 2_003_250 }, clock(2_000_000))?.anchorMs, 13_000);
  assert.equal(pulseGrid(null, clock(0)), null, 'no beat: the idle pulse');
  assert.deepEqual(pulseStyle({ periodMs: 1000, delayMs: -500 }), { period: '1000ms', delay: '-500ms' });
});

test('the marks bob while the round plays: never a Check, a Celebration, the Pausa or offline; with no beat, to the idle pulse', () => {
  const on = { scene: 'play', paused: false, offline: false };
  assert.equal(bobOn(on), true);
  for (const scene of ['check', 'celebration', 'interval', 'roundStart', 'before', 'after']) assert.equal(bobOn({ ...on, scene }), false, scene);
  assert.equal(bobOn({ ...on, paused: true }), false);
  assert.equal(bobOn({ ...on, offline: true }), false);
});

test('what the pulse hears: nothing known before the live feed or while it is down; the idle pulse, not known, with the laptop link lost', () => {
  const beat: PublicBeat = { bpm: 120, beatsPerBar: 4, downbeatAtMs: 5000 };
  const live = { ...state(beat), link: { online: true, sinceMs: 0 } } as PublicState;
  assert.deepEqual(heardBeat({ feedOnline: true, state: live, beat }), { beat, known: true });
  assert.deepEqual(heardBeat({ feedOnline: true, state: live, beat: null }), { beat: null, known: true }, 'no song: the idle pulse, known');
  assert.equal(heardBeat({ feedOnline: false, state: live, beat }), null, 'a state saved at boot, or the feed down: not known yet');
  assert.equal(heardBeat({ feedOnline: true, state: null, beat: null }), null, 'no state yet');
  const lost = { ...live, link: { online: false, sinceMs: 0 } } as PublicState;
  assert.deepEqual(heardBeat({ feedOnline: true, state: lost, beat }), { beat: null, known: false }, "the cloud's last beat may be stale");
});

test('song marks on Historial and the compact reel need a current match and a live beat', () => {
  const beat = { bpm: 120, beatsPerBar: 4, downbeatAtMs: LANDING.atMs };
  const live = { ...state(beat), link: { online: true, sinceMs: 0 } };
  const match = {
    scene: 'play', paused: false, offline: false, round: { number: 1, kind: 'normal' },
    songs: new Set([LANDING.songId, 17]), latest: LANDING, spin: null, nowMs: LANDING.atMs + 500,
  } as const;
  const input = { state: live, feedOnline: true, beat, yourSong: yourSongOf(match) };
  assert.ok(songMarksBob(input));
  assert.equal(songMarksBob({ ...input, yourSong: yourSongOf({ ...match, songs: new Set([17]) }) }), false, 'earlier matches alone');
  assert.equal(songMarksBob({ ...input, yourSong: yourSongOf({ ...match, spin: { startAtMs: match.nowMs, landAtMs: null } }) }), false);
  assert.equal(songMarksBob({ ...input, beat: null }), false, 'no song heard');
  assert.equal(songMarksBob({ ...input, feedOnline: false }), false);
  assert.equal(songMarksBob({ ...input, state: { ...live, link: { online: false, sinceMs: 0 } } }), false);
});

test('corner accents run for four seconds from the landing, including on a late connection', () => {
  assert.equal(landingAccent(null, LANDING.atMs), false);
  assert.equal(landingAccent(LANDING, LANDING.atMs - 1), false);
  assert.equal(landingAccent(LANDING, LANDING.atMs), true);
  assert.equal(landingAccent(LANDING, LANDING.atMs + 3999), true);
  assert.equal(landingAccent(LANDING, LANDING.atMs + 4000), false);
});
