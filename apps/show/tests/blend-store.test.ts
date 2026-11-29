// BlendStore with a BlendRenderer (engine/src/audio/blend.ts): what it asks the renderer for, the planner's
// summary it builds from the render, and the renders it refuses. And the show process's renderer
// (stretch/wasm-renderer.ts) end to end on the synthetic song, through fake routes and a fake decoder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BlendStore, type BlendRendered, type BlendRenderer, type BlendRenderRequest } from '../engine/src/audio/blend.ts';
import { LAYERING } from '../engine/src/config.ts';
import { blendPlan, requestBlock } from '../engine/src/audio/stretch/blend-plan.ts';
import { WasmBlendRenderer } from '../engine/src/audio/stretch/wasm-renderer.ts';
import { nodeStretchPool } from '../night/stretch-pool.ts';
import { SYNTH_REQUESTS, SYNTH_SONG, synthSong } from './support/blend-synth.ts';
import { FakeAudioBuffer, fakeDecodingContext, pcmBody } from './support/fake-audio.ts';

const buffer = () => new FakeAudioBuffer(2, 48000, 48000);

function fakeRenderer(rendered: Partial<BlendRendered>): BlendRenderer & { requests: BlendRenderRequest[] } {
  const requests: BlendRenderRequest[] = [];
  return {
    requests,
    render: async (request) => {
      requests.push(request);
      return {
        buffers: { drums: buffer(), bass: buffer(), vocals: buffer() }, scale: 2, effectiveBpm: 122.17, mode: 'direct',
        targetBeatSec: 60 / 122.17, beatsPerBar: 4, firstDownbeatSec: 0.12278, hookSec: 14.856348, timeMap: [[0, 19.8], [16.9, 36]],
        ...rendered,
      };
    },
  };
}

const request = { aSongId: 12, aBpm: 122.17, aHookId: '12-best-0', bSongId: 11, hookId: '11-best-0', beatsPerBar: 4, tight: false };

function store(renderer: BlendRenderer): BlendStore {
  const blends = new BlendStore(fakeDecodingContext as unknown as BaseAudioContext, renderer);
  blends.keys = new Map(); // no data/keys: no bass or voice over A
  return blends;
}

test('BlendStore asks its renderer for B at A\'s tempo and gives the planner the render\'s places', async () => {
  const renderer = fakeRenderer({});
  const blends = store(renderer);
  await blends.prepare(request);
  assert.deepEqual(renderer.requests, [{ songId: 11, hookId: '11-best-0', toBpm: 122.17, bars: LAYERING.renderBars, afterBars: LAYERING.renderAfterBars }]);
  assert.deepEqual(blends.summary(12, '11-best-0'), {
    aSongId: 12, hookId: '11-best-0', toBpm: 122.17, hookSec: 14.856348, firstDownbeatSec: 0.12278, barSec: (60 / 122.17) * 4, bass: false, vocals: false,
  });
  assert.equal(blends.forPair(12, '11-best-0')?.scale, 2);
  await blends.prepare(request);
  assert.equal(renderer.requests.length, 1, 'one render per outgoing song and hook');
});

test('BlendStore refuses half or double time and a render without drums', async () => {
  const half = store(fakeRenderer({ mode: 'half' }));
  await half.prepare(request);
  assert.equal(half.summary(12, '11-best-0'), null);
  const noDrums = store(fakeRenderer({ buffers: { bass: buffer() } }));
  await noDrums.prepare(request);
  assert.equal(noDrums.summary(12, '11-best-0'), null);
  assert.match(noDrums.renders.get('12:11-best-0')?.error ?? '', /no drums/);
});

test('WasmBlendRenderer renders the synthetic song from the relay\'s routes, as the plan places it', async (t) => {
  const song = synthSong();
  const window = song.stemsMeta.windows[0].startSample;
  const routes = new Map<string, () => Response>([
    [`/analysis/${SYNTH_SONG}.json`, () => Response.json(song.analysis)],
    [`/data/stems/${SYNTH_SONG}.json`, () => Response.json(song.stemsMeta)],
    [`/audio/${SYNTH_SONG}.flac`, () => new Response(pcmBody(song.mix))],
    ...(['drums', 'bass', 'vocals'] as const).map((s): [string, () => Response] => [`/stems/${SYNTH_SONG}/${s}.${window}.flac`, () => new Response(pcmBody(song.stems[s]))]),
  ]);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request) => routes.get(String(input))?.() ?? new Response(null, { status: 404 });
  const pool = await nodeStretchPool(4);
  t.after(() => {
    globalThis.fetch = realFetch;
    pool.close();
  });
  const renderer = new WasmBlendRenderer(fakeDecodingContext, pool);
  const { hookId, toBpm, bars, afterBars } = SYNTH_REQUESTS[1];
  const r = await renderer.render({ songId: SYNTH_SONG, hookId, toBpm, bars, afterBars });
  const plan = blendPlan(song.analysis, hookId, toBpm, bars, afterBars);
  const block = requestBlock(plan, toBpm);
  assert.deepEqual(Object.keys(r.buffers).sort(), ['bass', 'drums', 'vocals']);
  assert.equal(r.buffers.drums?.length, Math.round(plan.outEnd * 48000));
  assert.equal(r.scale, 1);
  assert.deepEqual({ mode: r.mode, hookSec: r.hookSec, firstDownbeatSec: r.firstDownbeatSec, targetBeatSec: r.targetBeatSec },
    { mode: block.mode, hookSec: block.hookSec, firstDownbeatSec: block.firstDownbeatSec, targetBeatSec: block.targetBeatSec });
  assert.deepEqual(r.timeMap, plan.timeMap);
  const drums = r.buffers.drums?.getChannelData(0) ?? new Float32Array();
  assert.ok(drums.some((v) => Math.abs(v) > 0.1), 'the drums sound');
  await assert.rejects(renderer.render({ songId: SYNTH_SONG, hookId: `${SYNTH_SONG}-best-9`, toBpm, bars, afterBars }), /no hook/);
  routes.delete(`/data/stems/${SYNTH_SONG}.json`);
  await assert.rejects(renderer.render({ songId: SYNTH_SONG, hookId, toBpm, bars, afterBars }), /404/);
});
