// The master limiter in Node (plan §3): node-web-audio-api's DynamicsCompressor looks ahead 8 ms (Chrome's 6) and limits
// less (the one-day check's Blend scene peaked at −0.32 dBFS and its Spin scene at 0.00, Chrome at −1.75 and −1.65), so a
// ceiling follows it (graph.ts ceilingCurve): the night's Blend and Spin scenes, rendered as the engine plays them, peak
// at −1 dBFS or under. B11's landing click at T + 8 ms is landing.test.ts's.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { ceilingCurve } from '../../engine/src/audio/graph.ts';
import { WasmBlendRenderer } from '../../engine/src/audio/stretch/wasm-renderer.ts';
import { MIX } from '../../engine/src/config.ts';
import { nodeStretchPool } from '../../night/stretch-pool.ts';
import { SKIP_WITHOUT_NIGHT, peakOf, useNightMedia } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { BLEND_SCENE, SPIN_SCENE, transitionScene } from '../support/scenes.ts';

test('the ceiling is transparent up to its knee, then bends smoothly to −1 dBFS and never past it', () => {
  const curve = ceilingCurve();
  const n = curve.length;
  // The curve maps the shaper's input (the signal at half scale) over ±1: the signal over ±2.
  const signalAt = (i: number) => ((i / (n - 1)) * 2 - 1) * 2;
  const knee = 10 ** (MIX.ceilingKneeDb / 20);
  const ceiling = 10 ** (MIX.ceilingDb / 20);
  for (let i = 0; i < n; i++) {
    const x = signalAt(i);
    if (Math.abs(x) <= knee) assert.ok(Math.abs(curve[i] - x) < 1e-6, `identity at ${x}`);
    assert.ok(Math.abs(curve[i]) <= ceiling + 1e-6, `under the ceiling at ${x}`);
    if (i > 0) assert.ok(curve[i] >= curve[i - 1], 'monotonic');
  }
  assert.ok(Math.abs(curve[n - 1]) > ceiling - 0.01, 'an over of +6 dBFS sits at the ceiling');
});

const pool = SKIP_WITHOUT_NIGHT ? null : await nodeStretchPool();
after(() => pool?.close());

for (const [name, scene] of [['the Blend scene (12 → 11, D10, mid)', BLEND_SCENE], ['the Spin scene (26 → 50, early, 24 cards)', SPIN_SCENE]] as const) {
  test(`${name} peaks at −1 dBFS or under in Node`, { skip: SKIP_WITHOUT_NIGHT, timeout: 180_000 }, async () => {
    useNightMedia();
    const { result, races } = await renderWithSuspends(async () => {
      const ctx = new OfflineAudioContext(2, 48000, 48000);
      return transitionScene({ ...scene, renderer: new WasmBlendRenderer(ctx, pool!) });
    });
    const { peakDb, over } = peakOf(result.channels, -1);
    console.log(`${name}: ${result.plan.recipe} landing ${result.plan.landing}${result.plan.blendBars ? `, Blend ${result.plan.blendBars} bars` : ''}, D ${result.plan.D.toFixed(2)} s; peak ${peakDb.toFixed(2)} dBFS, ${over} samples over −1 dBFS; ${result.ticks.length} ticks; suspend races ${races}`);
    if (scene.blend) assert.ok(result.plan.blendBars, 'the Blend played');
    if (scene.drum) assert.ok(result.ticks.length > 20, 'the Spin ticked');
    assert.ok(peakDb <= -1 + 1e-3, `peak ${peakDb.toFixed(2)} dBFS`);
  });
}
