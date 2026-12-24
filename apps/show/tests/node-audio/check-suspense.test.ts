// A Check's suspense on the real audio host (audio/check.ts, audio/synth/check-suspense.ts): the same to the sample
// before a ✓ and a ✗, whatever its length; it grows, a loud room hears it, and a press ends it cleanly at any moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CheckPlayer, SnippetStore } from '../../engine/src/audio/check.ts';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { BREATH_SEC } from '../../engine/src/audio/synth/check-suspense.ts';
import { FLOW } from '../../engine/src/config.ts';
import { renderSuspended } from '../../engine/src/offline-render.ts';
import { suspenseTiming } from '../../engine/src/plan/check-suspense.ts';
import { NODE_GRAPH, SR, channelsOf, peakOf, rmsOf, seedMathRandom } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';

const START = 0.6;
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
const timing = (index: number, total: number, bpm = 128) => suspenseTiming({ index, total, kind: total === 4 ? 'line' : 'bingo' }, { bpm, beatsPerBar: 4, downbeatAt: START - 0.1 }, START, FLOW.check.suspense);
const SHORT = timing(0, 4);
const LONG = timing(11, 12);
const miss = { songId: 26, landed: false, sound: 'miss', durationSec: 2.5 } as const;
const hit = { ...miss, landed: true, sound: 'snippet' } as const;

interface Options {
  suspense?: typeof SHORT;
  song?: typeof miss | typeof hit;
  /** What cuts it, this long after its start. */
  cut?: { sec: number; how: 'press' | 'pause' | 'cancel' | 'resume' };
  /** A song playing under Parlem when the suspense is pressed. */
  over?: (t: number) => number;
}

/** The suspense alone (silent songs), as the show asks for it: 80 ms ahead, its answer at its end. */
async function render({ suspense = LONG, song = miss, cut, over }: Options = {}) {
  const end = START + suspense.sec;
  const { result } = await renderWithSuspends(async () => {
    const unseed = seedMathRandom(1); // the wind's noise
    const ctx = new OfflineAudioContext(2, Math.round((end + 1.5) * SR), SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    const snippets = new SnippetStore(ctx);
    snippets.loadIndex = async () => {};
    snippets.buffers.set(song.songId, Promise.resolve(ctx.createBuffer(1, 3 * SR, SR)));
    const before = ctx.createBuffer(1, 6 * SR, SR);
    if (over) before.copyToChannel(Float32Array.from({ length: before.length }, (_, i) => over(i / SR)), 0);
    snippets.buffers.set(1, Promise.resolve(before));
    const player = new CheckPlayer(graph, snippets, { get: () => null, ensure: () => new Promise<never>(() => {}), retain: () => {} }, FLOW.check);
    const turn = () => new Promise<void>((done) => setImmediate(done));
    if (over) {
      player.reveal('claim', { songId: 1, landed: true, sound: 'snippet', durationSec: 2.5, at: 0.02 });
      await turn();
      graph.checkBus.gain.value = 10 ** (-14 / 20);
    }
    const press = {
      at: START - 0.08,
      run: () => {
        player.talk(0, 0.01, START);
        player.reveal('claim', { ...song, transitionAt: START, at: end, suspense: suspense.heartbeats });
      },
    };
    const at = START + (cut?.sec ?? suspense.sec);
    const answer = {
      at,
      run: async () => {
        assert.equal(player.playing(), null, 'no song before the answer');
        if (cut?.how === 'pause' || cut?.how === 'resume') return player.suspend({ fadeSec: 0.5 });
        if (cut?.how === 'cancel') return player.cancel();
        player.reveal('claim', { ...song, at });
        await turn();
      },
    };
    const back = { at: at + 0.4, run: () => {
      if (cut?.how === 'resume') player.reveal('claim', { ...song, transitionAt: START + 0.4, at: end + 0.4, suspense: suspense.heartbeats });
    } };
    const rendered = await renderSuspended(ctx, [press, answer, back]);
    unseed();
    assert.equal(player.playing()?.songId ?? null, !cut || cut.how === 'press' ? song.songId : null);
    return channelsOf(rendered);
  });
  const frame = (t: number) => Math.round((t + NODE_GRAPH.processingLatencySec) * SR);
  return { channels: result, end, frame, level: (from: number, until: number) => db(rmsOf(result, frame(from), frame(until))) };
}

/** `channel` without what a small speaker, or a room full of people talking, hides. */
function above(channel: Float32Array, hz: number): Float32Array {
  const k = Math.exp((-2 * Math.PI * hz) / SR);
  let out = channel;
  for (let pass = 0; pass < 2; pass++) {
    const input = out;
    out = new Float32Array(input.length);
    for (let i = 1; i < input.length; i++) out[i] = k * (out[i - 1] + input[i] - input[i - 1]);
  }
  return out;
}

for (const [name, suspense] of [['shortest', SHORT], ['longest', LONG]] as const) {
  test(`the ${name} suspense is the same before a ✓ and a ✗, grows, and leaves a breath before the answer`, async () => {
    const [wrong, right] = [await render({ suspense, song: miss }), await render({ suspense, song: hit })];
    const { channels, end, frame, level } = wrong;
    for (const [c, channel] of channels.entries()) assert.ok(channel.subarray(0, frame(end)).every((v, i) => v === right.channels[c][i]), 'the same to the sample');
    const { peakDb } = peakOf(channels);
    assert.ok(peakDb < -7 && peakDb > -14, `peak ${peakDb.toFixed(1)} dBFS: heard, and under the limiter`);
    assert.ok(level(0, START - 0.001) < -90);
    const mid = channels.map((c) => above(c, 300));
    const part = (k: number) => db(rmsOf(mid, frame(START + (k * suspense.sec) / 4), frame(START + ((k + 1) * suspense.sec) / 4 - (k === 3 ? BREATH_SEC : 0))));
    const parts = [0, 1, 2, 3].map(part);
    const breath = level(end - 0.03, end - 0.002) - level(end - 0.3, end - 0.1);
    console.log(`${name}: ${suspense.sec} s, peak ${peakDb.toFixed(1)} dBFS, above 300 Hz ${parts.map((x) => x.toFixed(1)).join(', ')} dB a quarter, the breath ${breath.toFixed(0)} dB down`);
    assert.ok(parts[3] > parts[2] + 1.5 && parts[3] > parts[0] + 3, 'it grows');
    assert.ok(parts[3] > -32, 'heard over a room of people talking: the first one was 40 to 60 dB under full scale up here');
    assert.ok(breath < -9, 'a breath');
    assert.ok(level(end + 0.12, end + 1.4) < -90, 'and nothing after it');
  });
}

test('its heartbeats fall where the screens pulse', async () => {
  const { channels, frame } = await render();
  const mid = channels.map((c) => above(c, 300));
  const level = (from: number, until: number) => db(rmsOf(mid, frame(from), frame(until)));
  for (const heartbeat of LONG.heartbeats) {
    const at = START + heartbeat;
    for (const thump of [at, at + 0.15]) assert.ok(level(thump, thump + 0.03) > level(thump - 0.035, thump - 0.005) + 3, `a thump at ${(thump - START).toFixed(2)} s`);
  }
});

for (const how of ['press', 'pause', 'cancel'] as const) {
  test(`a ${how} at any moment ends it within 80 ms, with no click and nothing left to come`, async () => {
    for (const sec of [0.02, 0.4, 1.1, LONG.sec - 0.4, LONG.sec - 0.09]) {
      const { channels, frame, level } = await render({ cut: { sec, how } });
      const at = START + sec;
      assert.ok(level(at + 0.085, START + LONG.sec + 1.4) < -80, `${sec} s: ${level(at + 0.085, START + LONG.sec + 1.4).toFixed(0)} dB left`);
      const steepest = (from: number, until: number) => Math.max(...channels.map((c) => {
        let most = 0;
        for (let i = frame(from) + 1; i < frame(until); i++) most = Math.max(most, Math.abs(c[i] - c[i - 1]));
        return most;
      }));
      assert.ok(steepest(at, at + 0.1) <= Math.max(0.02, 1.2 * steepest(START, at)), `${sec} s: a click`);
    }
  });
}

test('after Pausa it comes in halfway, on the shifted clock', async () => {
  const { level } = await render({ cut: { sec: 1, how: 'resume' } });
  assert.ok(level(START + 1.09, START + 1.39) < -80, 'silent during Pausa');
  assert.ok(level(START + 1.5, START + 0.4 + LONG.sec - BREATH_SEC) > -40);
  assert.ok(level(START + 0.4 + LONG.sec + 0.12, START + LONG.sec + 1.4) < -80);
});

test('the song before it goes under water: no jump as Parlem lets go, its highs gone, its lows still there', async () => {
  const tones = (t: number) => 0.2 * (Math.sin(2 * Math.PI * 150 * t) + Math.sin(2 * Math.PI * 3000 * t));
  const [with_, without] = [await render({ over: tones }), await render()];
  // The song alone: the suspense is the same to the sample without it.
  const song = with_.channels.map((c, k) => c.map((v, i) => v - without.channels[k][i]));
  const highs = song.map((c) => above(c, 1500));
  const of = (channels: Float32Array[], from: number, until: number) => db(rmsOf(channels, with_.frame(from), with_.frame(until)));
  const parlem = of(song, START - 0.15, START - 0.02);
  for (let t = START - 0.05; t < START + 0.7; t += 0.02) {
    const [a, b] = [of(song, t, t + 0.02), of(song, t + 0.02, t + 0.04)];
    assert.ok(b < parlem + 3 && Math.abs(a - b) < 3, `${(t - START).toFixed(2)} s: ${a.toFixed(1)} then ${b.toFixed(1)} dB`);
  }
  const { sinkSec } = FLOW.check.suspense;
  assert.ok(of(highs, START + sinkSec, START + sinkSec + 0.3) < of(highs, START - 0.3, START - 0.02) - 25, 'its highs');
  assert.ok(of(song, START + sinkSec, START + sinkSec + 0.3) > parlem - 8, 'its lows');
});
