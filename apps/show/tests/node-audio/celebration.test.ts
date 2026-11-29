// F9 on the Node host: the presenters' «Celebrem!» (the cue of a Line's Check) and the Celebration's fanfare and impact
// start together. The whole engine renders offline (support/engine-offline.ts): a Line completes, its Check is pressed
// through, and the time from the cue's press to the first sample of the win's slider (the fanfare and impact play
// through it, nothing else does then) is measured, plus the limiter's look-ahead that delays everything heard. They
// came FLOW.check.passPlaqueSec later, with the Celebration, after the last card's plaque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOW } from '../../engine/src/config.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import { landings, sequence, type ScriptStep } from '../support/engine-script.ts';

/** Card 6's second line on the temporary cards: these four songs, the last landing completes it. */
const LINE = [32, 37, 59, 10];
/** The fanfare's first sample counts once the win's slider passes this. */
const ONSET = 10 ** (-60 / 20);

/**
 * The render's two channels: the mix (mono) and, alone, the win's slider (the Celebration's fanfare and impact), each as
 * it leaves the graph's nodes (the win's before the master's limiter, which delays the mix by its look-ahead).
 */
function tapTheWin(run: EngineRun): void {
  const { ctx, core } = run;
  ctx.destination.channelInterpretation = 'discrete';
  const merger = ctx.createChannelMerger(2);
  const mono = () => {
    const g = ctx.createGain();
    g.channelCount = 1;
    g.channelCountMode = 'explicit';
    return g;
  };
  const mix = mono();
  const win = mono();
  core.graph.output.disconnect();
  core.graph.output.connect(mix).connect(merger, 0, 0);
  core.graph.vol.winFx.connect(win).connect(merger, 0, 1);
  merger.connect(ctx.destination);
}

test('F9: «Celebrem!» starts the fanfare and the impact at once, on the Node host', { skip: SKIP_WITHOUT_NIGHT, timeout: 240_000 }, async () => {
  let cueAt: number | null = null;
  let lastPress = -Infinity;
  const afterLanding = (n: number, sec: number) => (run: EngineRun, now: number) => landings(run)[n - 1] != null && now >= landings(run)[n - 1].T + sec;
  const next = (what: string, ready: ScriptStep['ready']): ScriptStep => ({ what, ready, act: (run) => (run.send('overrideNextRecipe', { recipe: 'R1' }), run.send('next')) });
  const press: ScriptStep = {
    what: 'a press of the Check',
    ready: (run, now) => run.show.check != null && run.show.check.info.cue == null && now >= lastPress + 1,
    act: (run, now) => {
      const check = run.show.check;
      if (!check) return;
      lastPress = now;
      if (run.show.claims.find((c) => c.claimId === check.info.claimId)?.cueNext) cueAt = now;
      run.send('checkNext', { claimId: check.info.claimId, step: check.info.revealed.length });
    },
  };
  const steps = sequence([
    { what: 'the taps', ready: () => true, act: tapTheWin },
    { what: 'the first song', ready: (_run, now) => now >= 0.3, act: (run) => run.send('next') },
    next('the second', afterLanding(1, 6)),
    next('the third', afterLanding(2, 6)),
    next('the fourth, the Line', afterLanding(3, 6)),
    { what: 'the Claim', ready: afterLanding(4, 3), act: (run) => run.send('claim', { cardId: 6, kind: 'line' }) },
    ...Array.from({ length: 5 }, () => press),
    { what: 'the Celebration', ready: (run) => run.show.scene === 'celebration', act: () => {} },
  ]);
  const { result } = await renderWithSuspends(() => {
    cueAt = null;
    lastPress = -Infinity;
    return renderEngine({ seconds: 62, queue: LINE, phase: 'late', seed: 9, channels: 2, script: steps.script });
  });
  const { channels, run } = result;
  assert.equal(steps.waitingOn(), null, `the script stopped at «${steps.waitingOn()}»`);
  const cue = cueAt as number | null;
  assert.ok(cue != null, 'the cue was pressed');
  const win = channels[1];
  // Nothing on the win's slider before the cue (the Check's sounds go to their own).
  let onset = -1;
  for (let i = Math.round((cue - 2) * SR); i < win.length; i++) {
    if (Math.abs(win[i]) > ONSET) {
      onset = i;
      break;
    }
  }
  assert.ok(onset >= 0, 'the fanfare sounded');
  const heardSec = onset / SR + NODE_GRAPH.processingLatencySec - cue;
  const sounds = run.effects.filter(({ effect }) => effect.type === 'sfx' && (effect.name === FLOW.celebration.fanfare || effect.name === FLOW.celebration.impact));
  const started = run.effects.find(({ effect }) => effect.type === 'emit' && effect.message.type === 'celebration.started');
  console.log(`«Celebrem!» at ${cue.toFixed(3)} s: the fanfare heard ${(heardSec * 1000).toFixed(0)} ms later; the Celebration ${started ? `${((started.at - cue) * 1000).toFixed(0)} ms later` : 'never'}; fanfare and impact effects at ${sounds.map((s) => `+${((s.at - cue) * 1000).toFixed(0)} ms`).join(', ')}`);
  assert.ok(heardSec >= 0 && heardSec < 0.1, `the fanfare is heard ${(heardSec * 1000).toFixed(0)} ms after «Celebrem!»`);
  assert.equal(sounds.length, 2, 'the fanfare and the impact, once each');
  assert.ok(started && started.at - cue >= FLOW.check.passPlaqueSec - 0.05, 'the Celebration follows the plaque');
});
