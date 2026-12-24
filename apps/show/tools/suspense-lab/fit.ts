// A piece of a song put on the mashup's beats and in its key: Rubber Band, as the show stretches its Blends (audio/stretch),
// with the pitch moved first by reading the piece faster or slower.
import { mappedJobs, piecewiseJobs, type Samples } from '../../engine/src/audio/stretch/rbcore.ts';
import type { StretchPool } from '../../engine/src/audio/stretch/pool.ts';

const SR = 48000;

function reread(x: Samples, rate: number): Samples {
  if (Math.abs(rate - 1) < 1e-6) return x;
  const out = new Float32Array(Math.floor(x.length / rate));
  const at = (i: number) => x[Math.min(x.length - 1, Math.max(0, i))];
  for (let i = 0; i < out.length; i++) {
    const p = i * rate;
    const k = Math.floor(p);
    const f = p - k;
    const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    out[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  return out;
}

/**
 * `audio` starts at `startSec` of its song; its `from` seconds land on the `to` seconds of the result (to[0] = 0), moved by
 * `semitones`. `hits`: drums, stretched bar by bar with their attacks whole; else one smooth pass.
 */
export async function fit(pool: StretchPool, audio: Samples[], startSec: number, from: readonly number[], to: readonly number[], semitones: number, hits: boolean): Promise<Samples[]> {
  const rate = 2 ** (semitones / 12);
  const read = audio.map((c) => reread(c, rate));
  const src = from.map((t) => ((t - startSec) * SR) / rate);
  const out = to.map((t) => t * SR);
  const plan = hits ? piecewiseJobs(read, SR, src, out, 'r3short') : mappedJobs(read, SR, src, out, 'r3');
  return plan.assemble(await pool.run(plan.jobs));
}
