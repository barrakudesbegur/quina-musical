// A Blend's audio from its plan (stretch.py render()): cut the section from B's decoded mix and stems as read_region
// does, then stretch it as stretch.py does with --stems. Pure on planar Float32Arrays; the jobs run wherever `run`
// sends them (a StretchPool).
import type { StemName } from '../../plan/recipes.ts';
import type { BlendAnchors } from './blend-plan.ts';
import { CONTEXT_SEC, SAMPLE_RATE } from './blend-plan.ts';
import { mappedJobs, piecewiseJobs, type Samples, type StretchJob } from './rbcore.ts';

/** The parts the engine plays from a Blend (blend.ts PARTS). */
export const BLEND_PARTS = ['drums', 'bass', 'vocals'] as const satisfies readonly StemName[];
export type BlendPart = (typeof BLEND_PARTS)[number];

/** The cut [a0, a1) of B, stereo, at 48 kHz: the mix and the stems at their real level (stored gain undone). */
export interface BlendInputs {
  mix: Samples[];
  drums: Samples[];
  bass: Samples[];
  vocals: Samples[];
}

/**
 * Samples [start, stop) of a file's timeline as 2 channels, zero-padded where the file (which begins at
 * `fileOffset` of the timeline: a stem window) has none; a mono file plays on both (read_region).
 */
export function readRegion(file: readonly Samples[], start: number, stop: number, fileOffset = 0): Samples[] {
  const out = [new Float32Array(stop - start), new Float32Array(stop - start)];
  const frames = file[0].length;
  const lo = Math.max(start - fileOffset, 0);
  const hi = Math.min(stop - fileOffset, frames);
  if (hi > lo) out.forEach((ch, c) => ch.set(file[Math.min(c, file.length - 1)].subarray(lo, hi), lo + fileOffset - start));
  return out;
}

/** A stem as stored (at `stemGain`) back to its real level, in float32 as NumPy divides. */
export function undoGain(channels: Samples[], gain: number): Samples[] {
  const g = Math.fround(gain);
  return channels.map((ch) => ch.map((v) => v / g));
}

export type RunJobs = (jobs: readonly StretchJob[]) => Promise<Samples[][]>;

/**
 * Stretch the cut onto the plan's anchors: the mix and drums sliced (R3 short window, one piece per bar, spliced
 * just before each downbeat, one 4-channel call as in stretch.py, so the splices' correlation spans both), bass
 * and vocals one mapped pass (R3). The mix is rendered only for that correlation: the engine plays drums, bass and
 * vocals (stretch.py's `other` is left out; it changes no other part).
 */
export async function renderBlendParts(inputs: BlendInputs, anchors: BlendAnchors, run: RunJobs): Promise<Record<BlendPart, Samples[]>> {
  const { src, out } = anchors;
  const sliced = piecewiseJobs([...inputs.mix, ...inputs.drums], SAMPLE_RATE, src, out, 'r3short', CONTEXT_SEC);
  const smooth = mappedJobs([...inputs.bass, ...inputs.vocals], SAMPLE_RATE, src, out, 'r3');
  // One queue, the long continuous passes first: the same outputs as stretch.py's two phases, sooner.
  const results = await run([...smooth.jobs, ...sliced.jobs]);
  const y = sliced.assemble(results.slice(smooth.jobs.length));
  const y2 = smooth.assemble(results.slice(0, smooth.jobs.length));
  return { drums: y.slice(2, 4), bass: y2.slice(0, 2), vocals: y2.slice(2, 4) };
}
