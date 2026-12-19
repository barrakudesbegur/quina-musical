// F18 on the Node host: nothing a transition, a sound effect or the way it ends leaves on the song after it. The whole
// engine renders offline (support/engine-offline.ts) on the night's songs; after each effect, ended each way it can end
// (its landing, Next pressed during it, Back during it or after it, Pausa during it or after it, a Check, a
// Celebration), the next song lands and the chain it plays through is probed: its deck (source gain, rate, filters,
// fader, sends) and the shared nodes (the music bus and its high-pass, the ducks, the master, the effect returns), each
// at rest. Besos (10) lands in each: its pickup is longer than a beat, so every landing on it has no gap before the
// pickup, which is where a reset timed before the end of the sweep it undid left the music bus high-passed, or a
// low-passed Tease left B low-passed, for good (plan/events.ts sweepThenReset).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CommandArgs, CommandName, PhaseName, RecipeId } from '@quina/protocol';
import { FLOW } from '../../engine/src/config.ts';
import { SKIP_WITHOUT_NIGHT } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { renderEngine, type EngineRun } from '../support/engine-offline.ts';
import { landings, probe, sequence, spins, type Probe, type ScriptStep } from '../support/engine-script.ts';

const BESOS = 10;

const send = <C extends CommandName>(what: string, ready: ScriptStep['ready'], cmd: C, ...fields: CommandArgs<C>): ScriptStep => ({ what, ready, act: (run) => run.send(cmd, ...fields) });
const at = (sec: number) => (_run: EngineRun, now: number) => now >= sec;
/** The n-th landing (1 = the first) is `sec` behind. */
const afterLanding = (n: number, sec: number) => (run: EngineRun, now: number) => {
  const plan = landings(run)[n - 1];
  return plan != null && now >= plan.T + sec;
};
/** The n-th Spin started `sec` ago. */
const intoSpin = (n: number, sec: number) => (run: EngineRun, now: number) => {
  const plan = spins(run)[n - 1];
  return plan != null && now >= plan.spinStart + sec;
};
/** `recipe` forced, then Next. */
const nextWith = (what: string, ready: ScriptStep['ready'], recipe: RecipeId): ScriptStep => ({
  what, ready, act: (run) => {
    run.send('overrideNextRecipe', { recipe });
    run.send('next');
  },
});
/** The Check on screen pressed through, one press a second (each reveal, then the cue), until the scene leaves it. */
function pressThroughCheck(what: string): ScriptStep[] {
  let last = -Infinity;
  const press: ScriptStep = {
    what: `${what}: press`,
    ready: (run, now) => run.show.scene !== 'check' || (run.show.check != null && run.show.check.info.cue == null && now >= last + 1 && !run.show.check.buildup),
    act: (run, now) => {
      const check = run.show.check;
      if (run.show.scene !== 'check' || !check) return;
      last = now;
      run.send('checkNext', { claimId: check.info.claimId, step: check.info.revealed.length });
    },
  };
  // As many presses as a Line's Check takes (four reveals and the cue), then whatever comes after it.
  return [...Array.from({ length: 5 }, () => press), { what: `${what}: out of the Check`, ready: (run) => run.show.scene !== 'check', act: () => {} }];
}

interface Scenario {
  name: string;
  queue: number[];
  phase: PhaseName;
  seconds: number;
  steps: (probes: Probe[]) => ScriptStep[];
  /** What the scenario must have gone through (a Check's failure, a Celebration). */
  went?: (run: EngineRun) => void;
}

const sounded = (run: EngineRun, name: string) => run.effects.some(({ effect }) => effect.type === 'sfx' && effect.name === name);

const probeAt = (probes: Probe[], what: string, ready: ScriptStep['ready'], options: { ducked?: boolean } = {}): ScriptStep => ({ what, ready, act: (run) => void probes.push(probe(run, what, options)) });
/** The first song lands from silence, then R7 builds into Besos with no gap. */
const intoBesos = (probes: Probe[]): ScriptStep[] => [
  send('the first song', at(0.3), 'next'),
  nextWith('R7 into Besos', afterLanding(1, 6), 'R7'),
];
/** Then the song after lands too, and is probed. */
const andTheNext = (probes: Probe[], n: number, what = 'the song after'): ScriptStep[] => [
  nextWith(`${what}: Next`, afterLanding(n, 6), 'R1'),
  probeAt(probes, what, afterLanding(n + 1, 4)),
];

const SCENARIOS: Scenario[] = [
  {
    name: 'its landing',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 50,
    steps: (probes) => [...intoBesos(probes), probeAt(probes, 'Besos landed', afterLanding(2, 4)), ...andTheNext(probes, 2)],
  },
  {
    name: 'Next pressed during it',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 50,
    steps: (probes) => [...intoBesos(probes), send('Next again in the Spin', intoSpin(2, 1), 'next'), probeAt(probes, 'Besos landed', afterLanding(2, 4)), ...andTheNext(probes, 2)],
  },
  {
    name: 'Back during it',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 55,
    steps: (probes) => [
      ...intoBesos(probes),
      send('Back in the Spin', intoSpin(2, 1.5), 'back'),
      probeAt(probes, 'the song Back kept (ducked)', intoSpin(2, 5), { ducked: true }),
      send('Next again', intoSpin(2, 7), 'next'),
      probeAt(probes, 'Besos landed', afterLanding(2, 4)),
      ...andTheNext(probes, 2),
    ],
  },
  {
    name: 'Back after it',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 75,
    steps: (probes) => [
      ...intoBesos(probes),
      send('Back after the landing', afterLanding(2, 3), 'back'),
      probeAt(probes, 'the song Back brought back (ducked)', afterLanding(2, 7), { ducked: true }),
      nextWith('Besos again', afterLanding(2, 9), 'R7'),
      probeAt(probes, 'Besos landed again', afterLanding(3, 4)),
      ...andTheNext(probes, 3),
    ],
  },
  {
    name: 'Pausa during it',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 60,
    steps: (probes) => [
      ...intoBesos(probes),
      send('Pausa in the Spin', intoSpin(2, 1.5), 'pause', { on: true }),
      send('Pausa off', intoSpin(2, 6), 'pause', { on: false }),
      probeAt(probes, 'the song Pausa kept (Parlem)', intoSpin(2, 10), { ducked: true }),
      nextWith('Besos', intoSpin(2, 11), 'R7'),
      probeAt(probes, 'Besos landed', afterLanding(2, 4)),
      ...andTheNext(probes, 2),
    ],
  },
  {
    name: 'Pausa after it',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 55,
    steps: (probes) => [
      ...intoBesos(probes),
      send('Pausa right after the landing', afterLanding(2, 0.3), 'pause', { on: true }),
      send('Pausa off', afterLanding(2, 5), 'pause', { on: false }),
      probeAt(probes, 'Besos resumed (Parlem)', afterLanding(2, 9), { ducked: true }),
      ...andTheNext(probes, 2),
    ],
  },
  {
    name: 'a Check',
    queue: [26, BESOS, 12, 50],
    phase: 'late',
    seconds: 70,
    steps: (probes) => [
      ...intoBesos(probes),
      // Card 4 has Besos, 27, 41 and 48: it fails.
      send('a Claim', afterLanding(2, 3), 'claim', { cardId: 4, kind: 'line' }),
      ...pressThroughCheck('the failed Check'),
      nextWith('Reprèn', afterLanding(2, 22), 'R1'),
      probeAt(probes, 'the song after the Check', afterLanding(3, 4)),
    ],
    went: (run) => assert.ok(sounded(run, FLOW.failureFanfare), 'the Check failed'),
  },
  {
    name: 'a Celebration',
    // Card 4: 27, 41, 48, then Besos completes it.
    queue: [27, 41, 48, BESOS, 12, 50],
    phase: 'late',
    seconds: 120,
    steps: (probes) => [
      send('the first song', at(0.3), 'next'),
      nextWith('the second', afterLanding(1, 6), 'R1'),
      nextWith('the third', afterLanding(2, 6), 'R1'),
      nextWith('R7 into Besos, the Line', afterLanding(3, 6), 'R7'),
      send('the Claim', afterLanding(4, 3), 'claim', { cardId: 4, kind: 'line' }),
      ...pressThroughCheck('the Line\'s Check'),
      nextWith('on after the Celebration', afterLanding(4, 30), 'R1'),
      probeAt(probes, 'the song after the Celebration', afterLanding(5, 4)),
    ],
    went: (run) => assert.ok(sounded(run, FLOW.celebration.fanfare) && run.effects.some(({ effect }) => effect.type === 'celebrationMusic'), 'the Line was celebrated'),
  },
  {
    name: 'the final Phase\'s moves',
    queue: [26, BESOS, 12, 50, 11, 9, 63],
    phase: 'final',
    seconds: 110,
    steps: (probes) => [
      send('the first song', at(0.3), 'next'),
      nextWith('R10 into Besos', afterLanding(1, 6), 'R10'),
      probeAt(probes, 'Besos after R10', afterLanding(2, 4)),
      // The console's sound effects over it: a stinger, an effect, the drum roll held then let go.
      send('a stinger', afterLanding(2, 5), 'sfx', { name: 'mkwii-final-lap' }),
      send('an effect', afterLanding(2, 5.5), 'sfx', { name: 'horn' }),
      send('the drum roll', afterLanding(2, 6), 'padHold', { effect: 'drumroll', on: true }),
      send('the drum roll let go', afterLanding(2, 8), 'padHold', { effect: 'drumroll', on: false }),
      nextWith('D1 into 12', afterLanding(2, 11), 'D1'),
      probeAt(probes, '12 after D1', afterLanding(3, 4)),
      nextWith('D6 into 50', afterLanding(3, 6), 'D6'),
      probeAt(probes, '50 after D6', afterLanding(4, 4)),
      nextWith('D8 into 11', afterLanding(4, 6), 'D8'),
      probeAt(probes, '11 after D8', afterLanding(5, 4)),
      nextWith('R7 into 9', afterLanding(5, 6), 'R7'),
      probeAt(probes, '9 after R7', afterLanding(6, 4)),
    ],
  },
];

for (const scenario of SCENARIOS) {
  test(`F18: after ${scenario.name}, the next song's chain is at rest`, { skip: SKIP_WITHOUT_NIGHT, timeout: 240_000 }, async () => {
    const probes: Probe[] = [];
    let waiting: () => string | null = () => null;
    const { result } = await renderWithSuspends(() => {
      probes.length = 0;
      const steps = sequence(scenario.steps(probes));
      waiting = steps.waitingOn;
      return renderEngine({ seconds: scenario.seconds, queue: scenario.queue, phase: scenario.phase, seed: 18, script: steps.script });
    });
    const { run } = result;
    const plans = spins(run).map((p) => `${p.recipe} ${p.phase} gap ${p.gapBeats} ${p.landing}${p.teaseStyle ? ` tease ${p.teaseStyle}` : ''}`);
    assert.equal(waiting(), null, `the script stopped at «${waiting()}»; plans: ${plans.join('; ')}; log: ${run.log.slice(-6).join(' | ')}`);
    console.log(`${scenario.name}: ${plans.join('; ')}`);
    scenario.went?.(run);
    for (const p of probes) {
      assert.ok(p.songId != null, `${p.what}: nothing playing at ${p.at.toFixed(2)} s`);
      assert.deepEqual(p.off, [], `${p.what} (song ${p.songId}, ${p.at.toFixed(2)} s): ${p.off.map((o) => `${o.node} ${o.value} (rest ${o.rest})`).join(', ')}`);
    }
  });
}
