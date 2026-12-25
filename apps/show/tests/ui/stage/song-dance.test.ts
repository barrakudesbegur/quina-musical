// What moves over a whole song (apps/stage/model/song-dance.ts), drawn here phrase by phrase: at most one thing at a
// time, mostly rest in a cool round, the drum only in a hot one, still while people read and before a Spin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StepClock } from '../../../../stage/model/music-steps.ts';
import { DanceFollower, SONG_DANCE, drumPose, phraseMove, songDance, type DancedSong } from '../../../../stage/model/song-dance.ts';

const T = 1_800_000_000_000;
const clock = (bpm = 120) => {
  const c = new StepClock();
  c.hear({ bpm, beatsPerBar: 4, downbeatAtMs: T, phraseBar: 0 }, T - 1000);
  return c;
};
const song = (songId: number, over: Partial<DancedSong> = {}): DancedSong => ({ songId, landedAtMs: T, spinAtMs: null, ...over });
/** A song's phrases, a letter each: W window, T title, D drum, · rest. */
function score(songId: number, heat: number, bpm = 120, sec = 64): string {
  const c = clock(bpm);
  const phraseMs = (16 * 60_000) / bpm;
  const seen: string[] = [];
  for (let ms = 0; ms < sec * 1000 - 100; ms += 1000 / 60) {
    const d = songDance(song(songId), c.at(T + ms)!, T + ms, () => heat);
    const p = Math.floor((ms + 0.12 * (60_000 / bpm)) / phraseMs);
    seen[p] ??= '·';
    if (d) seen[p] = { window: 'W', wave: 'T', drum: 'D' }[d.move];
  }
  return seen.join('');
}

test('the rhythm of a whole song, by heat', () => {
  assert.equal(score(0, 0.1), '··' + '··W···', 'cool: one phrase in four at most');
  assert.equal(score(2, 0.4), '·' + '·W·T·W·', 'warm: every other one');
  assert.equal(score(0, 0.6), 'D·TD·WD·', 'hot: the drum too');
  assert.equal(score(0, 0.9), 'DTD·DWD·', 'very hot');
  for (let id = 1; id <= 140; id++) {
    const rest = (s: string) => [...s].filter((x) => x === '·').length;
    assert.ok(!/[D]/.test(score(id, 0.1) + score(id, 0.4)), 'the drum dances only hot');
    assert.ok(rest(score(id, 0.1)) >= 6 && rest(score(id, 0.4)) >= 4 && rest(score(id, 0.9)) >= 2, String(id));
  }
});

test('still while people read the title, and before a Spin', () => {
  for (const bpm of [70, 96, 128, 171]) {
    const c = clock(bpm);
    for (let id = 0; id < 24; id++) {
      const s = song(id, { spinAtMs: T + 25_000 });
      for (let ms = 0; ms < 25_000; ms += 20) {
        const d = songDance(s, c.at(T + ms)!, T + ms, () => 0.9);
        // A window's hit starts to rise a little before its beat.
        assert.ok(!d || (ms >= SONG_DANCE.readMs - 0.13 * (60_000 / bpm) && ms < 25_000 - SONG_DANCE.beforeSpinMs), `${bpm} bpm, song ${id}, ${ms} ms`);
      }
    }
  }
});

test('the drum comes in from rest and goes back to it; a phrase keeps the heat it began with', () => {
  const c = clock();
  const at = (ms: number, heatAt: (t: number) => number = () => 0.9) => songDance(song(0), c.at(T + ms)!, T + ms, heatAt);
  assert.equal(phraseMove(0, 2, 'fire'), 'drum');
  assert.ok((at(16_000)?.gain ?? 0) < 0.01 && at(16_600)!.gain === 1 && (at(23_930)?.gain ?? 0) < 0.02);
  const rising = (t: number) => (t < T + 17_000 ? 0.6 : 0.9);
  assert.equal(at(20_000, rising)?.move, 'wave');
  assert.equal(at(20_000, rising)?.level, 'hot');
});

test('without phrases (an older engine) or music, rest', () => {
  const c = new StepClock();
  c.hear({ bpm: 120, beatsPerBar: 4, downbeatAtMs: T }, T);
  for (let ms = 0; ms < 40_000; ms += 100) assert.equal(songDance(song(0), c.at(T + ms)!, T + ms, () => 0.9), null);
});

test('a dance cut short goes back to rest over a few frames; one at its end is over', () => {
  const c = clock();
  const follower = new DanceFollower();
  const music = (ms: number) => c.at(T + ms)!;
  const dance = songDance(song(0), music(18_000), T + 18_000, () => 0.9);
  assert.equal(dance?.move, 'drum');
  follower.follow(songDance(song(0), music(17_000), T + 17_000, () => 0.9), music(17_000), T + 17_000);
  assert.deepEqual(follower.follow(dance, music(18_000), T + 18_000), dance);
  const next = follower.follow(null, null, T + 18_100)!;
  assert.ok(next.gain > 0.5 && next.gain < 1 && Math.abs(next.step - dance!.step - 0.2) < 1e-6);
  assert.equal(follower.follow(null, null, T + 18_000 + SONG_DANCE.stopMs), null);
  // The window's last beat: no other hit after it.
  const last = { move: 'window', step: 15.8, perBar: 4, gain: 1, level: 'hot' } as const;
  follower.follow(last, music(1000), T);
  assert.equal(follower.follow(null, music(1000), T + 60), null);
});

test('Parlem let go in the middle of a phrase: the dance comes in from rest, never at full size', () => {
  const c = clock();
  const follower = new DanceFollower();
  const gainAt = (ms: number) => follower.follow(songDance(song(0), c.at(T + ms)!, T + ms, () => 0.9), c.at(T + ms)!, T + ms)!.gain;
  assert.equal(gainAt(18_000), 0);
  const half = gainAt(18_000 + SONG_DANCE.stopMs / 2);
  assert.ok(half > 0.3 && half < 0.7);
  assert.equal(gainAt(18_000 + SONG_DANCE.stopMs), 1);
});

test("the drum's pose: the window or the covers, never both, and the cover in the window hardly", () => {
  const at = (move: 'window' | 'wave' | 'drum', level: 'hot' | 'fire' = 'fire') => drumPose({ move, step: 4.5, perBar: 4, gain: 1, level });
  assert.equal(at('wave'), null);
  assert.equal(at('window')?.cover, null);
  const drum = at('drum')!;
  assert.ok(drum.swell === 0 && drum.wave === null);
  assert.ok(drum.cover!(2).up > 40 && drum.cover!(0).up < 15 && drum.cover!(0).tip === 0);
  assert.ok(at('drum', 'hot')!.cover!(2).up < drum.cover!(2).up, 'hotter, higher');
});
