// F19 on the Node host: a song left playing loops near its end (D239) as long as nobody presses Next, pass after pass,
// with no drift, gap or click. The whole engine renders offline (support/engine-offline.ts): Besos (10) lands, then is
// left playing with the auto-advance off for over four minutes. Its loop is its last 8-bar phrase before the tail
// (104.06–122.34 s, counted from the hook it landed on), not the 4 bars after it, whose last bar is the start of its
// quieter ending (plan/loop.ts lastPhraseLoop); and every pass sounds the song's own audio at the song second the
// deck's clock says, to the sample, from the first pass to the last.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine } from '../support/engine-offline.ts';
import { landings, sequence } from '../support/engine-script.ts';

const BESOS = 10;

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

test('F19: Besos left playing loops its last 8-bar phrase, pass after pass, to the sample, on the Node host', { skip: SKIP_WITHOUT_NIGHT, timeout: 300_000 }, async () => {
  const steps = sequence([
    { what: 'the first song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    {
      what: 'Besos',
      ready: (run, now) => landings(run)[0] != null && now >= landings(run)[0].T + 6,
      act: (run) => (run.send('overrideNextRecipe', { recipe: 'R1' }), run.send('next')),
    },
  ]);
  const { result } = await renderWithSuspends(() => renderEngine({ seconds: 270, queue: [26, BESOS], phase: 'mid', seed: 19, script: steps.script }));
  const { channels, run } = result;
  assert.equal(steps.waitingOn(), null);
  const deck = run.core.rt.current;
  assert.equal(deck?.songId, BESOS, 'Besos plays on');
  const cues = run.effects.flatMap(({ effect }) => (effect.type === 'cue' ? [effect] : []));
  assert.ok(cues.length >= 7, `it looped ${cues.length} times`);
  const analysis = run.core.loader.get(BESOS)?.analysis;
  const buffer = run.core.loader.get(BESOS)?.buffer;
  assert.ok(analysis && buffer);
  // Its last 8-bar phrase before the tail, counted from the hook it landed on (bar 7): bars 39–47.
  const phrase = { from: analysis.downbeats[39], to: analysis.downbeats[47] };
  for (const cue of cues) assert.ok(Math.abs(cue.offset - phrase.from) < 1e-9, `every pass from ${phrase.from} s, not ${cue.offset} s`);
  cues.slice(1).forEach((cue, k) => {
    const gap = cue.at - cues[k].at;
    assert.ok(Math.abs(gap - (phrase.to - phrase.from)) < 1e-6, `pass ${k + 1} lasts ${gap.toFixed(6)} s: the phrase is ${(phrase.to - phrase.from).toFixed(6)} s`);
  });
  // Every pass, 2 s from 4 s into it, against the song's own audio at that song second: lined up to the frame.
  const song = new Float32Array(buffer.length);
  const right = new Float32Array(buffer.length);
  buffer.copyFromChannel(song, 0);
  buffer.copyFromChannel(right, 1);
  for (let i = 0; i < song.length; i++) song[i] = (song[i] + right[i]) / 2;
  const out = channels[0];
  const lags: string[] = [];
  for (const [k, cue] of cues.entries()) {
    const at = cue.at + 4 + NODE_GRAPH.processingLatencySec;
    if (at + 2 > out.length / SR) break;
    const rendered = out.subarray(Math.round(at * SR), Math.round((at + 2) * SR));
    const { lag, corr } = bestLag(rendered, song, Math.round((phrase.from + 4) * SR), 48);
    lags.push(`${lag}`);
    assert.ok(Math.abs(lag) <= 1, `pass ${k + 1}: ${lag} frames off the song's own audio`);
    assert.ok(corr > 0.9, `pass ${k + 1}: it sounds like the song's own audio there (correlation ${corr.toFixed(3)})`);
    // No click at its seam: no sample step there larger than the largest within the pass.
    const seam = Math.round((cue.at + NODE_GRAPH.processingLatencySec) * SR);
    let seamStep = 0;
    for (let i = seam - 144; i < seam + 144; i++) seamStep = Math.max(seamStep, Math.abs(out[i + 1] - out[i]));
    let passStep = 0;
    for (let i = 1; i < rendered.length; i++) passStep = Math.max(passStep, Math.abs(rendered[i] - rendered[i - 1]));
    assert.ok(seamStep <= passStep, `pass ${k + 1}: a step of ${seamStep.toFixed(3)} at its seam (${passStep.toFixed(3)} inside)`);
  }
  console.log(`Besos looped ${phrase.from.toFixed(2)}–${phrase.to.toFixed(2)} s ${cues.length} times; each pass's lag against the song (frames): ${lags.join(' ')}`);
});
