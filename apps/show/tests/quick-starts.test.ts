// The quick starts (plan/starts.ts): mid-round with no song leaving (after a failed Check above all), what plays leaves
// with a move, the start is heard at once and the next song's hook lands 3 to 5 s after the press, whatever the Pace.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { RecipeId } from '@quina/protocol';
import { dataTest } from './support/data.ts';
import { analyses, setup } from './support/harness.ts';
import { checkLanding } from './support/landing.ts';
import { OUT } from '../relay/repertoire.ts';
import { FLOW, PHASES, STARTS, STEMS, VARIETY } from '../engine/src/config.ts';
import { bestHook } from '../engine/src/plan/hooks.ts';
import { spinWindow } from '../engine/src/plan/pace.ts';
import { planTransition, summarize, type Plan, type PlanSummary } from '../engine/src/plan/planner.ts';
import { RECIPES } from '../engine/src/plan/recipes.ts';
import { START_SPECS, startBeats, tickLevel } from '../engine/src/plan/starts.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { breathsBefore } from '../engine/src/audio/breaths.ts';
import { arrayFrames } from '../engine/src/frames.ts';
import type { StemBars } from '../engine/src/plan/moves.ts';
import { seededRandom } from '../engine/src/rng.ts';

const IDS = Object.keys(START_SPECS) as (keyof typeof START_SPECS)[];
const ORDER = [PHASES.early, PHASES.mid, PHASES.late, PHASES.final];
const pressToLanding = (plan: Plan) => plan.T - plan.now;

/** A start into a real song, with its real stems' levels and sentences . */
function startInto(songId: number, { recipe = null, music = true, n = 0, history = [] }: { recipe?: RecipeId | null; music?: boolean; n?: number; history?: PlanSummary[] }): Plan {
  const analysis = analyses.get(songId)!;
  const file = path.join(OUT, 'stems', `${songId}.json`);
  const meta = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { bars?: StemBars }) : {};
  const hook = bestHook(analysis)!;
  const loud = (part: 'drums' | 'bass' | 'vocals') => (meta.bars?.[part]?.slice(Math.max(0, hook.downbeatIndex - 2), hook.downbeatIndex) ?? []).some((db) => db >= STEMS.teaseMinBarDb);
  const plan = planTransition({
    now: 50, A: null, phase: ORDER[n % 4], spin: spinWindow({ pace: [11, 14, 21, 30][n % 4], phase: ORDER[n % 4].name }), quickStart: { music }, rng: seededRandom(n * 97 + songId), recipeOverride: recipe, history,
    B: { songId, analysis, stems: { [hook.id]: { parts: (['drums', 'bass', 'vocals'] as const).filter(loud), groove: songId % 3 !== 0, breaths: songId % 2 ? [{ sec: 2 + (songId % 4), sentence: true }] : [] } }, stemBars: meta.bars ?? null, preverbs: [hook.id] },
  });
  assert.ok(!('error' in plan));
  return plan;
}

test('on the beat, its length is whole or half bars of the song, near what it aims for, 3 to 5 s at any tempo of a party', () => {
  for (let bpm = 70; bpm <= 180; bpm++) for (const bpb of [3, 4]) for (const target of [3.5, 4.3]) {
    const beats = startBeats({ beat: 60 / bpm, bpb }, 0.45, target);
    const D = 0.45 + (beats * 60) / bpm;
    if (bpb === 4) assert.equal(beats % 2, 0);
    assert.ok(D >= STARTS.minSec - 0.05 && D <= STARTS.maxSec, `${bpm} BPM: ${D.toFixed(2)} s`);
    assert.ok(Math.abs(D - target) < 1.25, `${bpm} BPM: ${D.toFixed(2)} s for ${target}`);
  }
});

test('a singer’s breaths: at a sentence’s start, with the word whole, and never with a hole on the way to the hook', () => {
  const sr = 8000;
  // Sung from 1 s to the hook at 10 s, but for the quiets given.
  const voice = (...quiets: [number, number][]) => arrayFrames([Float32Array.from({ length: 11 * sr }, (_, i) => (i / sr < 1 || quiets.some(([a, b]) => i / sr >= a && i / sr < b) ? 0.001 : 0.5) * Math.sin(i))]);
  const breaths = (quiets: [number, number][], lines: [number, number][] | null = null) => breathsBefore(voice(...quiets), sr, 0, 10, lines);
  const near = (list: ReturnType<typeof breaths>, want: [number, boolean][]) => {
    assert.equal(list.length, want.length, JSON.stringify(list));
    list.forEach((x, k) => assert.ok(x.sec >= want[k][0] && x.sec < want[k][0] + 0.1 && x.sentence === want[k][1], `${JSON.stringify(x)} for ${want[k]}`));
  };
  near(breaths([[6.8, 7], [8.8, 8.9]], [[4, 6.9], [7.1, 12]]), [[1.1, false], [3, true]]);
  near(breaths([[6, 6.2], [7, 7.8]]), [[2.2, false]]);
  assert.deepEqual(breaths([]), [], 'no breath, nowhere to start');
  assert.deepEqual(breathsBefore(voice([6.8, 7]), sr, 0, 10, null, 0.05), [], 'too faint to be alone');
});

test('the voice alone: a stop as long as the line needs, a sentence over any other breath, never a Spin under 3 s', () => {
  const gB = { bar: 2, beat: 0.5, bpb: 4 } as Parameters<typeof startBeats>[0] & { bar: number };
  const timing = (music: boolean, ...breaths: [number, boolean][]) => START_SPECS.E4.timing({ gB, music, groove: true, hookSec: 60, breaths: breaths.map(([sec, sentence]) => ({ sec, sentence })) });
  assert.deepEqual(timing(true, [3, true]), { leaveSec: 0.95, heardSec: 0.95, spanSec: 3 });
  assert.equal(timing(true, [1.8, true])?.leaveSec, 1.2, 'a short line waits for a longer stop');
  assert.equal(timing(true, [4.6, true])?.leaveSec, 0.5, 'a long one for a shorter one');
  assert.equal(timing(true, [3.2, false], [2.2, true])?.spanSec, 2.2);
  assert.equal(timing(true, [1.2, true], [5.4, true]), null);
  assert.equal(timing(false, [1.8, true]), null, 'nothing plays to stop');
});

dataTest('every type into every song that has what it needs: the hook at T, 3 to 5 s after the press, heard as the music leaves, the song left open', () => {
  const played: Record<string, number> = {};
  let n = 0;
  for (const songId of analyses.keys()) for (const recipe of IDS) {
    const music = n % 3 !== 0;
    const plan = startInto(songId, { recipe, music, n: n++ });
    if (plan.recipe !== recipe) continue;
    const what = `${recipe} into ${songId}`;
    played[recipe] = (played[recipe] ?? 0) + 1;
    checkLanding(plan, null);
    assert.ok(pressToLanding(plan) >= 3 && pressToLanding(plan) <= Math.max(5.6, 0.6 + plan.hook.bar), `${what}: lands after ${pressToLanding(plan).toFixed(2)} s`);
    assert.equal(plan.a, null);
    const timing = START_SPECS[recipe].timing({ gB: { bar: plan.hook.bar, beat: plan.hook.beat, bpb: analyses.get(songId)!.tempo.beatsPerBar || 4 } as never, music, groove: songId % 3 !== 0, hookSec: plan.hook.downbeatSec, breaths: [{ sec: 2 + (songId % 4), sentence: true }] })!;
    assert.deepEqual(plan.leave, music ? { at: plan.spinStart, sec: timing.leaveSec } : null, `${what}: only music that plays is stopped`);
    assert.ok(Math.abs(plan.exitAt - plan.spinStart - timing.heardSec) < 1e-9 && timing.heardSec <= timing.leaveSec, `${what}: a hole after the stop`);
    assert.ok(recipe !== 'E2' || plan.layers.includes('groove') || plan.hook.downbeatSec < 5, `${what}: no groove`);
    assert.ok(tickLevel(recipe) < 1 && tickLevel('R7') === 1);
    assert.ok(plan.b.startCtx >= plan.exitAt - 0.05, `${what}: the song starts before it is heard`);
  }
  for (const id of IDS) assert.ok((played[id] ?? 0) >= 5, `${id} played ${played[id] ?? 0} times`);
});

dataTest('drawn by Phase away from the last ones, however far back, and never with a song leaving or in a build', () => {
  const ids = [...analyses.keys()];
  const history: PlanSummary[] = [];
  let repeats = 0;
  const seen = new Set<string>();
  for (let n = 0; n < 300; n++) {
    const plan = startInto(ids[n % ids.length], { n, history });
    assert.ok(plan.recipe in VARIETY.starts[plan.phase], plan.recipe);
    const last = history.findLast((h) => h.start);
    if (last?.recipe === plan.recipe) repeats++;
    seen.add(plan.recipe);
    if (n % 5 === 0) history.push(summarize(plan), summarize(plan)); // three in a row leave no song without one
    // Ordinary transitions between two of them don't make it forget.
    history.push(summarize(plan), ...Array.from({ length: 6 }, () => ({ recipe: 'R1', family: 'cut', exit: null, songId: 0, hookId: '' })));
  }
  assert.equal(seen.size, IDS.length);
  assert.ok(repeats < 200, `${repeats} of 300 repeated the one before: a song with a voice into its hook takes turns`);
  for (const p of ORDER) for (const id of IDS) assert.ok(!p.weights[id] && !(id in VARIETY.openers[p.name]));
});

type EffectOf<T extends Effect['type']> = Extract<Effect, { type: T }>;
const started = (out: readonly Effect[]) => out.find((e): e is EffectOf<'startTransition'> => e.type === 'startTransition');

dataTest('in the show: a round’s first song keeps its long build, every later one with no song leaving is quick, at the slowest Pace too', () => {
  const h = setup({ shuffled: false, seed: 5, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('setPace', { pace: 30 });
  h.send('roundIntro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  const first = started(h.send('next'))!;
  assert.ok(!RECIPES[first.plan.recipe].start && first.plan.D > STARTS.maxSec && first.plan.leave === null, 'the round’s first song');
  h.advance(first.plan.T - h.env.now() + 3);
  // A fail song, Pausa's music, the winner's song, nothing at all: the same, whatever plays.
  for (const [holdMusic, bed, move] of [[true, null, true], [false, 'pausa', true], [false, 'winningSong', true], [false, null, false]] as const) {
    h.show.current = null;
    h.show.holdMusic = holdMusic;
    h.show.bed = bed;
    const { plan, fromHoldMusic, drum } = started(h.send('next'))!;
    assert.ok(RECIPES[plan.recipe].start, `${plan.recipe} out of ${bed ?? holdMusic}`);
    assert.ok(pressToLanding(plan) < 5.6);
    assert.deepEqual([fromHoldMusic, plan.leave != null, drum.fakeOut], [move, move, null]);
    h.advance(plan.T - h.env.now() + 3);
    const landed: { songId: number } | null = h.show.current;
    assert.equal(landed!.songId, plan.b.songId, 'it lands');
  }
});
