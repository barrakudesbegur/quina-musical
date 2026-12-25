// The landing invariants every plan keeps, whatever its recipe (shared by tests/recipes.test.ts, which forces each
// technique, and tests/variety.test.ts, which checks every transition of whole simulated nights).
import assert from 'node:assert/strict';
import { eventStart } from '../../engine/src/plan/planner.ts';
import { deckTimeline } from '../../engine/src/plan/timeline.ts';
import { MOVES, STEMS } from '../../engine/src/config.ts';
import { OPEN_LPF } from '../../engine/src/plan/events.ts';
import type { LaneCoverage, OutgoingSong, Plan } from '../../engine/src/plan/planner.ts';
import type { PlanEvent, StemLaneEvent } from '../../engine/src/plan/recipes.ts';

const targetOf = (e: PlanEvent): string => ('target' in e ? e.target : '');

/** One automation event on a param's Web Audio timeline: a value set at `time`, or a ramp that reaches `value` there. */
interface TimelineEvent {
  time: number;
  value: number;
  ramp: 'lin' | 'exp' | null;
  order: number;
}

/**
 * A param's automation timeline as audio/scheduler.ts schedules the plan's events on it: a set is a setValueAtTime, a
 * ramp is a setValueAtTime of its start value at `t0` and a ramp event reaching its end value at `t1`. Web Audio keeps
 * them in the order of their times (an event at the same time as earlier ones goes after them), not in the plan's
 * order, and a ramp runs from whatever event comes before it: a set timed before a ramp's end is overridden by it.
 */
export function timelineOf(events: readonly PlanEvent[], target: string): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const e of events) {
    if ((e.kind !== 'set' && e.kind !== 'ramp') || e.target !== target) continue;
    if (e.kind === 'set') out.push({ time: e.at, value: e.value, ramp: null, order: out.length });
    else {
      out.push({ time: e.t0, value: e.from, ramp: null, order: out.length });
      out.push({ time: Math.max(e.t1, e.t0 + 0.001), value: e.curve === 'exp' ? Math.max(e.to, 0.0001) : e.to, ramp: e.curve, order: out.length });
    }
  }
  return out.sort((x, y) => x.time - y.time || x.order - y.order);
}

/** The value an A, B or bus param holds at `t` on the Node host and in Chrome: its Web Audio timeline (timelineOf). */
export function valueAt(events: readonly PlanEvent[], target: string, t: number, initial = 1): number {
  const timeline = timelineOf(events, target);
  let at = -Infinity;
  let value = initial;
  for (const e of timeline) {
    if (e.time <= t) {
      at = e.time;
      value = e.value;
      continue;
    }
    // The first event after `t`: a ramp runs into it from the event before.
    if (e.ramp && at > -Infinity) {
      const u = (t - at) / (e.time - at);
      value = e.ramp === 'exp' && value > 0 ? value * (e.value / value) ** u : value + (e.value - value) * u;
    }
    break;
  }
  return value;
}

/** The value a param keeps once the plan's events are over (its timeline's last event), or `initial` without any. */
export const finalValueOf = (events: readonly PlanEvent[], target: string, initial: number): number => timelineOf(events, target).at(-1)?.value ?? initial;

/** The gap's start: A is silent (or the build over) from here to B's pickup. */
export const gapStartOf = (plan: Plan): number => plan.T - plan.hook.pickupSec - plan.gapBeats * plan.hook.beat;
export const pickupOf = (plan: Plan): number => plan.T - plan.hook.pickupSec;

/**
 * What the song a transition lands keeps once its events are over: its own chain open and dry, the music bus's
 * high-pass and the reverb's return at rest (the graph's resting values, audio/graph.ts). The echo's own settings are
 * left out: each echo move sets its delay, feedback and filter as it starts, and leaves the echo flushed.
 */
export const AT_REST: readonly (readonly [target: string, rest: number])[] = [
  ['B.lpf', OPEN_LPF], ['B.hpf', 20], ['B.gain', 1], ['B.echoSend', 0], ['B.reverbSend', 0], ['bus.hpf', 10], ['reverb.return', 1], ['echo.return', 1],
];

/**
 * B's hook downbeat exactly at T (a tape start lands on the plan's clock too), nothing before the Spin, an audible
 * produced effect, nothing left on the landed song (AT_REST, on Web Audio's timeline), A silent after its exit and
 * never re-opening, and A's lanes inside its decoded stems.
 * @param A  the outgoing song as the planner saw it (its deck, landed hook and lanes), or null
 */
export function checkLanding(plan: Plan, A: OutgoingSong | null): void {
  const what = `${plan.recipe}${plan.variant ? `/${plan.variant.kind}` : ''} ${plan.phase}`;
  assert.ok(Math.abs(plan.b.startCtx + (plan.hook.downbeatSec - plan.b.offset) - plan.T) < 1e-9, `${what}: hook not at T`);
  assert.ok(plan.b.startCtx >= plan.spinStart && plan.b.offset >= 0);
  if (plan.landing === 'tape') {
    // P5: B powers up inside the silent gap, its rate reaching full speed on the pickup.
    const up = plan.b.powerUp;
    assert.ok(up && Math.abs(up.until - pickupOf(plan)) < 1e-9 && up.from === MOVES.tape.fromRate, `${what}: tape start`);
    assert.ok(plan.b.startCtx >= gapStartOf(plan) - 1e-9 && pickupOf(plan) - plan.b.startCtx >= MOVES.tape.minSec - 1e-9, `${what}: tape start outside the gap`);
    assert.notEqual(plan.teaseStyle, 'lpf', `${what}: a tape start after B itself was heard`);
    assert.notEqual(plan.shape, 'S3');
  } else if (plan.recipe !== 'E5') assert.ok(!plan.b.powerUp, `${what}: a power-up without the tape landing`);
  // Nothing starts before the Spin.
  for (const e of plan.events) assert.ok(eventStart(e) >= plan.spinStart - 0.03 - 1e-9, `${what}: ${e.kind} ${targetOf(e)} before the Spin`);
  // A produced move, never a bare fade: at least one move that is not just gain (early, a cut on the one after a
  // filter sweep can be all there is). The hit is the landing's
  // (none on many early landings; a move that lands bigger always hits), and the orchestra hit waits for late.
  assert.ok(plan.events.filter((e) => e.kind !== 'sfx' && !targetOf(e).endsWith('.gain')).length >= 1, `${what}: no effects`);
  if (plan.impact !== 'none') assert.ok(plan.events.some((e) => e.kind === 'synth' && e.name === 'impact'), `${what}: no impact`);
  const samples = plan.events.filter((e) => e.kind === 'sfx' && Math.abs(e.at - plan.T) <= 0.06 && e.name !== 'whoosh').map((e) => (e.kind === 'sfx' ? e.name : ''));
  if (plan.impact === 'none' || plan.impact === 'sub') assert.ok(!samples.some((n) => n === 'boom' || n === 'orchestra-hit' || n === 'horn'), `${what}: samples on a ${plan.impact} landing`);
  if (plan.phase === 'early' || plan.phase === 'mid') assert.ok(!samples.includes('orchestra-hit'), `${what}: an orchestra hit in ${plan.phase}`);
  // F18: a reset timed before the end of the sweep it undoes left the music bus high-passed, or B low-passed, for good.
  for (const [target, rest] of AT_REST) {
    const left = finalValueOf(plan.events, target, rest);
    assert.ok(Math.abs(left - rest) <= Math.max(1e-6, rest * 1e-3), `${what}: ${target} left at ${left} after the landing (gap ${plan.gapBeats} beats, pickup ${plan.hook.pickupSec.toFixed(3)} s)`);
  }
  if (!plan.a || !A) return;
  // A is silent from the end of its move (the gap, or the bridge's start) and stays silent.
  const silentAt = (plan.shape === 'S2' ? plan.exitAt : gapStartOf(plan)) + 0.03;
  assert.ok(valueAt(plan.events, 'A.gain', silentAt) <= 0.001, `${what}: A not silent after its exit (${valueAt(plan.events, 'A.gain', silentAt)})`);
  for (const e of plan.events) {
    if (targetOf(e) !== 'A.gain' || eventStart(e) <= silentAt) continue;
    assert.ok((e.kind === 'set' ? e.value : e.kind === 'ramp' ? Math.max(e.from, e.to) : 0) <= 0.001, `${what}: A re-opens after its exit`);
  }
  // A's lanes play only inside its decoded stems (less the margin), at rate 1, and stop with A.
  const tl = deckTimeline(A.analysis, A.deck, A.landedDownbeatIndex);
  const lanes: LaneCoverage | null | undefined = A.lanes;
  const rate = A.deck.rate ?? 1;
  for (const e of plan.events.filter((x): x is StemLaneEvent => x.kind === 'stemLane' && x.deck === 'A')) {
    assert.equal(rate, 1, `${what}: a lane on a resampled deck`);
    assert.ok(lanes, `${what}: a lane without A's stems`);
    assert.ok(tl.posAt(e.at) >= lanes.fromSec + STEMS.laneMarginSec - 1e-6 && tl.posAt(e.until) <= lanes.toSec - STEMS.laneMarginSec + 1e-6, `${what}: lane ${e.part} outside A's stems`);
    // Only A's drums alone may outlast it, carrying the beat through the gap up to B (plan/entrance.ts carryBeat).
    const carries = plan.layers.includes('beat') && e.part === 'drums' && e.solo != null && e.direct.every(([, v]) => v === 0);
    if (carries) assert.ok(e.until <= plan.T + 1e-9 && e.solo?.at(-1)?.[1] === 0, `${what}: A's beat runs over B's hook (${JSON.stringify({ T: plan.T, D: plan.D, gap: plan.gapBeats, pickup: plan.hook.pickupSec, exitAt: plan.exitAt, spinStart: plan.spinStart, b: plan.b, layers: plan.layers, cost: plan.cost, lanes: plan.events.filter((x) => x.kind === 'stemLane').map((x) => [x.part, x.at, x.until, x.solo != null]) })})`);
    else assert.ok(e.until <= plan.a.stopAt + 1e-9, `${what}: lane ${e.part} outlives A`);
  }
}
