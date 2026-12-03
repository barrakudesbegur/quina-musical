// The Repeat (plan/repeat.ts, Q7 and Q8): where a song's sound starts and where its ending gets quiet, the seam from
// them, where the playing song's next seam falls, and a buffer with its seam baked in that loops by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { audibleEndSec, bakeRepeat, firstSoundSec, passSeconds, repeatSeam, resumeSec, runOutAt, seamAt, songReference, soundBounds } from '../engine/src/plan/repeat.ts';
import { arrayFrames } from '../engine/src/frames.ts';
import { REPEAT } from '../engine/src/config.ts';
import type { Analysis } from '../engine/src/analysis.ts';

const SR = 1000;

/** A mono "song": a tone at `amp` per second, from `amps` (one value per second). */
const song = (amps: number[]): Float32Array => {
  const out = new Float32Array(amps.length * SR);
  for (let i = 0; i < out.length; i++) out[i] = amps[Math.floor(i / SR)] * Math.sin(i * 0.3);
  return out;
};

const ref = { startSec: 2, sec: 3 };
const end = { windowSec: 0.25, dropDb: -12 };
const start = { windowSec: 0.01, dropDb: -40 };

test('the ending gets quiet where the song falls 12 dB under its hook: trailing silence and a fade-out stay out', () => {
  // A hook at 1.0 from 2 s, the song at 1.0 until 20 s, then a fade 0.5, 0.2, 0.1, 0.02 and 3 s of silence.
  const amps = [...Array(20).fill(1), 0.5, 0.2, 0.1, 0.02, 0, 0, 0];
  // 0.5 is −6 dB (kept), 0.2 is −14 dB (out): the cut is at 21 s.
  assert.equal(audibleEndSec(arrayFrames([song(amps)]), SR, ref, end), 21);
  assert.equal(audibleEndSec(arrayFrames([song(amps)]), SR, ref, { ...end, dropDb: -24 }), 23, '0.1 is −20 dB: kept at −24');
  // Stereo: a channel that goes on counts.
  assert.equal(audibleEndSec(arrayFrames([song(amps), song([...Array(25).fill(1), 0, 0])]), SR, ref, end), 25);
  // A hard ending ends at its last sample; a song never as loud after its hook ends where the hook does.
  assert.equal(audibleEndSec(arrayFrames([song(Array(30).fill(1))]), SR, ref, end), 30);
  assert.equal(audibleEndSec(arrayFrames([song([1, 1, 1, 1, 1, ...Array(10).fill(0.05)])]), SR, ref, end), 5);
  assert.equal(audibleEndSec(arrayFrames([song(Array(10).fill(0))]), SR, ref, end), 10, 'a silent hook: nothing to measure against');
});

test("the song starts at its first sound within 40 dB of its hook: the file's leading silence stays out", () => {
  // 1.5 s of silence, then a fade-in: 0.001 (−60 dB: inaudible), then 0.02 (−34 dB, its first sound) from 2.5 s.
  const amps = [0, 0.001, 0.02, 1, 1, 1, 1, 1];
  const lead = song(amps);
  lead.fill(0, 0, 1500);
  assert.equal(firstSoundSec(arrayFrames([lead]), SR, { startSec: 3, sec: 3 }, start), 2);
  // Stereo: the first channel to sound counts. A song sounding at once starts at 0; a silent one at 0.
  assert.equal(firstSoundSec(arrayFrames([lead, song([0, 1, 1, 1, 1, 1, 1, 1])]), SR, { startSec: 3, sec: 3 }, start), 1);
  assert.equal(firstSoundSec(arrayFrames([song(Array(8).fill(1))]), SR, ref, start), 0);
  assert.equal(firstSoundSec(arrayFrames([song(Array(8).fill(0))]), SR, ref, start), 0);
  // It reads windows of 10 ms: a sound starting mid-second is found to the window.
  const late = song(Array(8).fill(1));
  late.fill(0, 0, 1234);
  assert.equal(firstSoundSec(arrayFrames([late]), SR, ref, start), 1.23);
});

test("both bounds are measured against the song's best hook from its pickup", () => {
  const analysis = { hooks: [{ id: 'm', tag: 'main', valid: true, downbeatSec: 1, pickupSec: 0.5 }, { id: 'b', tag: 'best', valid: true, downbeatSec: 4, pickupSec: 1 }] } as unknown as Analysis;
  assert.deepEqual(songReference(analysis, REPEAT), { startSec: 3, sec: REPEAT.refSec });
  const amps = [0, 0.02, ...Array(20).fill(1), 0.5, 0.2, 0];
  assert.deepEqual(soundBounds(arrayFrames([song(amps)]), SR, songReference(analysis, REPEAT), REPEAT), { startSec: 1, endSec: 23 });
});

test('the seam starts again at the first sound and cuts where the ending gets quiet; at the cut the song is a crossfade on', () => {
  const seam = repeatSeam(213.27, { startSec: 1, endSec: 206.52 }, 0.15);
  assert.deepEqual(seam, { fromSec: 1, cutSec: 206.52, xfadeSec: 0.15 });
  assert.equal(resumeSec(seam), 1.15, 'its first 0.15 s fade in as the pass before fades out');
  assert.equal(repeatSeam(200, { startSec: 0.02, endSec: 199 }, 0.15).fromSec, 0.02);
  // Not measured (absent bounds): the file's start and its end.
  assert.deepEqual(repeatSeam(200, null, 0.15), { fromSec: 0, cutSec: 200, xfadeSec: 0.15 });
  assert.deepEqual(repeatSeam(200, { endSec: 190 }, 0.15), { fromSec: 0, cutSec: 190, xfadeSec: 0.15 });
  // Never a pass shorter than two crossfades, never past the file.
  assert.deepEqual(repeatSeam(10, { startSec: 5, endSec: 4 }, 0.15), { fromSec: 5, cutSec: 5.3, xfadeSec: 0.15 });
  assert.deepEqual(repeatSeam(10, { startSec: 1, endSec: 12 }, 0.15), { fromSec: 1, cutSec: 10, xfadeSec: 0.15 });
});

test("the playing song's next seam is its cut on its clock, at once when it is already past it; each pass is from cut to cut", () => {
  const deck = { startCtx: 100, offset: 20, rate: 1 }; // song second 20 at context 100
  const seam = { fromSec: 1, cutSec: 206.52, xfadeSec: 0.15 };
  assert.equal(seamAt(deck, seam, 101), 286.52);
  assert.equal(seamAt(deck, seam, 300), 300, 'left playing in its quiet tail: now');
  // At each cut the next pass is at 1.15 s (it started at its first sound 0.15 s before): 205.37 s to the next cut.
  assert.ok(Math.abs(passSeconds(deck, seam) - 205.37) < 1e-9);
  assert.ok(Math.abs(passSeconds({ ...deck, rate: 1.04 }, seam) - 205.37 / 1.04) < 1e-9);
});

test('a song that runs out hands over before its audio dies, never later than its margin before the file ends', () => {
  const deck = { startCtx: 100, offset: 20, rate: 1, endCtx: 200 }; // the file ends at 120 s, context 200
  assert.equal(runOutAt(deck, null, 2.5, 2), 197.5, 'no measured end: the file end less the margin');
  assert.equal(runOutAt(deck, 108, 2.5, 2), 186, 'its audio dies at 108 s (context 188): 2 s ahead');
  assert.equal(runOutAt(deck, 119.9, 2.5, 2), 197.5, 'the margin still applies');
  assert.equal(runOutAt({ ...deck, rate: 2 }, 108, 2.5, 2), 100 + (108 - 20) / 2 - 2);
});

test("a baked Repeat loops by itself: its last 0.15 s is the equal-power crossfade into the song's first 0.15 s", () => {
  const sr = 1000;
  // A ramp, so every sample says where it came from: sample i of the song is i.
  const songFrames = Float32Array.from({ length: 10_000 }, (_, i) => i);
  const seam = { fromSec: 1, cutSec: 9, xfadeSec: 0.15 };
  const first = 0.5;
  const channels = [songFrames.slice(500, 9000)];
  const baked = bakeRepeat(channels, sr, first, seam);
  assert.equal(baked.loopStartSec, 0.65, "it loops from the song's 1.15 s, where the crossfade has brought it");
  assert.equal(baked.loopEndSec, 8.5, 'to its cut');
  const out = baked.channels[0];
  // Untouched before the crossfade: the song from 0.5 s.
  for (let i = 0; i < 8350; i += 997) assert.equal(out[i], 500 + i);
  // In the crossfade (its last 150 samples): the outgoing (song 8850…8999) fading out, the incoming (song 1000…1149, its
  // first sound on) in, equal power (the gains' squares sum to 1).
  for (const k of [0, 1, 37, 75, 112, 148, 149]) {
    const u = (k + 0.5) / 150;
    const want = (8850 + k) * Math.cos((u * Math.PI) / 2) + (1000 + k) * Math.sin((u * Math.PI) / 2);
    assert.ok(Math.abs(out[8350 + k] - want) < 1e-2, `sample ${k} of the crossfade`);
  }
  // After its last sample (the incoming's song 1149, all but 0.005 of it) the loop goes on from the song's 1150.
  assert.equal(out[650], 1150);
});
