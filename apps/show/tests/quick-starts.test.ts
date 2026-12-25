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
import { hitSamples, HIT_SOUNDS, vinylSamples } from '../engine/src/audio/synth/hands.ts';
import { bestHook } from '../engine/src/plan/hooks.ts';
import { spinWindow } from '../engine/src/plan/pace.ts';
import { planTransition, summarize, type Plan, type PlanSummary } from '../engine/src/plan/planner.ts';
import { RECIPES } from '../engine/src/plan/recipes.ts';
import { START_SPECS, speedingUp, startBeats, startMaterial } from '../engine/src/plan/starts.ts';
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
    B: { songId, analysis, stems: { [hook.id]: { parts: (['drums', 'bass', 'vocals'] as const).filter(loud), groove: true, breaths: songId % 2 ? [3.1] : [] } }, stemBars: meta.bars ?? null, preverbs: [hook.id] },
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

test('what a song offers: its own bars, and its drums', () => {
  const gB = { bar: 2, beat: 0.5, bpb: 4 } as Parameters<typeof startMaterial>[0]['gB'];
  const hook = { downbeatSec: 40, downbeatIndex: 20 };
  const bars = (drums: number, vocals: number): StemBars => ({ drums: Array(40).fill(drums), vocals: Array(40).fill(vocals), bass: Array(40).fill(-60), other: Array(40).fill(-60) });
  const of = (stems: { parts: ('drums' | 'bass' | 'vocals')[]; groove?: boolean }, levels = bars(-15, -15)) => startMaterial({ gB, hook, stems, bars: levels, music: true });
  assert.deepEqual([of({ parts: ['drums'] }).drums, of({ parts: [], groove: true }).drums, of({ parts: [] }).drums], ['own', 'groove', null]);
  assert.equal(of({ parts: [] }, bars(-60, -60)).runSec, 0, 'silence before the hook: nothing to run in from');
});

test('a singer’s breaths: at a sentence’s start, with the word whole, and never with a hole on the way to the hook', () => {
  const sr = 8000;
  // Sung from 1 s to the hook at 10 s, but for the quiets given.
  const voice = (...quiets: [number, number][]) => arrayFrames([Float32Array.from({ length: 11 * sr }, (_, i) => (i / sr < 1 || quiets.some(([a, b]) => i / sr >= a && i / sr < b) ? 0.001 : 0.5) * Math.sin(i))]);
  const near = (list: number[], want: number[]) => {
    assert.equal(list.length, want.length, JSON.stringify(list));
    list.forEach((x, k) => assert.ok(x >= want[k] && x < want[k] + 0.1, `${x} for a word at ${want[k]}`));
  };
  near(breathsBefore(voice([6.8, 7], [8.8, 8.9]), sr, 0, 10, null), [1.1, 3]);
  near(breathsBefore(voice([6.8, 7], [8.8, 8.9]), sr, 0, 10, [[4, 6.9], [7.1, 12]]), [3]);
  near(breathsBefore(voice([6, 6.2], [7, 7.8]), sr, 0, 10, null), [2.2]);
  assert.deepEqual(breathsBefore(voice(), sr, 0, 10, null), [], 'no breath, nowhere to start');
});

test('the crowd’s claps come faster and faster and end on the hook', () => {
  const at = speedingUp(10, 14.6, 0.52, 0.1);
  const gaps = [...at.slice(1), 14.6].map((t, k) => t - at[k]);
  assert.equal(at[0], 10);
  gaps.slice(1).forEach((g, k) => assert.ok(g < gaps[k], 'never slower'));
  assert.ok(gaps[0] > 0.45 && gaps[0] < 0.6 && gaps.at(-1)! < 0.13 && gaps.at(-1)! > 0.07);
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
    assert.ok(pressToLanding(plan) >= 3 && pressToLanding(plan) <= Math.max(5.1, 0.6 + plan.hook.bar), `${what}: lands after ${pressToLanding(plan).toFixed(2)} s`);
    assert.equal(plan.a, null);
    const spec = START_SPECS[recipe];
    assert.deepEqual(plan.leave && [plan.leave.move, plan.leave.sec], music ? [spec.leave.move, spec.leave.sec] : null, `${what}: only music that plays leaves, its own way`);
    assert.ok(Math.abs(plan.exitAt - plan.spinStart - (music ? spec.leave.heardSec : STARTS.atOnceSec)) < 1e-9, `${what}: heard late`);
    assert.equal(plan.impact === 'none', spec.landing.impact === 'none', `${what}: it lands its own way`);
    assert.ok(plan.b.startCtx >= plan.exitAt - 0.05, `${what}: the song starts before it is heard`);
  }
  for (const id of IDS) assert.ok((played[id] ?? 0) >= 5, `${id} played ${played[id] ?? 0} times`);
});

dataTest('drawn by Phase away from the last ones, however far back, and never with a song leaving or in a build', () => {
  const ids = [...analyses.keys()];
  const history: PlanSummary[] = [];
  let repeats = 0;
  let alike = 0;
  const seen = new Set<string>();
  for (let n = 0; n < 300; n++) {
    const plan = startInto(ids[n % ids.length], { n, history });
    assert.ok(plan.recipe in VARIETY.starts[plan.phase], plan.recipe);
    const last = history.findLast((h) => h.start);
    if (last?.recipe === plan.recipe) repeats++;
    if (last && RECIPES[last.recipe as RecipeId].start!.mood === RECIPES[plan.recipe].start!.mood) alike++;
    seen.add(plan.recipe);
    // Ordinary transitions between two of them don't make it forget.
    history.push(summarize(plan), ...Array.from({ length: 6 }, () => ({ recipe: 'R1', family: 'cut', exit: null, songId: 0, hookId: '' })));
  }
  assert.equal(seen.size, IDS.length);
  assert.equal(repeats, 0, 'never the same twice running');
  assert.ok(alike <= 30, `${alike} of 300 of the same mood as the one before`);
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
    assert.ok(pressToLanding(plan) < 5.1);
    assert.deepEqual([fromHoldMusic, plan.leave != null, drum.fakeOut], [move, move, null]);
    h.advance(plan.T - h.env.now() + 3);
    const landed: { songId: number } | null = h.show.current;
    assert.equal(landed!.songId, plan.b.songId, 'it lands');
  }
});

test('no two starts leave the same way for as long, feel the same or last the same', () => {
  const shapes = IDS.map((id) => START_SPECS[id]);
  assert.equal(new Set(shapes.map((s) => `${s.leave.move} ${s.leave.sec} ${s.landing.impact} ${s.landing.crash ?? 0}`)).size, shapes.length);
  assert.equal(new Set(shapes.map((s) => s.targetSec)).size, shapes.length);
});

test('the sounds of the room: loud, no DC, over by their end', () => {
  for (const x of [...HIT_SOUNDS.map((s) => hitSamples(s, 48000)), vinylSamples(48000)]) {
    assert.ok(x.every(Number.isFinite));
    assert.ok(Math.abs(Math.max(...x.map(Math.abs)) - 1) < 1e-6);
    assert.ok(Math.abs(x.reduce((a, b) => a + b, 0) / x.length) < 0.01);
  }
  for (const s of HIT_SOUNDS) assert.ok(Math.abs(hitSamples(s, 48000).at(-1)!) < 0.02, s);
});
