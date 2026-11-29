// The Blend rendered by the TypeScript port with Rubber Band in WebAssembly on Node worker threads
// (night/stretch-pool.ts), against tools/prep/stretch.py with native Rubber Band on the synthetic song
// (tests/support/blend-synth.ts), stored as stretch.py stores its parts (half scale, 16-bit), checked per 0.1 s.
// The drums (the sliced bars, their splices and gains: the port's own maths) and the vocals match sample for
// sample. The plucked bass may differ by 1 LSB in a few samples: the native and WebAssembly builds of Rubber Band
// use different FFTs (Accelerate, built-in), and R3 on a near-steady tone carries their last-bit difference into
// the output (tools/blend-compare.ts: no sample differs on real songs). And the drums' downbeats land within 3 ms
// of A's grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blendAnchors, blendPlan, SAMPLE_RATE, stemsWindowFor } from '../engine/src/audio/stretch/blend-plan.ts';
import { readRegion, renderBlendParts, undoGain, BLEND_PARTS, type BlendInputs } from '../engine/src/audio/stretch/blend-render.ts';
import { roundHalfEven } from '../engine/src/audio/stretch/numeric.ts';
import type { Samples } from '../engine/src/audio/stretch/rbcore.ts';
import { nodeStretchPool } from '../night/stretch-pool.ts';
import { SYNTH_REQUESTS, synthSong, toFloat } from './support/blend-synth.ts';

/** Per 0.1 s of one channel: a hash prefix of its 16-bit samples, their sum and the sum of their sizes. */
type Block = [hash: string, sum: number, size: number];
const BLOCK = 4800;
const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'support', 'blend-golden.json'), 'utf8')) as {
  synthetic: { hook: string; native: Record<string, { length: number; blocks: Block[][] }> }[];
};

/** A part as stretch.py writes it: half scale, clipped, 16-bit as libsndfile rounds (×32768, to even). */
export function stored16(channels: readonly Samples[]): Int16Array[] {
  return channels.map((ch) => Int16Array.from(ch, (v) => roundHalfEven(Math.min(Math.max(Math.fround(v * 0.5), -1), 32767 / 32768) * 32768)));
}

function blocks(channel: Int16Array): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < channel.length; i += BLOCK) {
    const x = channel.subarray(i, i + BLOCK);
    const hash = crypto.createHash('sha256').update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)).digest('hex').slice(0, 12); // little-endian
    out.push([hash, x.reduce((a, v) => a + v, 0), x.reduce((a, v) => a + Math.abs(v), 0)]);
  }
  return out;
}

const song = synthSong();
const mix = toFloat(song.mix);
const stems = { drums: toFloat(song.stems.drums), bass: toFloat(song.stems.bass), vocals: toFloat(song.stems.vocals) };

test('the synthetic Blends render as stretch.py renders them (16-bit, the bass within 1 LSB), downbeats within 3 ms', async (t) => {
  const pool = await nodeStretchPool(4);
  t.after(() => pool.close());
  for (const request of SYNTH_REQUESTS) {
    const plan = blendPlan(song.analysis, request.hookId, request.toBpm, request.bars, request.afterBars);
    const anchors = blendAnchors(plan);
    const window = stemsWindowFor(song.stemsMeta, anchors.startSample, anchors.endSample);
    assert.ok(window);
    const cut = (file: Samples[]) => undoGain(readRegion(file, anchors.a0, anchors.a1, window.startSample), song.stemsMeta.stemGain);
    const inputs: BlendInputs = { mix: readRegion(mix, anchors.a0, anchors.a1), drums: cut(stems.drums), bass: cut(stems.bass), vocals: cut(stems.vocals) };
    const parts = await renderBlendParts(inputs, anchors, (jobs) => pool.run(jobs));
    const native = golden.synthetic.find((c) => c.hook === request.hookId)?.native;
    assert.ok(native);
    for (const part of BLEND_PARTS) {
      assert.equal(parts[part][0].length, native[part].length, `${request.hookId} ${part} length`);
      const ours = stored16(parts[part]).map(blocks);
      let differing = 0;
      ours.forEach((channel, c) => channel.forEach(([hash, sum, size], b) => {
        const [nativeHash, nativeSum, nativeSize] = native[part].blocks[c][b];
        if (hash === nativeHash) return;
        differing++;
        // A few samples 1 LSB off, never more: the sums move by the flips alone.
        assert.ok(Math.abs(sum - nativeSum) <= 32 && Math.abs(size - nativeSize) <= 32, `${request.hookId} ${part} ch${c} at ${b / 10} s: more than a few LSB from stretch.py`);
      }));
      const total = ours.reduce((n, ch) => n + ch.length, 0);
      t.diagnostic(`${request.hookId} ${part}: ${differing} of ${total} blocks of 0.1 s differ from stretch.py's`);
      if (part !== 'bass') assert.equal(differing, 0, `${request.hookId} ${part}: a 16-bit sample differs from stretch.py's`);
      // A slip in the port (a key frame, an offset, a gain) would move every block after it, by far more than a few LSB.
      else assert.ok(differing <= total / 10, `${request.hookId} bass: ${differing} of ${total} blocks differ`);
    }
    // Each click's attack: the first sample over half its peak, near each of the output's downbeats.
    const drums = parts.drums[0];
    const errors: number[] = [];
    for (const at of plan.outDownbeats) {
      const centre = Math.round(at * SAMPLE_RATE);
      const from = Math.max(0, centre - 0.02 * SAMPLE_RATE);
      const to = Math.min(drums.length, centre + 0.02 * SAMPLE_RATE);
      let peak = 0;
      for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(drums[i]));
      if (peak < 0.05) continue; // a downbeat in the zero padding
      let onset = from;
      while (Math.abs(drums[onset]) < peak / 2) onset++;
      const errorMs = ((onset - centre) / SAMPLE_RATE) * 1000;
      assert.ok(Math.abs(errorMs) <= 3, `${request.hookId}: the downbeat at ${at.toFixed(3)} s lands ${errorMs.toFixed(2)} ms off`);
      errors.push(Math.abs(errorMs));
    }
    assert.ok(errors.length >= plan.outDownbeats.length - 1, `${request.hookId}: downbeats checked`);
    t.diagnostic(`${request.hookId}: ${errors.length} downbeats, at most ${Math.max(...errors).toFixed(2)} ms off A's grid`);
  }
});
