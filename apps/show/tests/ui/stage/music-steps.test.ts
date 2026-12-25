// The steps the projector dances on (apps/stage/model/music-steps.ts): the phrase's own, still on the beat through a
// drift, faded out and in through a change of music, never a jump.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BeatInfo } from '@quina/protocol';
import { STEP_FADE_MS, StepClock, msToBar } from '../../../../stage/model/music-steps.ts';

const T = 1_800_000_000_000;
const beat = (over: Partial<BeatInfo> = {}): BeatInfo => ({ bpm: 120, beatsPerBar: 4, downbeatAtMs: T, phraseBar: 0, ...over });
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const heard = (b: BeatInfo | null, at = T - 5000) => {
  const c = new StepClock();
  c.hear(b, at);
  return c;
};

test('the steps count from the phrase, whichever of its bars the beat names', () => {
  const c = heard(beat({ phraseBar: 2 }));
  const s = c.at(T + 750)!;
  assert.ok(near(s.at, 9.5) && s.perBar === 4 && s.stepMs === 500 && s.phrased && s.gain === 1);
  assert.ok(near(c.at(T + 4000)!.at, 0), 'the next phrase');
  assert.ok(near(c.at(T - 500)!.at, 7), 'before the anchor too');
  assert.equal(heard(beat({ phraseBar: undefined })).at(T)!.phrased, false);
  assert.equal(heard(null).at(T), null);
});

test('a very fast song steps every two beats, 3/4 in threes', () => {
  const fast = heard(beat({ bpm: 194 })).at(T)!;
  assert.equal(fast.perBar, 2);
  assert.ok(near(fast.stepMs, 120_000 / 194));
  assert.equal(heard(beat({ beatsPerBar: 3 })).at(T)!.perBar, 3);
});

test("a drift glides: no jump, and on the new grid's beat after it", () => {
  const c = heard(beat());
  const before = c.at(T + 16_000)!;
  c.hear(beat({ downbeatAtMs: T + 14_040, phraseBar: 3 }), T + 16_000);
  const after = c.at(T + 16_000)!;
  assert.ok(near(before.at, after.at), `${before.at} → ${after.at}`);
  assert.equal(after.gain, 1);
  assert.equal(after.grid, before.grid);
  for (let t = 0, last = after.at; t < 3000; t += 16) {
    const { at } = c.at(T + 16_000 + t)!;
    assert.ok(at >= last && at - last < 0.05, `${t} ms`);
    last = at;
  }
  assert.ok(near(c.at(T + 18_040)!.at, 4));
});

test('other bars, another song or silence: out on the old ones, then in on the new', () => {
  for (const next of [beat({ downbeatAtMs: T + 9000 }), beat({ bpm: 90, downbeatAtMs: T + 9000 }), null]) {
    const c = heard(beat());
    const at = T + 10_000;
    const was = c.at(at)!;
    c.hear(next, at);
    const now = c.at(at)!;
    assert.ok(near(now.at, was.at) && near(now.gain, 1), 'nothing jumps');
    assert.ok(c.at(at + STEP_FADE_MS - 1)!.gain < 0.01);
    const later = c.at(at + 2 * STEP_FADE_MS);
    if (!next) {
      assert.equal(later, null);
      continue;
    }
    assert.ok(c.at(at + STEP_FADE_MS)!.gain < 0.01 && later!.gain === 1);
    assert.notEqual(later!.grid, was.grid);
    assert.ok(near(later!.at, heard(next).at(at + 2 * STEP_FADE_MS)!.at));
  }
});

test('the next bar, at least so far ahead', () => {
  const c = heard(beat());
  assert.ok(near(msToBar(c.at(T + 300)!), 1700));
  assert.ok(near(msToBar(c.at(T + 300)!, 1800), 3700));
  assert.ok(near(msToBar(c.at(T)!), 0));
});

test('a fade out that ended with nobody looking (a Check) never lets the next music in at full', () => {
  const c = new StepClock();
  c.hear({ bpm: 120, beatsPerBar: 4, downbeatAtMs: 0, phraseBar: 0 }, 0);
  c.at(2000);
  c.hear(null, 3000);
  c.hear({ bpm: 100, beatsPerBar: 4, downbeatAtMs: 60_000, phraseBar: 0 }, 60_000);
  assert.equal(c.at(60_000)?.gain, 0);
  assert.equal(c.at(60_000 + STEP_FADE_MS)?.gain, 1);
});
