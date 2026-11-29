// The echo's feedback loop in Node (plan §3): its repeats come exactly n × delayTime after the sound, on the beat the
// plans set (Chrome adds a 128-frame render quantum per pass round the loop; Node adds none, and the show keeps Node's,
// never tuned by ear, D298).
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { NODE_GRAPH, SR, channelsOf } from '../support/node-audio.ts';

test("the echo's repeats come at n × delayTime", async () => {
  const delayFrames = 12_480; // 260 ms: a beat at 115.4 BPM, as the one-day check measured
  const ctx = new OfflineAudioContext(1, SR * 2, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  graph.echo.delay.delayTime.value = delayFrames / SR;
  graph.echo.feedback.gain.value = 0.5;
  // The echo's return alone, before the master's chain.
  graph.echo.ret.disconnect();
  graph.echo.ret.connect(ctx.destination);
  const impulse = ctx.createBuffer(1, 1024, SR);
  impulse.copyToChannel(Float32Array.of(1), 0);
  const source = ctx.createBufferSource();
  source.buffer = impulse;
  source.connect(graph.echo.input);
  const at = 4800;
  source.start(at / SR);
  const [out] = channelsOf(await ctx.startRendering());
  for (let n = 1; n <= 4; n++) {
    const expected = at + n * delayFrames;
    let peakAt = -1;
    let peak = 0;
    for (let i = expected - 400; i < expected + 400; i++) {
      if (Math.abs(out[i]) > peak) {
        peak = Math.abs(out[i]);
        peakAt = i;
      }
    }
    assert.equal(peakAt, expected, `repeat ${n} at frame ${peakAt}, expected ${expected}`);
  }
});
