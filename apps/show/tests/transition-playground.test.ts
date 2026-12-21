// The transition playground (engine/src/transitions/): its press and its plan are the show machine's own, for the same
// pair, Pace, Phase and draw; its list is every transition the engine draws; and it says why one can't play.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PHASE_NAMES, firstPlaySec } from '@quina/protocol';
import { NO_CAPS, RECIPES, type Caps } from '../engine/src/plan/recipes.ts';
import { planTransition, transitionCaps, type Plan } from '../engine/src/plan/planner.ts';
import { PHASES } from '../engine/src/config.ts';
import { previewStart, pressAfterLanding, tryRequest, type Decoded } from '../engine/src/transitions/trial.ts';
import { RARE_SHARE, TYPES, TYPE_IDS, chances, isTypeId, needsOf, planWords, shareByPhase, typeTags, whyFellBack, whyImpossible, type PairFacts } from '../engine/src/transitions/types.ts';
import { noteErrors, noteInput, noteLine, parseNotes, replayOf, type NoteInput } from '../engine/src/transitions/notes.ts';
import { LAYERING, MOVES, VARIETY } from '../engine/src/config.ts';
import { startRelay } from './support/relay.ts';
import { landingOf, withLanding } from '../engine/src/audition/review.ts';
import type { AuditionAnalysis } from '../engine/src/audition/song-data.ts';
import type { ShowPlan } from '../engine/src/show/show.ts';
import { HAS_DATA } from './support/data.ts';
import { analyses, setup, songs } from './support/harness.ts';

const skip = !HAS_DATA && 'no prepared songs here';
const NOTHING: Decoded = { stems: () => null, signatures: () => [], blend: () => null };

test('the press and the plan are the show machine’s, for the same pair, Pace, Phase and draw', { skip }, () => {
  let compared = 0;
  for (const [k, phase] of PHASE_NAMES.entries()) {
    for (const pace of [11, 14]) {
      const [a, b] = [songs[(k * 7 + pace) % songs.length].id, songs[(k * 13 + pace + 5) % songs.length].id];
      if (a === b) continue;
      const h = setup({ seed: k * 10 + pace, fixedQueue: [a, b, ...songs.map((s) => s.id).filter((id) => id !== a && id !== b)], settings: { pace, paceLocked: true, autoAdvance: true } });
      h.show.phaseName = () => phase;
      h.send('unlock');
      h.send('next');
      h.until(() => h.show.current?.songId === a && h.show.status === 'playing');
      const cur = h.show.current;
      const landedAt = h.show.landings.at(-1)?.T ?? NaN;
      const autoAt = h.show.timers.autoAt;
      const analysis = analyses.get(a);
      const hook = analysis?.hooks.find((x) => x.id === cur?.hookId);
      if (!cur || !analysis || !hook || autoAt == null) continue;
      // A song's first play in the Game has the longer slot (D174), as every song of a first round.
      const slot = firstPlaySec(pace);
      const press = pressAfterLanding(analysis, hook, { pace: slot, phase });
      assert.ok(Math.abs(landedAt + press - autoAt) < 1e-3, `${a} → ${b}, ${phase} ${pace}: ${press.toFixed(3)} against ${(autoAt - landedAt).toFixed(3)}`);
      const history = [...h.show.history];
      const out = h.until(() => h.show.transition != null);
      const theirs = out.flatMap((e) => (e.type === 'startTransition' ? [e.plan] : []))[0] as ShowPlan;
      const bAnalysis = analyses.get(b);
      const bHook = bAnalysis?.hooks.find((x) => x.id === theirs.hook.id);
      assert.ok(bAnalysis && bHook);
      const ours = planTransition(tryRequest({ id: a, analysis, hook }, { id: b, analysis: bAnalysis, hook: bHook }, { asked: null, phase, pace: slot, seed: theirs.seed, history }, { startCtx: cur.startCtx, offset: cur.offset }, theirs.now, NOTHING));
      assert.ok(!('error' in ours));
      assert.deepEqual([ours.recipe, ours.T, ours.b.startCtx, ours.landing, ours.impact, ours.events.length], [theirs.recipe, theirs.T, theirs.b.startCtx, theirs.landing, theirs.impact, theirs.events.length]);
      compared++;
    }
  }
  assert.ok(compared >= 6, `${compared} pairs compared`);
});

test('start on the real mix, earlier vocal layer, or one second before the drum', () => {
  const plan = { spinStart: 5, T: 14, exitAt: 12, a: { exitStart: 11 }, b: { startCtx: 13 }, events: [] } as unknown as Plan;
  assert.equal(previewStart(plan, 'short'), 10.4);
  assert.equal(previewStart(plan, 'short', true), 12.4);
  assert.equal(previewStart(plan, 'drum'), 4);
  assert.equal(previewStart(plan, 'whole'), 0);
  assert.equal(previewStart({ ...plan, events: [{ kind: 'stems', deck: 'B', at: 9, until: 11, parts: {} }] }, 'short'), 8.4);
});

test('the list is every transition the engine can draw', () => {
  assert.deepEqual([...TYPE_IDS].sort(), Object.values(RECIPES).filter((r) => r.implemented && r.shape !== 'S0').map((r) => r.id).sort());
  for (const phase of Object.values(PHASES)) for (const id of Object.keys(phase.weights)) assert.ok(isTypeId(id), id);
  assert.ok(!isTypeId('FADE') && !isTypeId(null));
});

const ALL: Caps = { blend: true, aLanes: { from: 0, to: 100, parts: ['drums', 'bass', 'vocals', 'other'] }, chop: { from: 'stem', offset: 0 }, blendVocals: true };
const facts = (over: Partial<PairFacts> = {}): PairFacts => ({ caps: ALL, aBpm: 120, bBpm: 118, pair: 'tight', aParts: true, bParts: true, blendError: null, ...over });

test('a type that can’t play says why, in words', () => {
  for (const id of TYPE_IDS) assert.equal(whyImpossible(id, facts()), null, id);
  const none = { caps: NO_CAPS, pair: 'none' as const, bBpm: 80 };
  assert.match(whyImpossible('R8', facts(none)) ?? '', /A is at 120, B at 80 \(50%; the most is 8%\)/);
  assert.match(whyImpossible('R8', facts({ caps: { ...ALL, blend: false }, bParts: false })) ?? '', /B’s drums, bass and voice aren’t separated/);
  assert.match(whyImpossible('D10', facts({ caps: { ...ALL, blend: false }, blendError: "song 12 at 101.27 BPM can't reach 118.94 BPM" })) ?? '', /^Just before its hook, B isn’t within 8%/);
  assert.match(whyImpossible('D8', facts({ caps: { ...ALL, aLanes: null }, aParts: false })) ?? '', /^A’s drums, bass and voice/);
  assert.match(whyImpossible('D16', facts({ caps: { ...ALL, blendVocals: false }, pair: 'direct', bBpm: 112 })) ?? '', /within 4% \(here 7%\)/);
  assert.match(whyImpossible('D16', facts({ caps: { ...ALL, blendVocals: false } })) ?? '', /keys don’t agree/);
  assert.match(whyImpossible('D11', facts({ caps: { ...ALL, chop: null } })) ?? '', /doesn’t sing right on its hook/);
  assert.equal(whyImpossible('R1', facts(none)), null, 'a cut needs nothing');
});

test('a fallback names both and the reason; the asked one, or the show’s pick, needs none', () => {
  const plan = { recipe: 'R7' as const, recipeName: 'Build & land', a: { songId: 1, stopAt: 1, exitStart: 1 }, window: { dMin: 3, dTarget: 7, dMax: 11 } };
  assert.equal(whyFellBack('R7', plan, facts()), null);
  assert.equal(whyFellBack(null, plan, facts()), null);
  assert.match(whyFellBack('D11', plan, facts({ caps: { ...ALL, chop: null } })) ?? '', /^«Vocal-chop build» can’t play here\. B doesn’t sing.*The show plays «Build & land» instead\.$/);
  assert.match(whyFellBack('D8', plan, facts()) ?? '', /None of A’s bars in reach/);
  assert.match(whyFellBack('D15', plan, facts()) ?? '', /A isn’t singing/);
  assert.match(whyFellBack('R1', { ...plan, a: null }, facts()) ?? '', /A ended before the Spin/);
});

test('the chances are the Phase’s weights over what the pair can play', () => {
  const all = chances(PHASES.mid, ALL);
  assert.ok(Math.abs([...all.values()].reduce((x, y) => x + y, 0) - 1) < 1e-9);
  assert.equal(all.get('R10'), 0, 'the power-down waits for the final Phase');
  const few = chances(PHASES.mid, NO_CAPS);
  assert.equal(few.get('R8'), 0);
  assert.ok((few.get('R7') ?? 0) > (all.get('R7') ?? 0));
});

test('a candidate nobody approved plays as it would be derived: its bars, its pickup, and what the plan says of it', { skip }, () => {
  const a = songs.map((s) => analyses.get(s.id)).find((x) => x?.tempo.isStable && x.tempo.beatsPerBar === 4 && x.downbeats.length > 40) as unknown as AuditionAnalysis;
  const beats = a.downbeatBeatIndex ?? [];
  const tried = withLanding(a, { beat: beats[20] + 1, pickupBeats: 1 });
  assert.equal(tried.hook.downbeatSec, a.beats[beats[20] + 1]);
  assert.equal(tried.analysis.downbeats[tried.hook.downbeatIndex], tried.hook.downbeatSec);
  assert.ok(Math.abs(tried.hook.pickupSec - (tried.hook.barSecLocal ?? 0) / 4) < 1e-9);
  // The hook it has is that hook, with what the prep measured.
  const own = a.hooks.find((h) => h.valid && (h.pickupBeats ?? 0) === 0);
  if (own) {
    const same = withLanding(a, landingOf(a, {}, { id: 'x', downbeatSec: own.downbeatSec, suggestedTag: 'best' }));
    assert.deepEqual([same.analysis, same.hook], [a, own]);
  }
  const b = { id: a.songId, analysis: tried.analysis, hook: tried.hook };
  const first = songs.map((s) => analyses.get(s.id)).find((x) => x && x.songId !== a.songId && x.hooks.some((h) => h.valid && h.downbeatSec < x.source.durationSec - 60));
  const hook = first?.hooks.find((h) => h.valid && h.downbeatSec < first.source.durationSec - 60);
  assert.ok(first && hook);
  const out = { id: first.songId, analysis: first, hook };
  const overlap = (auditionVoice: boolean) => tryRequest(out, { ...b, auditionVoice, hook: { ...b.hook, voiceSec: 1 } },
    { asked: 'R1', phase: 'mid', pace: 14, seed: 3, history: [] }, { startCtx: 0, offset: hook.downbeatSec }, 8, NOTHING);
  assert.equal(overlap(false).force, undefined, 'a prepared cue does not force the voice');
  assert.equal(overlap(true).force?.ghostVoice, true);
  const request = tryRequest(out, b, { asked: 'R1', phase: 'mid', pace: 14, seed: 3, history: [] }, { startCtx: 0, offset: hook.downbeatSec }, 8, NOTHING);
  const plan = planTransition(request);
  assert.ok(!('error' in plan));
  assert.equal(plan.hook.id, tried.hook.id);
  assert.ok(Math.abs(plan.b.offset + (plan.T - plan.b.startCtx) - tried.hook.downbeatSec) < 1e-6, 'its hook sounds at the landing');
  assert.deepEqual(planWords(plan).map((w) => w.label).slice(0, 2), ['The Spin', 'It lands']);
  assert.equal(transitionCaps(request.A, request.B, tried.hook, null).caps.blend, false);
});

// ------------------------------------------------------------------------------------------ what each type is for
test('each type’s pills come from the engine’s own data; only the feel is written by hand, beside its recipe', () => {
  for (const t of TYPES) assert.ok(t.feel.length > 2 && t.feel.length < 40, `${t.id} feel «${t.feel}»`);
  const texts = (id: Parameters<typeof typeTags>[0]) => typeTags(id).map((x) => x.text);
  assert.deepEqual(texts('R1'), [], 'a cut needs nothing and is never held back');
  assert.ok(texts('R8').includes(`tempos ±${LAYERING.maxStretch * 100}%`));
  assert.ok(texts('D16').includes(`tempos ±${LAYERING.tightStretch * 100}%, keys agree`) && !texts('D16').includes(`tempos ±${LAYERING.maxStretch * 100}%`), 'the stricter tempo only');
  assert.deepEqual(needsOf('D10').aParts, ['drums']);
  assert.deepEqual(needsOf('D8').aParts, ['drums', 'bass', 'vocals', 'other']);
  assert.ok(needsOf('D11').chop && needsOf('D19').chop && !needsOf('R7').chop);
  assert.ok(texts('D6').includes(`1 in ${MOVES.fake.cooldown + 1} at most`) && texts('D6').includes('theatrical'));
  assert.ok(texts('D6').includes(`a ${MOVES.fake.minBridgeBars}-bar build`));
  for (const id of TYPE_IDS) {
    const opens = Object.values(VARIETY.openers).some((o) => (o[id] ?? 0) > 0);
    assert.equal(texts(id).includes('opens a round'), opens, id);
    const shares = Object.values(shareByPhase(id)).filter((x) => x > 0);
    assert.ok(shares.length > 0, `${id} is drawn in some Phase`);
    assert.equal(texts(id).includes('rare'), Math.max(...shares) < RARE_SHARE, id);
  }
  assert.equal(shareByPhase('R10').early, 0, 'the power-down waits for the final Phase');
});

// ------------------------------------------------------------------------------------------ the notes
const SONG = (id: number, beat: number) => ({ id, title: `Song ${id}`, artist: 'Someone', hook: { sec: 61.25, beat, pickupBeats: 0.5, is: 'candidate 2' } });
const HISTORY = [{ recipe: 'R7', family: 'build', exit: 'echo', songId: 9, hookId: '9-best-0', move: 'echo', landing: 'dry', impact: 'sub', riser: 'tone', bridge: 'roll', bridgeBars: 2, bars: null, gapBeats: 0.5 }];
const input = (over: Partial<NoteInput> = {}): NoteInput => ({
  ...noteInput({
    verdict: 'bad', comment: '  B lands a beat late  ', a: SONG(4, 120), b: SONG(7, 88),
    take: { asked: 'D11', phase: 'late', pace: 22, lead: 'whole', ticks: false, seed: 4_000_000_000, history: HISTORY },
    askedName: 'Vocal-chop build', played: { type: 'R7', name: 'Build & land', whyNotAsked: '«Vocal-chop build» can’t play here.', words: [{ label: 'The Spin', value: '7.0 s' }] },
  }),
  ...over,
});

test('a note holds all it takes to play its try again, through the file and back', () => {
  const line = noteLine(input(), { at: '2026-12-18T12:00:00.000Z', repertoire: '2026', code: 'e90d7717' });
  assert.equal(line.comment, 'B lands a beat late');
  const [back] = parseNotes(`${JSON.stringify(line)}\n{ broken\n`);
  assert.deepEqual(back, line, 'a broken line is left out');
  assert.deepEqual(replayOf(back), {
    a: 4, b: 7, aHook: { beat: 120, pickupBeats: 0.5 }, bHook: { beat: 88, pickupBeats: 0.5 }, asked: 'D11', phase: 'late', pace: 22, lead: 'whole', ticks: false, seed: 4_000_000_000, history: HISTORY,
  });
  assert.deepEqual(noteErrors(input()), []);
  assert.deepEqual(Object.keys(line).slice(0, 5), ['at', 'repertoire', 'code', 'verdict', 'comment'], 'each line reads the same, its when and verdict first');
});

test('a cued overlap replays through both versions of the Mac note store', () => {
  const note = input();
  note.b.hook.voiceSec = 58.345;
  note.b.hook.is = 'from the review, voice at 58.345 s';
  const saved = noteLine(note, { at: '2026-12-18T12:00:00.000Z', repertoire: '2026', code: null });
  assert.equal(saved.b.hook.voiceSec, 58.345);
  delete saved.b.hook.voiceSec;
  assert.equal(replayOf(saved).bHook.voiceSec, 58.345);
});

test('the relay appends a note as one line, and refuses a bad one', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-notes-'));
  const file = path.join(root, 'data/repertoires/default/transition-notes.jsonl');
  const relay = await startRelay([], { QUINA_ROOT: root });
  const url = `${relay.ws.replace('ws:', 'http:').replace(/\/ws$/, '')}/api/transition-notes`;
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  try {
    assert.deepEqual(await (await fetch(url)).json(), [], 'no file: no notes');
    const saved = await post(input());
    assert.equal(saved.status, 200);
    const { note } = (await saved.json()) as { note: { at: string; repertoire: string; seed: number } };
    assert.equal(note.repertoire, 'default');
    assert.ok(!Number.isNaN(Date.parse(note.at)));
    await post(input({ verdict: 'good', comment: '' }));
    const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
    assert.equal(lines.length, 2);
    assert.deepEqual(noteErrors(JSON.parse(lines[0])), []);
    const listed = (await (await fetch(url)).json()) as { verdict: string }[];
    assert.deepEqual(listed.map((n) => n.verdict), ['good', 'bad'], 'newest first');
    for (const bad of ['{ not json', { ...input(), verdict: 'meh' }, { ...input(), seed: -1 }, { ...input(), a: { id: 4 } }, { ...input(), comment: 'x'.repeat(5000) }, [], null]) {
      const refused = await post(bad);
      assert.equal(refused.status, 400, JSON.stringify(bad).slice(0, 40));
      assert.ok(((await refused.json()) as { errors: string[] }).errors.length > 0);
    }
    assert.equal(fs.readFileSync(file, 'utf8').trimEnd().split('\n').length, 2, 'nothing refused was written');
  } finally {
    await relay.stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('drum start and B-only mode survive a note through the existing review store', () => {
  const request = noteInput({
    verdict: 'good', comment: '', a: SONG(4, 120), b: SONG(7, 88),
    take: { asked: 'R1', phase: 'mid', pace: 14, lead: 'drum', solo: true, ticks: true, seed: 1, history: [] },
    askedName: 'Slam cut', played: { type: 'R1', name: 'Slam cut', whyNotAsked: null, words: [] },
  });
  assert.deepEqual(noteErrors(request), []);
  const saved = noteLine(request, { at: '2026-12-18T12:00:00.000Z', repertoire: '2026', code: null });
  assert.equal(replayOf(saved).solo, true);
  assert.equal(replayOf(saved).lead, 'drum');
});
