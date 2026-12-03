// Q7 and Q8 on the Node host and the real audio: a song left playing is a Repeat. Its seam measured on the night's songs
// (the page's clips: Mamma Mia cut at 3:26.5, YMCA at 3:15.8; Barbie Girl; two hard endings, Pump It and La Camisa
// Negra), and the whole engine rendered offline (support/engine-offline.ts): Pump It (its hook 25 s before its hard
// ending) lands and is left playing with the auto-advance off; at its cut it starts again from its first sound, the
// song's own audio to the sample, with no gap and no click at the seam.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, rmsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine } from '../support/engine-offline.ts';
import { landings, sequence } from '../support/engine-script.ts';
import { loadRepertoire } from '../../relay/repertoire.ts';
import { bufferFrames } from '../../engine/src/frames.ts';
import { REPEAT } from '../../engine/src/config.ts';
import { repeatSeam, resumeSec, songReference, soundBounds } from '../../engine/src/plan/repeat.ts';
import type { Analysis } from '../../engine/src/analysis.ts';

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));

/** A night song decoded as the engine decodes it, and its analysis. */
async function decoded(id: number): Promise<{ buffer: AudioBuffer; analysis: Analysis }> {
  const repertoire = loadRepertoire('2026');
  const bytes = fs.readFileSync(path.join(repertoire.cacheDir, String(id), 'mix.flac'));
  const ctx = new OfflineAudioContext(2, SR, SR);
  const buffer = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const analysis = JSON.parse(fs.readFileSync(path.join(repertoire.dataDir, 'analysis', `${id}.json`), 'utf8')) as Analysis;
  return { buffer, analysis };
}

test("Q8: each song's seam, measured on its audio: cut where its ending gets quiet, back to its first sound", { skip: SKIP_WITHOUT_NIGHT, timeout: 120_000 }, async () => {
  // id: [title, cut, first sound, file end] (s): the page's clips, and two songs whose sound stops dead.
  const songs: Record<number, [string, number, number, number]> = {
    43: ['Mamma Mia: 4.6 s of its fade left out, 2.2 s of silence after it', 206.52, 1.02, 213.27],
    133: ['YMCA: 12 s of silence after it', 195.82, 0.26, 210.07],
    6: ['Barbie Girl', 192.72, 0.25, 197.97],
    53: ['Pump It: its sound stops dead at the file end', 213.07, 0.1, 213.07],
    98: ['La Camisa Negra: stops dead, 2.75 s of silence after it', 213.96, 0.24, 216.71],
  };
  const lines: string[] = [];
  for (const [id, [title, cut, first, end]] of Object.entries(songs)) {
    const { buffer, analysis } = await decoded(Number(id));
    const bounds = soundBounds(bufferFrames(buffer), buffer.sampleRate, songReference(analysis, REPEAT), REPEAT);
    const seam = repeatSeam(buffer.duration, bounds, REPEAT.xfadeSec);
    lines.push(`${title}: cut ${seam.cutSec.toFixed(2)} s (${(buffer.duration - seam.cutSec).toFixed(2)} s before the file ends), back to ${seam.fromSec.toFixed(2)} s`);
    assert.ok(Math.abs(seam.cutSec - cut) < 0.011, `${title}: cut at ${seam.cutSec}`);
    assert.ok(Math.abs(seam.fromSec - first) < 0.011, `${title}: first sound at ${seam.fromSec}`);
    assert.ok(Math.abs(buffer.duration - end) < 0.011);
    // The cut window is within 12 dB of the hook, and what is left out after it is not (the reference is the hook's).
    const ref = songReference(analysis, REPEAT);
    const hook = rmsOf(channelsOfBuffer(buffer), Math.round(ref.startSec * SR), Math.round((ref.startSec + ref.sec) * SR));
    const last = rmsOf(channelsOfBuffer(buffer), Math.round((seam.cutSec - 0.25) * SR), Math.round(seam.cutSec * SR));
    assert.ok(db(last) >= db(hook) - 12 - 1e-6, `${title}: its last 0.25 s before the cut is ${(db(last) - db(hook)).toFixed(1)} dB under its hook`);
  }
  console.log(lines.join('\n'));
});

/** Every channel of a buffer, copied out (frames.ts: never getChannelData of a buffer a source plays). */
function channelsOfBuffer(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => {
    const data = new Float32Array(buffer.length);
    buffer.copyFromChannel(data, c);
    return data;
  });
}

/** The lag (frames, within ±`max`) at which `b` best matches `a` (b[i + lag] against a[i]), and that correlation. */
function bestLag(a: Float32Array, b: Float32Array, bStart: number, max: number): { lag: number; corr: number } {
  let best = { lag: 0, corr: -2 };
  let aa = 0;
  for (const v of a) aa += v * v;
  for (let lag = -max; lag <= max; lag++) {
    let ab = 0;
    let bb = 0;
    for (let i = 0; i < a.length; i++) {
      const v = b[bStart + lag + i];
      ab += a[i] * v;
      bb += v * v;
    }
    const corr = ab / Math.sqrt(aa * bb + 1e-20);
    if (corr > best.corr) best = { lag, corr };
  }
  return best;
}

const PUMP_IT = 53;

test('Q7: Pump It left playing starts again at its cut, from its first sound, to the sample, with no gap or click, on the Node host', { skip: SKIP_WITHOUT_NIGHT, timeout: 300_000 }, async () => {
  const steps = sequence([
    { what: 'the first song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    {
      what: 'Pump It',
      ready: (run, now) => landings(run)[0] != null && now >= landings(run)[0].T + 6,
      act: (run) => (run.send('overrideNextRecipe', { recipe: 'R1' }), run.send('next')),
    },
  ]);
  const { result } = await renderWithSuspends(() => renderEngine({ seconds: 62, queue: [26, PUMP_IT], phase: 'mid', seed: 19, script: steps.script }));
  const { channels, run } = result;
  assert.equal(steps.waitingOn(), null);
  assert.equal(run.core.rt.current?.songId, PUMP_IT, 'Pump It plays on');
  const entry = run.core.loader.get(PUMP_IT);
  assert.ok(entry);
  const seam = run.show.seamOf(PUMP_IT);
  assert.ok(seam);
  assert.deepEqual(seam, repeatSeam(entry.buffer.duration, { startSec: 0.1, endSec: entry.buffer.duration }, REPEAT.xfadeSec), 'measured on its decoded audio');
  const cues = run.effects.flatMap(({ effect }) => (effect.type === 'cue' ? [effect] : []));
  assert.equal(cues.length, 1, 'its one seam in this render');
  const [cue] = cues;
  assert.equal(cue.offset, resumeSec(seam), 'the next pass a crossfade past its first sound');
  assert.equal(cue.fadeSec, REPEAT.xfadeSec);
  const landed = landings(run)[1];
  assert.ok(Math.abs(cue.at - (landed.T + (seam.cutSec - entry.analysis.hooks[0].downbeatSec))) < 0.01, 'at its cut, as it played on from its hook');
  // After the seam: the song's own audio from its start, to the frame.
  const song = new Float32Array(entry.buffer.length);
  const right = new Float32Array(entry.buffer.length);
  entry.buffer.copyFromChannel(song, 0);
  entry.buffer.copyFromChannel(right, 1);
  for (let i = 0; i < song.length; i++) song[i] = (song[i] + right[i]) / 2;
  const out = channels[0];
  const at = cue.at + 0.5 + NODE_GRAPH.processingLatencySec;
  const rendered = out.subarray(Math.round(at * SR), Math.round((at + 2) * SR));
  const { lag, corr } = bestLag(rendered, song, Math.round((resumeSec(seam) + 0.5) * SR), 48);
  assert.ok(Math.abs(lag) <= 1, `${lag} frames off the song's own start`);
  assert.ok(corr > 0.9, `it sounds like the song's start (correlation ${corr.toFixed(3)})`);
  // No gap: every 20 ms around the seam sounds; no click: no step in the crossfade larger than the largest in the two
  // seconds before it (its loud ending) or after it (its start).
  const seamFrame = Math.round((cue.at + NODE_GRAPH.processingLatencySec) * SR);
  const levels: number[] = [];
  for (let f = seamFrame - SR / 2; f < seamFrame + SR / 2; f += SR / 50) levels.push(db(rmsOf([out], f, f + SR / 50)));
  assert.ok(Math.min(...levels) > -40, `the quietest 20 ms around the seam: ${Math.min(...levels).toFixed(1)} dBFS`);
  const maxStep = (from: number, to: number) => {
    let step = 0;
    for (let i = from; i < to; i++) step = Math.max(step, Math.abs(out[i + 1] - out[i]));
    return step;
  };
  const x = Math.round(REPEAT.xfadeSec * SR);
  const seamStep = maxStep(seamFrame - x - 48, seamFrame + 48);
  const around = Math.max(maxStep(seamFrame - x - 2 * SR, seamFrame - x - 48), maxStep(seamFrame + 48, seamFrame + 2 * SR));
  assert.ok(seamStep <= around, `a step of ${seamStep.toFixed(3)} in its crossfade (${around.toFixed(3)} around it)`);
  console.log(`Pump It: cut ${seam.cutSec.toFixed(2)} s, back to ${seam.fromSec.toFixed(2)} s; after the seam ${lag} frames off its own start (corr ${corr.toFixed(3)}); quietest 20 ms around it ${Math.min(...levels).toFixed(1)} dBFS`);
});
