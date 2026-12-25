// What moves over a whole song (apps/stage/model/song-dance.ts), drawn here phrase by phrase: at most one thing at a
// time, mostly rest in a cool round, the drum only in a hot one, still while people read and before a Spin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StepClock } from '../../../../stage/model/music-steps.ts';
import { DanceFollower, SONG_DANCE, drumPose, landingKnock, phraseMove, songDance, type DancedSong } from '../../../../stage/model/song-dance.ts';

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

/** The knock's push on the ring, frame by frame from a landing. */
function knocks(bpm: number | null, over: { beatsPerBar?: number; spinAtMs?: number | null } = {}) {
  const c = new StepClock();
  if (bpm !== null) c.hear({ bpm, beatsPerBar: over.beatsPerBar ?? 4, downbeatAtMs: T, phraseBar: 0 }, T - 1000);
  return (ms: number) => landingKnock(song(0, { spinAtMs: over.spinAtMs ?? null }), c.at(T + ms), T + ms);
}
const push = (at: ReturnType<typeof knocks>, ms: number) => drumPose(at(ms))?.knock ?? 0;
/** When it is at its hardest within 0.3 of a beat of each beat, ms from that beat, and how hard. */
function peaks(at: ReturnType<typeof knocks>, stepMs: number, beats: number): [number, number][] {
  return Array.from({ length: beats }, (_, n) => {
    let best: [number, number] = [0, 0];
    for (let d = -0.3 * stepMs; d <= 0.3 * stepMs; d += 1) if (push(at, n * stepMs + d) > best[1] + 1e-9) best = [d, push(at, n * stepMs + d)];
    return best;
  });
}

test("a landing's knock: nothing before it, the hit as it lands, weaker echoes exactly on the bar's other beats, then rest", () => {
  const at = knocks(128);
  const stepMs = 60_000 / 128;
  for (let ms = -400; ms < 0; ms += 5) assert.equal(at(ms), null);
  assert.equal(push(at, 0), 0, 'from rest');
  const [own, ...echoes] = peaks(at, stepMs, 5);
  assert.ok(own![0] > 0 && own![0] <= 40 && own![1] > 0.98, `the hit: ${own}`);
  assert.ok(echoes.slice(0, 3).every(([d]) => Math.abs(d) <= 1), `on the beats: ${echoes}`);
  assert.ok([0.55, 0.34, 0.2, 0].every((v, i) => Math.abs(echoes[i]![1] - v) < 0.02), String(echoes));
  assert.equal(at(4 * stepMs), null, 'one bar');
  for (let ms = 1; ms < 4 * stepMs; ms++) {
    const pose = drumPose(at(ms))!;
    assert.ok(pose.swell === 0 && pose.cover === null, 'nothing else moves with it');
  }
});

test('a slow song, a waltz and a very fast one: the echoes within 2 s and in the bar; no beat known: the hit alone', () => {
  const heard = (bpm: number, beatsPerBar?: number) => peaks(knocks(bpm, { beatsPerBar }), (bpm > 178 ? 2 : 1) * (60_000 / bpm), 5).filter(([, v]) => v > 0.1).length;
  assert.deepEqual([heard(70), heard(100), heard(128), heard(128, 3), heard(194)], [3, 4, 4, 3, 2]);
  for (const at of [knocks(null)]) {
    assert.ok(push(at, 35) > 0.98);
    for (let ms = 460; ms < 5000; ms += 5) assert.ok(push(at, ms) < 0.01);
    assert.equal(at(700), null);
  }
  // A beat that isn't the landing's (another song's still): no echo off the song's own.
  const c = new StepClock();
  c.hear({ bpm: 128, beatsPerBar: 4, downbeatAtMs: T + 900, phraseBar: 0 }, T - 1000);
  assert.equal(landingKnock(song(0), c.at(T + 100), T + 100)?.knock?.echoes, 0);
});

test('a Spin pressed at once ends the knock over a few frames', () => {
  assert.equal(knocks(128, { spinAtMs: T + 600 })(100), null);
  const at = knocks(128);
  const follower = new DanceFollower();
  const c = clock(128);
  let last = 0;
  for (let ms = 0; ms <= 60; ms += 16) last = drumPose(follower.follow(at(ms), c.at(T + ms), T + ms))!.knock;
  assert.ok(last > 0.7);
  for (let ms = 64; ms < 64 + SONG_DANCE.stopMs; ms += 16) {
    const v = drumPose(follower.follow(null, null, T + ms))?.knock ?? 0;
    assert.ok(v <= last && last - v < 0.35, `${ms} ms`);
    last = v;
  }
  assert.equal(follower.follow(null, null, T + 64 + SONG_DANCE.stopMs), null);
});

test('after the knock the song is still until people have read, as before', () => {
  const c = clock();
  const at = (ms: number) => landingKnock(song(0), c.at(T + ms), T + ms) ?? songDance(song(0), c.at(T + ms)!, T + ms, () => 0.9);
  for (let ms = 2000; ms < SONG_DANCE.readMs - 70; ms += 10) assert.equal(at(ms), null);
});
