// «Continua la partida» with a Game in the cloud and nothing the engine can resume (its copy never came, or it ended over
// 12 h ago): the engine doesn't boot, so the spare laptop doesn't start an empty Game, which its link would make the
// cloud's and the phones would follow (17 Dec). Without `continueGame` (a crash's restart, a first night) it starts one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, NothingToContinue } from '../../engine/src/runtime/engine.ts';
import type { EngineHost } from '../../engine/src/runtime/host.ts';
import { NODE_GRAPH, SR } from '../support/node-audio.ts';

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

/** An engine booting on a laptop with no journal of its own and `cloud` as the link left it (no songs, no media). */
function engine(continueGame: boolean, cloud: Record<string, string>) {
  globalThis.fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === '/analysis/index.json') return Response.json({ schemaVersion: 1, songs: [] });
    return url in cloud ? new Response(cloud[url]) : Response.json(null, { status: 404 });
  };
  const ctx = new OfflineAudioContext(1, SR, SR);
  const stored = new Map<string, string>();
  const quiet = () => {};
  const host: EngineHost = {
    ctx: ctx as unknown as AudioContext,
    clock: { audible: () => ctx.currentTime, ctxToEpochMs: (t) => NOW + t * 1000, latencyMs: () => ({ outputLatencyMs: 0, baseLatencyMs: 0 }), extraLatencySec: 0 },
    processingLatencySec: NODE_GRAPH.processingLatencySec,
    storage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => void stored.set(k, v) },
    transport: { connected: false, connect() {}, send: () => false },
    blendRenderer: { render: () => Promise.reject(new Error('no Blend renders here')) },
    log: { info: quiet, warn: quiet, error: quiet },
    nowMs: () => NOW,
  };
  return { stored, engine: createEngine(host, { fresh: false, continueGame, queue: null, journal: true, auto: true, pace: null, phase: null, cards: '', mute: true, reducedMotion: true }) };
}
const doors = (atMs: number) => ({ '/cloud/current': 'g-night', '/cloud/journal/g-night.jsonl': `${JSON.stringify({ gameId: 'g-night', seq: 1, atMs, kind: 'cards.set', ranges: '1-40' })}\n` });

test('nothing to resume: no new Game in its place', async () => {
  for (const cloud of [{}, doors(NOW - 13 * HOUR)]) {
    const { engine: e, stored } = engine(true, cloud);
    await assert.rejects(e.boot(), NothingToContinue);
    assert.deepEqual([...stored.keys()], [], 'nothing stored');
  }
  const { engine: e } = engine(true, doors(NOW - HOUR));
  await e.boot();
  assert.equal(e.core.show?.gameId, 'g-night');
  assert.equal(e.core.show?.cardsInPlayText, '1-40');
});

test('a start that isn\'t «Continua la partida» over a Game in the cloud opens the doors, as before', async () => {
  const { engine: e } = engine(false, {});
  await e.boot();
  assert.equal(e.core.show?.scene, 'before');
});
