// The beat's pulse through a change of song (packages/rules/beat-glide.ts; the user, 4 Dec 2026: "the beat animations
// … suddenly stop when a song is transitioning. please keep them moving and smothly adjust the speed and timing"): the
// glide from one grid to the next is continuous in phase and speed, never goes back, and lands exactly on the new
// grid's cycles at the landing; no beat eases to the idle pulse; the same grid again changes nothing; and the CSS loop it
// gives stands where the phase says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEAT_PULSE, PulseFollower, bulbPulseCss, beatGrid, beatsPerSide, glide, glideAt, gridPhase, pulseCss, sameGrid, type PulseGrid } from '../../../../packages/rules/beat-glide.ts';

const frac = (x: number) => x - Math.floor(x);
/** The distance between two phases on the circle (in cycles). */
const apart = (a: number, b: number) => Math.min(frac(a - b), 1 - frac(a - b));
/** Song A at 120 bpm (a cycle of 2 beats: 1000 ms), B at 96 bpm (1250 ms), B's landing 6.3 s after its grid comes. */
const A: PulseGrid = { periodMs: 1000, anchorMs: 137 };
const B: PulseGrid = { periodMs: 1250, anchorMs: 16_300 };
const NOW = 10_000;

/** Sample a glide every ms over [from, to]: the largest step in phase and in speed between two samples. */
function walk(at: (t: number) => { phase: number; rate: number }, from: number, to: number) {
  let prev = at(from);
  let maxPhaseStep = 0;
  let maxRateStep = 0;
  let minRate = Infinity;
  for (let t = from + 1; t <= to; t++) {
    const s = at(t);
    maxPhaseStep = Math.max(maxPhaseStep, Math.abs(s.phase - prev.phase));
    maxRateStep = Math.max(maxRateStep, Math.abs(s.rate - prev.rate));
    minRate = Math.min(minRate, s.rate);
    assert.ok(s.phase > prev.phase, `the phase never goes back (at ${t})`);
    prev = s;
  }
  return { maxPhaseStep, maxRateStep, minRate };
}

test('a transition: from A where it is to B on the landing, phase-locked, with no jump and no stop', () => {
  const g = glide({ phase: gridPhase(A, NOW), rate: 1 / A.periodMs }, NOW, B, B.anchorMs);
  // At its start the pulse is still A's, in place and speed; at the landing it is on a cycle's start, at B's speed.
  assert.ok(apart(glideAt(g, NOW).phase, gridPhase(A, NOW)) < 1e-9);
  assert.ok(Math.abs(glideAt(g, NOW).rate - 1 / A.periodMs) < 1e-12);
  const landed = glideAt(g, B.anchorMs);
  assert.ok(apart(landed.phase, 0) < 1e-9, `the landing's downbeat starts a cycle: ${landed.phase}`);
  assert.ok(Math.abs(landed.rate - 1 / B.periodMs) < 1e-12);
  // After it, B's own grid, cycle for cycle.
  for (const t of [B.anchorMs + 300, B.anchorMs + 5000]) assert.ok(apart(glideAt(g, t).phase, gridPhase(B, t)) < 1e-9);
  // Continuous: at most one ms of the faster speed a ms, the speed changing by a hair a ms, and never near zero.
  const { maxPhaseStep, maxRateStep, minRate } = walk((t) => glideAt(g, t), NOW - 2000, B.anchorMs + 2000);
  assert.ok(maxPhaseStep < 1.5 / A.periodMs, `phase step ${maxPhaseStep}`);
  assert.ok(maxRateStep < 1e-6, `speed step ${maxRateStep}`);
  assert.ok(minRate > 0.5 / B.periodMs, `slowest ${minRate * 1000} cycles a second`);
});

test('the whole cycles added keep the speed between the two songs, a short or a long change alike', () => {
  for (const [span, a, b] of [[700, 900, 1300], [3000, 600, 1500], [9000, 1500, 600], [450, 1000, 1000]] as const) {
    const target = { periodMs: b, anchorMs: NOW + span + 311 };
    const g = glide({ phase: 0.42, rate: 1 / a }, NOW, target, NOW + span);
    const { minRate } = walk((t) => glideAt(g, t), NOW, NOW + span);
    const mean = (glideAt(g, NOW + span).phase - 0.42) / span;
    assert.ok(minRate >= 0, `${span} ms: never backwards`);
    assert.ok(mean > 0.4 / Math.max(a, b) && mean < 2 / Math.min(a, b), `${span} ms: a mean of ${(mean * 1000).toFixed(2)} cycles a second`);
    assert.ok(apart(glideAt(g, NOW + span).phase, gridPhase(target, NOW + span)) < 1e-9, `${span} ms: on the target's cycles`);
  }
});

test('the follower: the incoming grid ahead is reached on its landing; no beat eases to the idle pulse; the same grid again is nothing', () => {
  const f = new PulseFollower(BEAT_PULSE.idleBeatMs, 0);
  assert.equal(f.hear(null, 500), false, 'the page opens in a Break: the idle pulse, known');
  assert.equal(f.hear(A, 1000), true, 'a song heard: from the idle pulse to it');
  assert.equal(f.settlesAt, 1000 + BEAT_PULSE.idleGlideMs);
  assert.ok(apart(f.at(5000).phase, gridPhase(A, 5000)) < 1e-9, "settled on A's grid");
  // The engine re-sends A a bar later, a millisecond off: nothing changes.
  assert.equal(f.hear({ periodMs: 1000.5, anchorMs: A.anchorMs + 4001 }, 6000), false);
  // The Spin: B's grid, anchored on the landing ahead, comes as A's exit starts.
  assert.equal(f.hear(B, NOW), true);
  assert.equal(f.settlesAt, B.anchorMs, 'the glide ends on the landing');
  const before = f.at(NOW - 1);
  const after = f.at(NOW + 1);
  assert.ok(after.phase > before.phase && after.phase - before.phase < 3 / A.periodMs, 'no jump as it starts');
  assert.ok(apart(f.at(B.anchorMs).phase, 0) < 1e-9);
  // The song is gone (Hold music, a Check): to the idle pulse, slowly, never stopping.
  assert.equal(f.hear(null, 20_000), true);
  assert.equal(f.settlesAt, 20_000 + BEAT_PULSE.idleGlideMs);
  const { minRate } = walk((t) => f.at(t), 20_000, 30_000);
  assert.ok(minRate > 0, 'it keeps moving');
  assert.ok(Math.abs(f.at(29_000).rate - 1 / BEAT_PULSE.idleBeatMs) < 1e-12, 'the idle pulse');
  assert.equal(f.hear(null, 31_000), false, 'still none: nothing changes');
  // A re-anchored grid with no landing ahead (a Repeat's seam) glides over regridMs; a far landing at most maxGlideMs.
  f.hear(B, 40_000);
  f.hear({ periodMs: 1250, anchorMs: 40_000 + 9000 + 625 }, 50_000);
  assert.equal(f.settlesAt, 50_000 + BEAT_PULSE.regridMs);
  f.hear({ periodMs: 800, anchorMs: 200_000 }, 60_000);
  assert.equal(f.settlesAt, 60_000 + BEAT_PULSE.maxGlideMs);
});

test('the CSS loop at a state: period one cycle at its speed, the delay putting the loop at its place', () => {
  for (const [phase, rate, t] of [[3.25, 1 / 800, 12_345], [0, 1 / 1000, 0], [0.25, 127 / 60_000, 6 * 3600_000], [7.999, 1 / 1500, 99_999.5]] as const) {
    const { periodMs, delayMs } = pulseCss({ phase, rate }, t);
    assert.ok(delayMs <= 0 && delayMs > -periodMs, `delay ${delayMs} in (−period, 0]`);
    assert.ok(Math.abs(periodMs - 1 / rate) < 0.06);
    // The CSS loop, started at the timeline's zero with that delay, is at ((t − delay) / period) mod 1.
    assert.ok(apart((t - delayMs) / periodMs, phase) < 1e-3, `at ${phase}`);
  }
  // A loop of two cycles (a bob's two sides): twice the period, at half the phase.
  const two = pulseCss({ phase: 3.5, rate: 1 / 500 }, 10_000, 2);
  assert.equal(two.periodMs, 1000);
  assert.ok(apart((10_000 - two.delayMs) / two.periodMs, 3.5 / 2) < 1e-3);
});

test('a song as a pulse: its cycle in beats, one side per beat up to a fast pulse; grids alike within the tolerance', () => {
  assert.equal(beatsPerSide(120, 4, 140), 1);
  assert.equal(beatsPerSide(171, 4, 140), 2);
  assert.equal(beatsPerSide(171, 3, 140), 3);
  const bob = beatGrid({ bpm: 120, beatsPerBar: 4, downbeatMs: 500 }, (bpm, bar) => 2 * beatsPerSide(bpm, bar, 140));
  assert.deepEqual(bob, { periodMs: 1000, anchorMs: 500 });
  assert.ok(sameGrid(bob, { periodMs: 1001, anchorMs: 500 + 3000 + 3 }));
  assert.ok(!sameGrid(bob, { periodMs: 1000, anchorMs: 520 }));
  assert.ok(!sameGrid(bob, { periodMs: 1010, anchorMs: 500 }));
});

test("the first grid: a page opened mid-song, or a link back, is on the song's grid at once, phase-locked; the next change glides", () => {
  const f = new PulseFollower(BEAT_PULSE.idleBeatMs, 0);
  assert.ok(Math.abs(f.at(300).rate - 1 / BEAT_PULSE.idleBeatMs) < 1e-12, 'before anything is heard: the idle pulse');
  assert.equal(f.hear(A, 1000), true);
  assert.equal(f.settlesAt, 1000, 'no glide');
  for (const t of [1000, 1001, 1500, 7777]) {
    assert.ok(apart(f.at(t).phase, gridPhase(A, t)) < 1e-9, `on A's grid at ${t}`);
    assert.ok(Math.abs(f.at(t).rate - 1 / A.periodMs) < 1e-12, `at A's speed at ${t}`);
  }
  // A Spin's landing ahead on a fresh page: on B's grid at once too (it runs both ways from its anchor).
  const g = new PulseFollower(BEAT_PULSE.idleBeatMs, 0);
  g.hear(B, NOW);
  assert.equal(g.settlesAt, NOW);
  assert.ok(apart(g.at(B.anchorMs).phase, 0) < 1e-9, 'a cycle starts on the landing');
  // Once known, a change glides as before.
  assert.equal(f.hear(B, NOW), true);
  assert.equal(f.settlesAt, B.anchorMs);
  // A link lost: the pulse keeps its course; back on the same grid, nothing changes; on another, it is taken at once.
  f.forget();
  assert.equal(f.hear({ ...B }, 17_000), false, 'the same song: no change');
  f.forget();
  const C: PulseGrid = { periodMs: 700, anchorMs: 30_050 };
  assert.equal(f.hear(C, 30_000), true);
  assert.equal(f.settlesAt, 30_000, 'taken at once, not glided to');
  assert.ok(apart(f.at(30_000).phase, gridPhase(C, 30_000)) < 1e-9);
  // Back with no beat (the idle pulse heard): from the course it had, the usual glide.
  f.forget();
  assert.equal(f.hear(null, 40_000), true);
  assert.equal(f.settlesAt, 40_000 + BEAT_PULSE.idleGlideMs);
});

test('the halo peaks on the beat, and idle halos settle to the same phase on different screens', () => {
  const phaseAt = (t: number) => {
    const { delayMs, periodMs } = bulbPulseCss({ phase: 8, rate: 127 / 60_000 }, t);
    assert.ok(apart((t - delayMs) / periodMs, 0.1) < 0.00001);
    const f = new PulseFollower(1200, t);
    f.hear(null, t, t - 1_798_765_432_100);
    return f.at(t + 3000).phase;
  };
  assert.ok(apart(phaseAt(98), phaseAt(6 * 3600_000)) < 0.00001);
});
