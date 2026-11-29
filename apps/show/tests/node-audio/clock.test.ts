// The show process's clock (hosts/node/clock.ts) on a fake context: the output's callbacks each render a buffer at once
// (128 frames, or the 1024 of a larger buffer; now and then one late, as under load), so currentTime jumps by the whole
// buffer; the clock takes the lower envelope of wall − currentTime over 2 s plus one step (the callback, when the
// buffer's first frame is handed over), then outputLatency, the device's own latency and the limiter's look-ahead. After
// a device change the window starts over and the drum is announced again once it has a second of samples. And on
// node-web-audio-api itself: sink 'none' keeps the clock running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeClock, type ClockSource } from '../../engine/src/hosts/node/clock.ts';
import { createShowContext } from '../../engine/src/hosts/node/audio.ts';

/**
 * A context whose output calls back every `frames` frames: the callback for the buffer starting at context time t comes
 * at wall t + `offsetSec` and renders the whole buffer at once, so currentTime jumps to its end. Its first frame is
 * heard outputLatency later. Every 50th callback is 40 % of a buffer late (the device still calls on time after it).
 */
function fakeContext(offsetSec: number, frames = 128, renderMs = 0) {
  const buffer = frames / 48000;
  const source = { currentTime: 0, outputLatency: (frames + 144) / 48000, baseLatency: 0, state: 'running' as AudioContextState };
  let offset = offsetSec;
  return {
    source: source as ClockSource,
    setOffset: (s: number) => (offset = s),
    /** Wall ms → the context time the render thread reports then. */
    at(ms: number) {
      const t = ms / 1000 - offset;
      const k = Math.floor(t / buffer); // the latest callback due
      const late = k % 50 === 0 && t - k * buffer < 0.4 * buffer;
      // A slow render (every other callback, `renderMs`): currentTime climbs a quantum at a time over that long.
      const into = (t - k * buffer) * 1000;
      const quanta = frames / 128;
      const partial = renderMs > 0 && k % 2 === 1 && into < renderMs ? Math.floor((into / renderMs) * quanta) : quanta;
      source.currentTime = Math.max(0, late ? k * buffer : k * buffer + (partial / quanta) * buffer);
    },
  };
}

for (const [frames, renderMs] of [[128, 0], [1024, 0], [1024, 5]] as const) {
  test(`the clock maps context time to the sound leaving, from the lower envelope plus a step (${frames}-frame buffers${renderMs ? `, half of them rendered over ${renderMs} ms` : ''})`, () => {
    const fake = fakeContext(0.3, frames, renderMs);
    let now = 10_000;
    const clock = new NodeClock(fake.source, { deviceLatencySec: 0.0144, now: () => now, timeOrigin: 1_700_000_000_000 });
    clock.extraLatencySec = 0.008;
    // Samples about a millisecond apart, never exactly (a timer's).
    for (let i = 0; now < 13_000; i++, now += 1 + ((i * 7) % 5) / 20) {
      fake.at(now);
      clock.sample(now);
    }
    assert.ok(Math.abs(clock.step() - frames / 48000) < 1e-9, `the step is the buffer: ${clock.step()}`);
    const afterRender = fake.source.outputLatency + 0.0144 + 0.008;
    // A context time t is handed over at wall t + 0.3 s and heard afterRender later: within half a millisecond (the
    // samples' spacing), where the median would be half a buffer early (10.7 ms for 1024 frames, 1.3 for 128).
    const t = 12;
    const expected = 1_700_000_000_000 + (t + 0.3 + afterRender) * 1000;
    assert.ok(Math.abs(clock.ctxToEpochMs(t) - expected) < 0.5, `${(clock.ctxToEpochMs(t) - expected).toFixed(2)} ms off`);
    // audible(): the context time heard now.
    assert.ok(Math.abs(clock.audible() - (now / 1000 - 0.3 - afterRender)) < 0.0005);
    assert.deepEqual(clock.latencyMs(), { outputLatencyMs: Math.round((fake.source.outputLatency + 0.0144) * 1000), baseLatencyMs: 0 });
  });
}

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
  assert.ok(Math.abs(clock.ctxToEpochMs(5) - (5 + 0.363 + fake.source.outputLatency) * 1000) < 0.5, 'the new offset only');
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
