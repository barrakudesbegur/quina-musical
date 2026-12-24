// A test's script for an offline engine render (engine-offline.ts): steps run one after another, each once its
// condition holds, and probes of the song playing: its deck's chain and the graph's shared nodes, which must be at
// rest whatever came before (F18: a transition, a sound effect or the way one ended left a filter on the next song).
import { FLOW } from '../../engine/src/config.ts';
import type { EffectOf } from '../../engine/src/show/show.ts';
import type { EngineRun } from './engine-offline.ts';

/** One step: once `ready` holds (it is asked at every 25 ms step until it does), `act` runs. */
export interface ScriptStep {
  what: string;
  ready: (run: EngineRun, now: number) => boolean;
  act: (run: EngineRun, now: number) => void;
}

/** The steps in order, as a renderEngine script; `done()` says whether all ran (and which one it waits on). */
export function sequence(steps: readonly ScriptStep[]): { script: (run: EngineRun, now: number) => void; waitingOn: () => string | null } {
  let next = 0;
  return {
    script: (run, now) => {
      while (next < steps.length && steps[next].ready(run, now)) steps[next++].act(run, now);
    },
    waitingOn: () => steps[next]?.what ?? null,
  };
}

/** Whether the Check on screen takes a press that means the next step: no suspense on, nor one just over (a press then was
 * meant to end it). */
export const checkTakesPress = (run: EngineRun, now: number): boolean => {
  const check = run.show.check;
  return check != null && check.info.cue == null && !check.buildup && now >= (check.answeredAt ?? -Infinity) + FLOW.check.suspense.latePressSec;
};

/** The plans that landed, in order. */
export const landings = (run: EngineRun): EffectOf<'landed'>['plan'][] =>
  run.effects.flatMap(({ effect }) => (effect.type === 'landed' ? [effect.plan] : []));

/** The plans that started (their Spin), in order. */
export const spins = (run: EngineRun): EffectOf<'startTransition'>['plan'][] =>
  run.effects.flatMap(({ effect }) => (effect.type === 'startTransition' ? [effect.plan] : []));

/** A param that is not where it rests, with where it is. */
export interface Off {
  node: string;
  value: number;
  rest: number;
}

/** What one probe found: the song, its time, and every node of the chain it plays through that is not at rest. */
export interface Probe {
  what: string;
  at: number;
  songId: number | null;
  off: Off[];
}

const near = (value: number, rest: number) => Math.abs(value - rest) <= Math.max(1e-3, Math.abs(rest) * 0.01);

/**
 * The playing song's chain and the shared nodes it plays through: its deck's source gain, rate, filters, fader and
 * sends; the music bus, its high-pass, the Hold, Check and throw ducks, the master, and the echo's and reverb's
 * returns. Each against where audio/deck.ts and audio/graph.ts build it (the sliders at 100%). `ducked`: the Hold's duck
 * is expected (Parlem).
 */
export function probe(run: EngineRun, what: string, { ducked = false } = {}): Probe {
  const { core, ctx } = run;
  const g = core.graph;
  const deck = core.rt.current;
  const checks: [string, number, number][] = [
    ['busHpf', g.busHpf.frequency.value, 10],
    ['musicBus', g.musicBus.gain.value, 1],
    ['checkDuck.music', g.checkDuck.music.gain.value, 1],
    ['throwDuck', g.throwDuck.gain.value, 1],
    ['master', g.master.gain.value, 1],
    ['echo.return', g.echo.ret.gain.value, 1],
    ['reverb.return', g.reverb.ret.gain.value, 1],
  ];
  if (!ducked) checks.push(['holdDuck', g.holdDuck.gain.value, 1]);
  if (deck) {
    checks.push(
      ['deck.hpf', deck.hpf.frequency.value, 20],
      ['deck.lpf', deck.lpf.frequency.value, 22000],
      ['deck.fader', deck.fader.gain.value, 1],
      ['deck.echoSend', deck.echoSend.gain.value, 0],
      ['deck.reverbSend', deck.reverbSend.gain.value, 0],
    );
    if (deck.sourceGain) checks.push(['deck.sourceGain', deck.sourceGain.gain.value, 1]);
    if (deck.source) checks.push(['deck.rate', deck.source.playbackRate.value, deck.rate]);
  }
  const off = checks.filter(([, value, rest]) => !near(value, rest)).map(([node, value, rest]) => ({ node, value: Math.round(value * 1000) / 1000, rest }));
  return { what, at: ctx.currentTime, songId: deck?.songId ?? null, off };
}
