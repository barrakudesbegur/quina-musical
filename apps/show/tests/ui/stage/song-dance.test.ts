// What moves over a whole song (apps/stage/model/song-dance.ts), drawn here phrase by phrase: at most one thing at a
// time, mostly rest in a cool round, the drum only in a hot one, still while people read and before a Spin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StepClock } from '../../../../stage/model/music-steps.ts';
import { SONG_DANCE, phraseMove, songDance, type DancedSong } from '../../../../stage/model/song-dance.ts';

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
