import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Beats } from '../tools/tease-party/song.ts';
import { planTease } from '../tools/tease-party/tease.ts';
import type { Song } from '../tools/render-transitions.ts';

const song = (id: number, bpm: number) => {
  const beats = Array.from({ length: 400 }, (_, k) => (k * 60) / bpm);
  return new Beats({ id, title: '', artist: '', hook: { downbeatSec: beats[64] }, analysis: { beats, tempo: { bpm, beatsPerBar: 4 } } } as unknown as Song);
};
const three = [song(1, 130), song(2, 127), song(3, 88)];
const tease = (hold: number, lands = 1) => planTease({ three, lands, start: 1, release: 1 + hold });

test('the tease races, holds its breath and lands, however long it was held', () => {
  for (const hold of [0.5, 5, 8, 14, 20, 30]) for (const lands of [0, 1, 2]) {
    const plan = tease(hold, lands);
    const run = plan.cuts.filter((c) => c.lap === 'run');
    const say = `held ${hold} s, landing ${lands}`;
    assert.equal(new Set(run.map((c) => c.who)).size, 3, say);
    assert.notEqual(run.at(-1)!.who, lands, say);
    assert.ok(plan.cuts.every((c, i) => i === 0 || c.who !== plan.cuts[i - 1].who), `${say}: the window jumps every time`);
    assert.ok(plan.lands - plan.gap > 1 && plan.lands - plan.gap < 1.6, say);
    assert.ok(plan.lands - (1 + hold) < 10, `${say}: lands ${plan.lands - 1 - hold} s after`);
  }
});

test('the tease pretends to land once, on a long hold, and never on the song that lands', () => {
  const fake = tease(30).cuts.filter((c) => c.lap === 'fake');
  assert.equal(fake.length, 1);
  assert.notEqual(fake[0].who, 1);
  assert.ok(!tease(8).cuts.some((c) => c.lap === 'fake'));
});
