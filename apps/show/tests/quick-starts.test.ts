// The quick starts (plan/starts.ts): mid-round with no song leaving (after a failed Check above all), what plays leaves
// with a move, something of the next song starts at once and its hook lands 3 to 4.5 s after the press, whatever the Pace.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { RecipeId } from '@quina/protocol';
import { dataTest } from './support/data.ts';
import { analyses, setup } from './support/harness.ts';
import { checkLanding, valueAt } from './support/landing.ts';
import { OUT } from '../relay/repertoire.ts';
import { FLOW, PHASES, STARTS, STEMS, VARIETY } from '../engine/src/config.ts';
import { hitSamples, HIT_SOUNDS, vinylSamples } from '../engine/src/audio/synth/hands.ts';
import { bestHook } from '../engine/src/plan/hooks.ts';
import { spinWindow } from '../engine/src/plan/pace.ts';
import { planTransition, summarize, type Plan, type PlanSummary } from '../engine/src/plan/planner.ts';
import { RECIPES } from '../engine/src/plan/recipes.ts';
import { START_SPECS, startBeats, startMaterial } from '../engine/src/plan/starts.ts';
import type { Effect } from '../engine/src/show/show.ts';
import type { Lines } from '../engine/src/plan/lines.ts';
import type { StemBars } from '../engine/src/plan/moves.ts';
import { seededRandom } from '../engine/src/rng.ts';

const IDS = Object.keys(START_SPECS) as (keyof typeof START_SPECS)[];
const ORDER = [PHASES.early, PHASES.mid, PHASES.late, PHASES.final];
const pressToLanding = (plan: Plan) => plan.T - plan.now;

/** A start into a real song, with its real stems' levels and sentences (one into the hook of every other song without any). */
function startInto(songId: number, { recipe = null, music = 'track', n = 0, history = [] }: { recipe?: RecipeId | null; music?: 'track' | 'song' | null; n?: number; history?: PlanSummary[] }): Plan {
  const analysis = analyses.get(songId)!;
  const file = path.join(OUT, 'stems', `${songId}.json`);
  const meta = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { bars?: StemBars; lines?: Lines }) : {};
  const hook = bestHook(analysis)!;
  const loud = (part: 'drums' | 'bass' | 'vocals') => (meta.bars?.[part]?.slice(Math.max(0, hook.downbeatIndex - 2), hook.downbeatIndex) ?? []).some((db) => db >= STEMS.teaseMinBarDb);
  const plan = planTransition({
    now: 50, A: null, phase: ORDER[n % 4], spin: spinWindow({ pace: [11, 14, 21, 30][n % 4], phase: ORDER[n % 4].name }), quickStart: { music }, rng: seededRandom(n * 97 + songId), recipeOverride: recipe, history,
    B: { songId, analysis, stems: { [hook.id]: { parts: (['drums', 'bass', 'vocals'] as const).filter(loud), groove: true } }, stemBars: meta.bars ?? null, lines: meta.lines ?? (songId % 2 ? [[hook.downbeatSec - 3.1, hook.downbeatSec + 3]] : null), preverbs: [hook.id] },
  });
  assert.ok(!('error' in plan));
  return plan;
}

test('its length: whole or half bars of the song, landing 3 to 4.5 s after the press at any tempo of a party', () => {
  for (let bpm = 70; bpm <= 180; bpm++) for (const bpb of [3, 4]) for (const wait of [STARTS.atOnceSec, STARTS.leaveSec.stop]) {
    const beats = startBeats({ beat: 60 / bpm, bpb }, wait);
    const D = wait + (beats * 60) / bpm;
    if (bpb === 4) assert.equal(beats % 2, 0);
    assert.ok(D >= 2.95 && D <= 4.6, `${bpm} BPM: ${D.toFixed(2)} s`);
  }
});

test('what a song offers: its own bars, its drums, and only singing that runs into the hook from the start of a sentence', () => {
  const gB = { bar: 2, beat: 0.5, bpb: 4 } as Parameters<typeof startMaterial>[0]['gB'];
  const hook = { downbeatSec: 40, downbeatIndex: 20 };
  const bars = (drums: number, vocals: number): StemBars => ({ drums: Array(40).fill(drums), vocals: Array(40).fill(vocals), bass: Array(40).fill(-60), other: Array(40).fill(-60) });
  const of = (lines: Lines, stems: { parts: ('drums' | 'bass' | 'vocals')[]; groove?: boolean }, levels = bars(-15, -15)) => startMaterial({ gB, hook, stems, bars: levels, lines, leaveSec: 0.5 });
  const sung = of([[30, 36.9], [37, 39.8]], { parts: ['drums', 'vocals'] });
  assert.ok(sung.voiceSec != null && sung.voiceSec > 3 && sung.voiceSec < 3.2, 'a breath before «37», never the sentence before');
  assert.equal(of([[30, 38.5]], { parts: ['vocals'] }).voiceSec, null, 'it stops long before the hook');
  assert.equal(of([[20, 50]], { parts: ['vocals'] }).voiceSec, null, 'one long sentence: it would start in the middle of it');
  assert.deepEqual([sung.drums, of([], { parts: [], groove: true }).drums, of([], { parts: [] }).drums], ['own', 'groove', null]);
  assert.equal(of([], { parts: [] }, bars(-60, -60)).runSec, 0, 'silence before the hook: nothing to run in from');
});

dataTest('every type into every song that has what it needs: the hook at T, 3 to 4.6 s after the press, heard at once, the song left open', () => {
  const played: Record<string, number> = {};
  let n = 0;
  for (const songId of analyses.keys()) for (const recipe of IDS) {
    const music = (['track', 'song', null] as const)[n % 3];
    const plan = startInto(songId, { recipe, music, n: n++ });
    if (plan.recipe !== recipe) continue;
    const what = `${recipe} into ${songId}`;
    played[recipe] = (played[recipe] ?? 0) + 1;
    checkLanding(plan, null);
    assert.ok(pressToLanding(plan) >= 3 && pressToLanding(plan) <= Math.max(4.65, STARTS.leaveSec.stop + plan.hook.bar + 0.1), `${what}: lands after ${pressToLanding(plan).toFixed(2)} s`);
    assert.equal(plan.a, null);
    assert.equal(plan.leave == null, music == null, `${what}: only music that plays leaves`);
    if (music === 'song') assert.notEqual(plan.leave?.move, 'cut', `${what}: never cuts somebody singing`);
    const heardAt = plan.exitAt - plan.spinStart;
    assert.ok(heardAt <= (music == null ? STARTS.atOnceSec : STARTS.leaveSec.stop) + 1e-9, `${what}: ${heardAt} s of nothing`);
    if (RECIPES[recipe].start?.runsIn && recipe !== 'E3' && recipe !== 'E4') assert.ok(valueAt(plan.events, 'B.gain', plan.exitAt + 0.3, 0) > 0.3, `${what}: the song runs in`);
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
    if (last && plan.leave && plan.recipe === 'E1') assert.notEqual(plan.leave.move, last.move, 'the music leaves another way');
    seen.add(plan.recipe);
    // Ordinary transitions between two of them don't make it forget.
    history.push(summarize(plan), ...Array.from({ length: 6 }, () => ({ recipe: 'R1', family: 'cut', exit: null, songId: 0, hookId: '' })));
  }
  assert.equal(seen.size, IDS.length);
  assert.ok(repeats <= 9, `${repeats} of 300 repeated the one before`);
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
    assert.ok(pressToLanding(plan) < 4.65);
    assert.deepEqual([fromHoldMusic, plan.leave != null, drum.fakeOut], [move, move, null]);
    h.advance(plan.T - h.env.now() + 3);
    const landed: { songId: number } | null = h.show.current;
    assert.equal(landed!.songId, plan.b.songId, 'it lands');
  }
});

test('the sounds of the room: loud, no DC, over by their end', () => {
  for (const x of [...HIT_SOUNDS.map((s) => hitSamples(s, 48000)), vinylSamples(48000)]) {
    assert.ok(x.every(Number.isFinite));
    assert.ok(Math.abs(Math.max(...x.map(Math.abs)) - 1) < 1e-6);
    assert.ok(Math.abs(x.reduce((a, b) => a + b, 0) / x.length) < 0.01);
  }
  for (const s of HIT_SOUNDS) assert.ok(Math.abs(hitSamples(s, 48000).at(-1)!) < 0.02, s);
});
