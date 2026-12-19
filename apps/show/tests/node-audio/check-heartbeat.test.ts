import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_HEARTBEAT, CHECK_SUSPENSE_MS } from '@quina/protocol';
import { CheckPlayer, SnippetStore } from '../../engine/src/audio/check.ts';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { FLOW } from '../../engine/src/config.ts';
import { renderSuspended } from '../../engine/src/offline-render.ts';
import { NODE_GRAPH, SR, channelsOf, peakOf, rmsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';

const start = 0.1;
const span = CHECK_SUSPENSE_MS / 1000;
const end = start + span;
const miss = { songId: 26, landed: false, sound: 'miss', at: end, durationSec: 2.5 } as const;

async function render(stop?: 'pause' | 'cancel' | 'resolve' | 'resume', success = false) {
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, 3 * SR, SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    const snippets = new SnippetStore(ctx);
    // Isolate the heartbeat bus with silent material. The scene tests exercise real music and its filter.
    snippets.loadIndex = async () => {};
    snippets.buffers.set(miss.songId, Promise.resolve(ctx.createBuffer(1, 3 * SR, SR)));
    const step = success ? { ...miss, sound: 'snippet' as const, landed: true } : miss;
    const player = new CheckPlayer(graph, snippets, {
      get: () => null,
      ensure: () => new Promise<never>(() => {}),
      retain: () => {},
    }, FLOW.check);
    player.reveal('claim', { ...step, transitionAt: start, suspense: true });
    const cut = stop === 'resume' ? start + 0.3 : stop ? start + 0.12 : end;
    const rendered = await renderSuspended(ctx, [{
      at: cut,
      run: async () => {
        assert.equal(player.playing(), null, 'neither hook plays before the verdict');
        if (stop === 'pause' || stop === 'resume') player.suspend({ fadeSec: 0.5 });
        else if (stop === 'cancel') player.cancel();
        else {
          player.reveal('claim', { ...step, at: cut });
          await new Promise<void>((done) => setImmediate(done));
        }
      },
    }, {
      at: cut + 0.6,
      run: () => {
        if (stop !== 'resume') return;
        player.resume({ at: cut + 0.6, fadeSec: 0.5 });
        player.reveal('claim', { ...step, transitionAt: start + 0.6, at: end + 0.6, suspense: true });
      },
    }]);
    assert.equal(player.playing()?.songId ?? null, !stop || stop === 'resolve' ? step.songId : null);
    return channelsOf(rendered);
  });
  const rms = (from: number, until: number) => rmsOf(result, Math.round((from + NODE_GRAPH.processingLatencySec) * SR), Math.round((until + NODE_GRAPH.processingLatencySec) * SR));
  return { channels: result, rms, peak: peakOf(result).peakDb };
}

test('the heartbeat builds in three pairs on projector time and leaves silence for the buzzer', async () => {
  const { channels, rms, peak } = await render();
  const correct = await render(undefined, true);
  const frames = Math.floor((end + NODE_GRAPH.processingLatencySec) * SR);
  for (const [i, channel] of channels.entries()) {
    assert.ok(channel.subarray(0, frames).every((v, t) => v === correct.channels[i][t]), 'identical buildup for both verdicts');
  }
  assert.ok(peak < -6 && peak > -25, `heartbeat peak ${peak} dBFS`);
  assert.ok(rms(0, start - 0.001) < 1e-5);
  let previous = 0;
  for (const fraction of CHECK_HEARTBEAT.first) {
    const at = start + fraction * span;
    const first = rms(at, at + 0.045);
    const second = rms(at + CHECK_HEARTBEAT.secondSec, at + CHECK_HEARTBEAT.secondSec + 0.045);
    assert.ok(first > previous && second > 0.01 && second < first, `pair at ${at}: ${first}, ${second}`);
    previous = first;
  }
  assert.ok(rms(end, 2.9) < 1e-5);
});

for (const action of ['pause', 'cancel', 'resolve'] as const) {
  test(`${action} during suspense cuts all later thumps and starts the hook only on resolution`, async () => {
    const { rms } = await render(action);
    assert.ok(rms(start, start + 0.06) > 0.01);
    assert.ok(rms(start + 0.14, 2.9) < 1e-5);
  });
}

test('resuming midway skips the elapsed pair and keeps the remaining pairs on the shifted clock', async () => {
  const { rms } = await render('resume');
  const next = start + 0.6 + CHECK_HEARTBEAT.first[1] * span;
  assert.ok(rms(start + 0.34, next - 0.005) < 1e-5);
  assert.ok(rms(next, next + 0.045) > 0.01);
  assert.ok(rms(end + 0.6, 2.9) < 1e-5);
});
