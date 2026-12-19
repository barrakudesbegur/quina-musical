import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { FLOW, MIX } from '../../engine/src/config.ts';
import { NODE_GRAPH, SR } from '../support/node-audio.ts';

// Synthetic constant music, silent stinger buffers of known length. Tap the master before the limiter to measure
// the music alone, even on a checkout without the night's media.
for (const kind of ['win', 'fail'] as const) {
  test(`${kind} fanfare lowers the music relative to Parlem and recovers after the sample`, async () => {
    for (const muted of [false, true]) {
      const ctx = new OfflineAudioContext(1, SR * 2, SR);
      const graph = new AudioGraph(ctx, NODE_GRAPH);
      graph.output.disconnect();
      graph.master.connect(ctx.destination);
      graph.setVolumes({ ...VOLUME_DEFAULTS, check: 100, win: 100, fail: 100 }, {
        ...AUTO_SOUNDS_DEFAULT, winFanfare: !muted, failFanfare: !muted,
      }, 0.01);
      const music = ctx.createConstantSource();
      const talk = kind === 'win' ? graph.checkBus : graph.bedDuck;
      talk.gain.value = 0.5;
      talk.gain.setValueAtTime(0.25, 0.4);
      music.connect(kind === 'win' ? graph.checkBus : graph.holdBus);
      music.start();
      const name = kind === 'win' ? FLOW.celebration.fanfare : FLOW.failureFanfare;
      graph.samples.set(name, { buffer: ctx.createBuffer(1, SR, SR), normGain: 1 });
      graph.playSample(name, 0.05, 0, graph.vol[kind === 'win' ? 'winFx' : 'failFx']);
      // A second, shorter cue cannot compound the dip or release the original one early.
      graph.samples.set(name, { buffer: ctx.createBuffer(1, SR / 2, SR), normGain: 1 });
      graph.playSample(name, 0.06, 0, graph.vol[kind === 'win' ? 'winFx' : 'failFx']);
      const output = (await ctx.startRendering()).getChannelData(0);
      const gain = muted ? 1 : 10 ** (MIX.fanfareDuckDb / 20);
      for (const [sec, expected] of [[0.2, 0.5 * gain], [0.8, 0.25 * gain], [1.04, 0.25 * gain], [1.6, 0.25]]) {
        const value = output[Math.round(sec * SR)];
        assert.ok(Math.abs(value - expected) < 0.001, `${sec}s, muted=${muted}: got ${value}, expected ${expected}`);
      }
    }
  });
}
