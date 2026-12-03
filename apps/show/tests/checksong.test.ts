// A Check's revealed song (plan/checksong.ts): its Repeat (plan/repeat.ts measures the seam: tests/repeat.test.ts), the
// snippet's loop back to its start, how a late start joins its pass, and when the snippet hands over to the full song.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atFrame, breakOnset, entryOffset, equalPowerCurves, handoverAt, passAt, pickupLoop, repeatLoop, resumePass, snippetStartSec, songSecAt, groanDelaySec, wowCents } from '../engine/src/plan/checksong.ts';
import { repeatSeam } from '../engine/src/plan/repeat.ts';
import { arrayFrames } from '../engine/src/frames.ts';
import { FLOW, REPEAT } from '../engine/src/config.ts';


test("the revealed song is a Repeat (Q7): from the hook's pickup to its cut, then from its first sound, the same seam as a song left playing", () => {
  // A song of 100 s whose first sound is at 1.2 s and whose ending gets quiet at 96.5 s, revealed from its pickup at 19.5 s.
  const seam = repeatSeam(100, { startSec: 1.2, endSec: 96.5 }, REPEAT.xfadeSec);
  assert.deepEqual(repeatLoop(19.5, seam), { startSec: 19.5, fromSec: 1.2, outSec: 96.5, xfadeSec: REPEAT.xfadeSec });
  // Each later pass starts at the first sound, fading in over the seam's crossfade as the pass before fades out.
  assert.equal(repeatLoop(19.5, repeatSeam(100, { startSec: 0, endSec: 100 }, 0.15)).fromSec, 0);
  // A hook nearer the cut than two crossfades still plays that long.
  assert.equal(repeatLoop(96.4, seam).outSec, 96.4 + 2 * REPEAT.xfadeSec);
});

test('the snippet loops back to its start before its own fade-out, never shorter than two crossfades', () => {
  const c = FLOW.check;
  const loop = pickupLoop({ startSec: 0, endSec: 3 - c.snippetTailSec, xfadeSec: c.pickupXfadeSec });
  assert.deepEqual(loop, { startSec: 0, fromSec: 0, outSec: 3 - c.snippetTailSec, xfadeSec: c.pickupXfadeSec });
  assert.ok(loop.outSec <= 3 - 0.15, "its crossfade ends before snippets.py's 0.15 s fade-out");
  assert.deepEqual(pickupLoop({ startSec: 0, endSec: 0.1, xfadeSec: 0.15 }).outSec, 0.3);
});

test('a late start joins its pass as far in as the reveal is old, else from the pickup', () => {
  const loop = { startSec: 19.5, fromSec: 1.2, outSec: 96.5, xfadeSec: 0.15 };
  assert.equal(entryOffset(loop, 0, 0.5), 19.5);
  assert.equal(entryOffset(loop, -0.2, 0.5), 19.5, 'early: at the pickup');
  assert.equal(entryOffset(loop, 1.25, 0.5), 20.75);
  assert.equal(entryOffset({ startSec: 0, fromSec: 0, outSec: 2.8, xfadeSec: 0.15 }, 2.4, 0.5), 0, 'too close to the jump: from the pickup');
});

test('the handover starts on a frame once the snippet is at its level and ends before the snippet jumps', () => {
  const sr = 48000;
  const at = handoverAt({ now: 10.0001, voiceAt: 10.01, outAt: 12.6, leadSec: 0.05, xfadeSec: 0.05, sampleRate: sr });
  assert.ok(at != null && at >= 10.0501 && at - 10.0501 < 1 / sr);
  assert.equal(at, atFrame(10.0501, sr));
  assert.ok(Math.abs(at * sr - Math.round(at * sr)) < 1e-6, 'on a whole frame');
  assert.equal(handoverAt({ now: 9, voiceAt: 10.01, outAt: 12.6, leadSec: 0.05, xfadeSec: 0.05, sampleRate: sr }), atFrame(10.01, sr), 'not before the fade-in ends');
  assert.equal(handoverAt({ now: 12.52, voiceAt: 10.01, outAt: 12.6, leadSec: 0.05, xfadeSec: 0.05, sampleRate: sr }), null, 'too late in this pass');
  assert.equal(atFrame(1.5, sr), 1.5);
  assert.ok(Math.abs(atFrame(1 + 0.4 / sr, sr) - (1 + 1 / sr)) < 1e-12);
});

test('the song second a voice plays: its origin, its offset and the time since it started', () => {
  // The snippet (its 0 is the pickup at 52.3711 s) from 0.2 s into it at context 5: at 6.5 it plays 52.3711 + 1.7.
  assert.ok(Math.abs(songSecAt({ at: 5, offsetSec: 0.2, originSec: 52.3711 }, 6.5) - 54.0711) < 1e-9);
  assert.equal(songSecAt({ at: 5, offsetSec: 30, originSec: 0 }, 5), 30);
});

test("the snippet's exact start: the lag where its samples match the song's", () => {
  const sr = 48000;
  const full = new Float32Array(sr * 4);
  let seed = 7;
  for (let i = 0; i < full.length; i++) {
    seed = (seed * 16807) % 2147483647;
    full[i] = seed / 2147483647 - 0.5;
  }
  const trueStart = 48003; // the index says 1.0000 s: 3 frames off
  const snippet = full.slice(trueStart, trueStart + sr);
  assert.equal(snippetStartSec(snippet, arrayFrames([full]), sr, 1.0), trueStart / sr);
  assert.equal(snippetStartSec(snippet, arrayFrames([full]), sr, trueStart / sr), trueStart / sr);
});

test('the equal-power curves keep the power constant through the crossfade', () => {
  const { out, in: inc } = equalPowerCurves(0.5, 64);
  assert.equal(out[0], 0.5);
  assert.ok(Math.abs(inc[63] - 0.5) < 1e-6 && Math.abs(out[63]) < 1e-6 && inc[0] === 0);
  for (let i = 0; i < 64; i++) assert.ok(Math.abs(out[i] ** 2 + inc[i] ** 2 - 0.25) < 1e-6);
});

test('the Check tunables: the handover and the loop crossfades fit inside a snippet', () => {
  const c = FLOW.check;
  assert.ok(c.handoverSec < c.pickupXfadeSec && c.pickupXfadeSec < c.endFadeSec);
  assert.ok(c.cutFadeSec < c.endFadeSec);
  assert.ok(3 - c.snippetTailSec - c.pickupXfadeSec > c.handoverLeadSec + c.handoverSec + 1, 'a second of the first pass for the song to arrive in');
  assert.ok(c.loopAheadSec > 0.1 && c.loopAheadSec < 3 - c.snippetTailSec - c.pickupXfadeSec);
});

test('Pausa saves the pass playing and where: the one before a pass scheduled ahead, as far in as time has gone', () => {
  const prev = { at: 10, offsetSec: 68, originSec: 0, name: 'prev' };
  const next = { at: 25.7, offsetSec: 67.995, originSec: 0, name: 'next' };
  assert.deepEqual(passAt(next, prev, 25), { pass: prev, offsetSec: 83 });
  assert.deepEqual(passAt(next, prev, 26.7), { pass: next, offsetSec: 68.995 });
  assert.deepEqual(passAt(next, null, 20), { pass: next, offsetSec: 67.995 }, 'not started yet: at its offset');
});

test('a resumed pass comes back where it was, its fade-in shortened to end before the jump', () => {
  const loop = { startSec: 19.5, fromSec: 68, outSec: 84, xfadeSec: 0.005 };
  assert.deepEqual(resumePass(loop, 30.25, 1.5), { offsetSec: 30.25, fadeSec: 1.5 });
  const near = resumePass(loop, 83, 1.5);
  assert.equal(near.offsetSec, 83);
  assert.ok(Math.abs(near.fadeSec - 0.945) < 1e-9, 'the fade ends 50 ms before the jump\'s crossfade');
  assert.deepEqual(resumePass(loop, 83.9, 1.5), { offsetSec: 68, fadeSec: 1.5 }, 'no room at all: from where the loop repeats');
  // The snippet, saved 1.42 s in: 1.23 s of fade before its 0.15 s crossfade at 2.8 s.
  const snippet = resumePass({ startSec: 0, fromSec: 0, outSec: 2.8, xfadeSec: 0.15 }, 1.42, 1.5);
  assert.equal(snippet.offsetSec, 1.42);
  assert.ok(Math.abs(snippet.fadeSec - 1.18) < 1e-9);
});

test("a ✗'s broken tape: its onset at the break, or broken from the start when that time has passed (a resumed ✗)", () => {
  assert.deepEqual(breakOnset(12, 10, 0.6), { on: false, from: 12, to: 12.6 });
  assert.deepEqual(breakOnset(10, 10, 0.6), { on: true });
  assert.deepEqual(breakOnset(-Infinity, 10, 0.6), { on: true });
});

test("the tape's groan and wow: speed-neutral pitch from a moving delay, sad not seasick", () => {
  const t = FLOW.check.brokenTape;
  const groan = groanDelaySec(2, 0.6);
  // A delay growing by `groan` over 0.6 s plays at 1 − groan/0.6: two semitones down.
  assert.ok(Math.abs(1 - groan / 0.6 - 2 ** (-2 / 12)) < 1e-12);
  assert.equal(groanDelaySec(0, 0.6), 0);
  const wow = wowCents(t.wowDepthSec, t.wowHz);
  assert.ok(wow > 8 && wow < 20, `the wow swings ±${wow.toFixed(1)} cents`);
  assert.ok(wowCents(t.flutterDepthSec, t.flutterHz) < 5, 'the flutter only a little');
  assert.ok(t.baseDelaySec > t.wowDepthSec + t.flutterDepthSec, 'the delay never goes below zero');
  assert.ok(t.baseDelaySec + groanDelaySec(t.groanSemitones, t.onsetSec) + t.wowDepthSec < 1, 'within the delay line');
});
