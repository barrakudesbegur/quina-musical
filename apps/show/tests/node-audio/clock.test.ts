// The show process's clock (hosts/node/clock.ts) on a fake context: currentTime moving in 128-frame render quanta
// (now and then a burst of several, as under load), the median offset over 2 s, then outputLatency, the device's own
// latency and the limiter's look-ahead; after a device change the window starts over and the drum is announced again
// once it has a second of samples. And on node-web-audio-api itself: sink 'none' keeps the clock running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeClock, type ClockSource } from '../../engine/src/hosts/node/clock.ts';
import { createShowContext } from '../../engine/src/hosts/node/audio.ts';

/** A context whose render thread runs `offsetSec` behind the wall clock, in 128-frame steps. */
function fakeContext(offsetSec: number) {
  const quantum = 128 / 48000;
  const source = { currentTime: 0, outputLatency: 0.005667, baseLatency: 0, state: 'running' as AudioContextState };
  let offset = offsetSec;
  return {
    source: source as ClockSource,
    setOffset: (s: number) => (offset = s),
    /** Wall ms → the context time a render thread would report then (a burst every 50th quantum). */
    at(ms: number) {
      const t = ms / 1000 - offset;
      let q = Math.floor(t / quantum);
      if (q % 50 < 3) q -= q % 50; // a late burst: three quanta rendered at once
      source.currentTime = Math.max(0, q * quantum);
    },
  };
}

test('the clock maps context time to the sound leaving, from the median offset over 2 s', () => {
  const fake = fakeContext(0.3);
  let now = 10_000;
  const clock = new NodeClock(fake.source, { deviceLatencySec: 0.0144, now: () => now, timeOrigin: 1_700_000_000_000 });
  clock.extraLatencySec = 0.008;
  for (; now < 13_000; now += 1) {
    fake.at(now);
    clock.sample(now);
  }
  const afterRender = 0.005667 + 0.0144 + 0.008;
  // A context time t is rendered at wall t + 0.3 s (the median sits within a quantum of it), heard afterRender later.
  const t = 12;
  const expected = 1_700_000_000_000 + (t + 0.3 + afterRender) * 1000;
  assert.ok(Math.abs(clock.ctxToEpochMs(t) - expected) < 128 / 48, `${clock.ctxToEpochMs(t) - expected} ms off`);
  // audible(): the context time heard now.
  assert.ok(Math.abs(clock.audible() - (now / 1000 - 0.3 - afterRender)) < 128 / 48000);
  assert.deepEqual(clock.latencyMs(), { outputLatencyMs: 20, baseLatencyMs: 0 });
});

test('a device change starts the window over and announces the new mapping once it has settled', () => {
  const fake = fakeContext(0.3);
  let now = 0;
  const clock = new NodeClock(fake.source, { now: () => now, timeOrigin: 0 });
  let remapped = 0;
  clock.onRemapped = () => remapped++;
  for (; now < 3000; now++) {
    fake.at(now);
    clock.sample(now);
  }
  // The device changed: its clock paused ~63 ms (the one-day check), so the context now runs 63 ms further behind.
  fake.setOffset(0.363);
  clock.restart(now);
  for (const end = now + 999; now < end; now++) {
    fake.at(now);
    clock.sample(now);
  }
  assert.equal(remapped, 0, 'not before a second of samples');
  for (const end = now + 10; now < end; now++) {
    fake.at(now);
    clock.sample(now);
  }
  assert.equal(remapped, 1);
  assert.ok(Math.abs(clock.ctxToEpochMs(5) - (5 + 0.363 + 0.005667) * 1000) < 128 / 48, 'the new offset only');
});

test("node-web-audio-api: sink 'none' keeps the clock running", async () => {
  const ctx = createShowContext({ kind: 'none' });
  try {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const c0 = ctx.currentTime;
    const t0 = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const ratio = (ctx.currentTime - c0) / ((performance.now() - t0) / 1000);
    assert.equal(ctx.state, 'running');
    assert.ok(ratio > 0.95 && ratio < 1.05, `the clock ran at ${ratio.toFixed(3)} of wall time`);
  } finally {
    await ctx.close();
  }
});
