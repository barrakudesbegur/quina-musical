// F9 on the Node host: the presenters' «Celebrem!» (the cue of a Line's Check) and the Celebration's fanfare
// start together. The whole engine renders offline (support/engine-offline.ts): a Line completes, its Check is pressed
// through, and the time from the cue's press to the first sample of the win's slider (the fanfare play
// through it, nothing else does then) is measured, plus the limiter's look-ahead that delays everything heard. They
// came FLOW.check.passPlaqueSec later, with the Celebration, after the last card's plaque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOW } from '../../engine/src/config.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, rmsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import { landings, sequence, type ScriptStep } from '../support/engine-script.ts';

/** Card 6's second line on the 2026 cards: these four songs, the last landing completes it. */
const LINE = [4, 12, 29, 64];
/** The fanfare's first sample counts once the win's slider passes this. */
const ONSET = 10 ** (-60 / 20);

/**
 * The render's two channels: the mix (mono) and, alone, the win's slider (the Celebration's fanfare), each as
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

test('F9: «Celebrem!» starts only the fanfare at once, on the Node host', { skip: SKIP_WITHOUT_NIGHT, timeout: 240_000 }, async () => {
  let cueAt: number | null = null;
  let lastPress = -Infinity;
  const afterLanding = (n: number, sec: number) => (run: EngineRun, now: number) => landings(run)[n - 1] != null && now >= landings(run)[n - 1].T + sec;
  const next = (what: string, ready: ScriptStep['ready']): ScriptStep => ({ what, ready, act: (run) => (run.send('overrideNextRecipe', { recipe: 'R1' }), run.send('next')) });
  const press: ScriptStep = {
    what: 'a press of the Check',
    ready: (run, now) => run.show.check != null && run.show.check.info.cue == null && now >= lastPress + 1 && !run.show.check.buildup,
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
    return renderEngine({ seconds: 82, queue: LINE, phase: 'late', seed: 9, channels: 2, script: steps.script });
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
  const sounds = run.effects.filter(({ effect }) => effect.type === 'sfx' && (effect.name === FLOW.celebration.fanfare || effect.name === 'orchestra-hit'));
  const started = run.effects.find(({ effect }) => effect.type === 'emit' && effect.message.type === 'celebration.started');
  console.log(`«Celebrem!» at ${cue.toFixed(3)} s: the fanfare heard ${(heardSec * 1000).toFixed(0)} ms later; the Celebration ${started ? `${((started.at - cue) * 1000).toFixed(0)} ms later` : 'never'}; fanfare effects at ${sounds.map((s) => `+${((s.at - cue) * 1000).toFixed(0)} ms`).join(', ')}`);
  assert.ok(heardSec >= 0 && heardSec < 0.1, `the fanfare is heard ${(heardSec * 1000).toFixed(0)} ms after «Celebrem!»`);
  assert.equal(sounds.length, 1, 'just the fanfare, once');
  assert.ok(started && started.at - cue >= FLOW.check.passPlaqueSec - 0.05, 'the Celebration follows the plaque');
});

// Isolate the deck playing before the Check from the chosen celebration or fail track. The revealed
// song, the fanfare and reverb use their own paths, so none of them can mask a brief return of the deck.
for (const success of [true, false]) {
  test(`the old deck stays down through the ${success ? 'win' : 'fail'} fanfare`, { skip: SKIP_WITHOUT_NIGHT, timeout: 240_000 }, async () => {
    const queue = success ? [4, 12, 64, 29] : [29];
    const { result } = await renderWithSuspends(() => {
      let next = 0;
      let claimed = false;
      let last = -Infinity;
      return renderEngine({ seconds: success ? 86 : 42, queue, phase: 'late', seed: 9, channels: 2, script(run, now) {
        const { ctx, core, show } = run;
        if (!next) {
          ctx.destination.channelInterpretation = 'discrete';
          core.graph.output.disconnect();
          const merger = ctx.createChannelMerger(2);
          core.graph.checkDuck.music.connect(merger, 0, 0);
          core.graph.checkDuck.hold.connect(merger, 0, 1);
          merger.connect(ctx.destination);
          run.send('setGame', { lineMusic: 'lastReveal' });
        }
        if (next < queue.length && (!next || now >= (landings(run)[next - 1]?.T ?? Infinity) + 6)) {
          if (next) run.send('overrideNextRecipe', { recipe: 'R1' });
          run.send('next');
          next++;
        }
        if (!claimed && now >= (landings(run)[queue.length - 1]?.T ?? Infinity) + 3) {
          claimed = true;
          run.send('claim', { cardId: 6, kind: 'line' });
        }
        const check = show.check;
        if (check && !check.info.cue && now >= last + 1 && !check.buildup) {
          last = now;
          run.send('checkNext', { claimId: check.info.claimId, step: check.info.revealed.length });
        }
      } });
    });
    const { channels: [deck, replacement], run } = result;
    const cue = run.effects.find(({ effect }) => effect.type === 'emit' && effect.message.type === 'check.cue')?.at;
    assert.ok(cue);
    const level = (channel: Float32Array, from: number, to: number) => rmsOf([channel], Math.round((cue + from) * SR), Math.round((cue + to) * SR));
    if (success) assert.ok(run.effects.some(({ effect }) => effect.type === 'celebrationMusic' && effect.songId === 64), 'last reveal stays distinct from the round song (29)');
    if (!success) {
      const fx = run.effects.filter(({ effect }) => effect.type === 'sfx' && effect.volume === 'failFx');
      assert.deepEqual(fx.map(({ effect }) => effect.type === 'sfx' && effect.name), [FLOW.failureFanfare]);
      const bed = run.effects.find(({ effect }) => effect.type === 'songToHoldMusic')?.effect;
      assert.ok(bed?.type === 'songToHoldMusic');
      assert.equal(bed.track, 'directed-by-robert-b-weide');
      const length = run.core.graph.samples.get(FLOW.failureFanfare)!.buffer.duration;
      assert.ok(Math.abs(bed.at - (fx[0].at + length)) < 0.03, 'the fail music starts at the end of the decoded fanfare');
    }
    const old = level(deck, -0.5, 0);
    const peak = Math.max(...Array.from({ length: 40 }, (_, i) => level(deck, i / 10, (i + 1) / 10)));
    assert.ok(old > 0, 'the round deck was playing quietly');
    assert.ok(peak < old * 3, `old deck RMS rose from ${old} to ${peak}`);
    assert.ok(level(replacement, 6, 9) > old, 'the selected music took over');
  });
}

// Two cards claimed at once: what the room hears while the second one waits for its first reveal, against the same wait
// of the first one. It was the round's song at the Claim's level, then near silence (its Check's duck stayed on).
for (const first of ['fail', 'pass'] as const) {
  test(`the music is as loud before the second card's first reveal as before the first's (the first card: ${first})`, { skip: SKIP_WITHOUT_NIGHT, timeout: 240_000 }, async () => {
    // Card 6's second line is complete, or none is: the round's one song (29) is on the card.
    const queue = first === 'pass' ? LINE : [29];
    const WAIT = 6;
    const { result } = await renderWithSuspends(() => {
      let next = 0;
      let claimed = false;
      let last = -Infinity;
      return renderEngine({ seconds: first === 'pass' ? 94 : 38, queue, phase: 'late', seed: 9, script(run, now) {
        const landed = landings(run);
        if (next < queue.length && (!next || now >= (landed[next - 1]?.T ?? Infinity) + 6)) {
          if (next) run.send('overrideNextRecipe', { recipe: 'R1' });
          run.send('next');
          next++;
        }
        if (!claimed && now >= (landed[queue.length - 1]?.T ?? Infinity) + 3) {
          claimed = true;
          last = now + WAIT; // the first card waits too
          run.send('claim', { cardIds: [6, 7], kind: 'line' });
        }
        const check = run.show.check;
        if (check?.info.claimId === 'cl-1' && !check.info.cue && now >= last + 1) {
          last = now;
          run.send('checkNext', { claimId: 'cl-1', step: check.info.revealed.length });
        }
      } });
    });
    const { channels, run } = result;
    const emitted = (type: string) => run.effects.filter(({ effect }) => effect.type === 'emit' && effect.message.type === type).map(({ at }) => at);
    const [claimAt, nextAt] = emitted('check.started');
    const [cueAt] = emitted('check.cue');
    assert.ok(claimAt != null && nextAt != null && cueAt != null, 'both Checks came on screen');
    const db = (from: number, to: number) => 20 * Math.log10(Math.max(1e-9, rmsOf(channels, Math.round(from * SR), Math.round(to * SR))));
    // The Failure fanfare plays on under the next card: measured after it, before the render's end.
    const fanfareSec = first === 'fail' ? run.core.graph.samples.get(FLOW.failureFanfare)?.buffer.duration ?? 0 : 0;
    const from = Math.max(nextAt, cueAt + fanfareSec) + FLOW.check.duckFadeSec + 0.1;
    assert.ok(from + 3 <= channels[0].length / SR, 'the wait was rendered');
    const waiting = db(claimAt + 2, claimAt + 5);
    const between = db(from, from + 3);
    console.log(`first card ${first}: waiting ${waiting.toFixed(1)} dB, the second one ${between.toFixed(1)} dB`);
    assert.ok(Math.abs(between - waiting) < 6, `the second card waits at ${between.toFixed(1)} dB, the first at ${waiting.toFixed(1)} dB`);
  });
}
