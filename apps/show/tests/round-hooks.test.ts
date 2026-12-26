// The round's hooks (D689, engine/src/plan/round-hooks.ts): the user, 26 Dec 2026, on hooks sorted by what they do to the
// room (anthem, twist, breather), planned over the whole round, with the best kept for the song that completes a card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { projectorEvent, projectorState, replayJournal, type JournalEntry, type PhaseName, type RoundKind, type ShowEvent, type ShowState } from '@quina/protocol';
import { stemWindowFor, type IndexHook, type StemsMeta } from '../engine/src/analysis.ts';
import { FLOW } from '../engine/src/config.ts';
import { climbAt, isNoted, planRoundHooks, plannedHooks, roomType, type SongToCome } from '../engine/src/plan/round-hooks.ts';
import type { HookLanding } from '../engine/src/plan/hooks.ts';
import { dataTest } from './support/data.ts';
import { allCards, analyses, forceNewRound, setup, songs, type Harness, type SetupOptions } from './support/harness.ts';
import { AS_ALLOWED, runNight } from './support/night-run.ts';
import { CARDS_2026, plan2026, setup2026, test2026 } from './support/repertoire-2026.ts';

// ---- the plan alone -------------------------------------------------------------------------------------------------
type Note = [energy: number, known: number, kind: string, moment?: number];
/** A song's index row: its best, then alternates and reserves, 30 s apart, each with what was heard there. */
const row = (id: number, ...notes: Note[]) => ({
  durationSec: 600,
  hooks: notes.map(([energy, known, kind, moment], i): IndexHook => ({
    id: `${id}-${i}`, tag: i === 0 ? 'best' : i < 3 ? 'main' : 'secondary', valid: true, downbeatSec: 30 * (i + 1), moment: moment ?? 30 * (i + 1), kind, energy, known,
  })),
});
const ANTHEM: Note = [5, 10, 'chorus'];
const next = (songId: number, position: number, r: ReturnType<typeof row>, more: Partial<SongToCome> = {}): SongToCome => ({ songId, position, hooks: plannedHooks(r), best: false, near: false, ...more });
const plan = (songs: SongToCome[], history: HookLanding[] = [], wins = [songs.length - 1], before: SongToCome['hooks'][number] | null = null) =>
  [...planRoundHooks({ songs, history, before, wins }).values()];
const landedOn = (songId: number, ...hooks: number[]): HookLanding[] => hooks.map((h) => ({ songId, hookId: `${songId}-${h}` }));

test('the room types: an anthem is known at once at full energy, a breather is bare, a twist is the rest', () => {
  assert.deepEqual([[5, 10], [4, 8], [5, 7], [3, 10], [2, 10], [1, 3]].map(([energy, known]) => roomType({ energy, known })),
    ['anthem', 'anthem', 'twist', 'twist', 'breather', 'breather']);
});

test('a song heard again takes a moment not heard tonight: never the same chorus back while it has another', () => {
  // The first alternate is the best one's chorus again; the reserve is a verse the room knows less.
  const r = row(1, ANTHEM, [5, 10, 'chorus', 30], [4, 9, 'chant'], [4, 6, 'verse']);
  assert.deepEqual(plan([next(1, 0, r)], landedOn(1, 0)), ['1-2'], 'the chant, not the same chorus');
  assert.deepEqual(plan([next(1, 0, r)], landedOn(1, 0, 2)), ['1-3'], 'then the verse, though less known');
  assert.deepEqual(plan([next(1, 0, r)], landedOn(1, 0, 2, 3)), ['1-1'], 'all heard: its chorus, heard longest ago, on the hook not used yet');
});

test('a breather only when it is worth it: a twist as new and as well known goes first', () => {
  const r = row(1, ANTHEM, [2, 9, 'breakdown'], [3, 9, 'verse']);
  assert.deepEqual(plan([next(1, 0, r)], landedOn(1, 0)), ['1-2']);
  assert.deepEqual(plan([next(1, 0, r)], landedOn(1, 0, 2)), ['1-1'], 'and still before a moment heard tonight');
});

test('unlike its last one, and unlike the songs before and after it', () => {
  const both = row(1, ANTHEM, [5, 9, 'chorus'], [5, 9, 'riff']);
  assert.deepEqual(plan([next(1, 0, both)], landedOn(1, 0)), ['1-2'], 'its last was a chorus: the riff');
  const other = row(2, ANTHEM, [5, 9, 'riff'], [5, 9, 'chant']);
  assert.deepEqual(plan([next(1, 0, both), next(2, 1, other)], [...landedOn(1, 0), ...landedOn(2, 0)]), ['1-2', '2-2'], 'the riff, then not a riff');
});

test('never two breathers in a row, even when the way round one is a moment heard before', () => {
  const bare = (id: number) => row(id, ANTHEM, [1, 10, 'intro'], [1, 10, 'breakdown']);
  const songs = [next(1, 0, bare(1)), next(2, 1, bare(2)), next(3, 2, bare(3))];
  const types = plan(songs, [1, 2, 3].flatMap((id) => landedOn(id, 0)), [40]).map((id, i) => roomType(songs[i].hooks.find((h) => h.id === id)!));
  assert.ok(types.every((t, i) => t !== 'breather' || types[i + 1] !== 'breather'), types.join());
  assert.ok(types.includes('breather'));
  const after = plannedHooks(bare(9))[1];
  assert.equal(plan([next(1, 0, bare(1))], landedOn(1, 0), [40], after)[0], '1-0', 'nor after the one playing');
});

test('the energy climbs to the next win, and starts lower again after it', () => {
  const at = [0, 5, 10, 11, 20].map((p) => climbAt(p, [10, 20]));
  assert.ok(at[0] < at[1] && at[1] < at[2] && at[3] < at[2] && at[4] === 5, at.join());
  assert.equal(climbAt(30, [10, 20]), 5, 'past the last one: full');
  // The same song early and by the win, all else equal: a mellow verse first, the full one last.
  const r = row(1, ANTHEM, [3, 8, 'verse'], [5, 8, 'verse']);
  assert.deepEqual([plan([next(1, 0, r)], landedOn(1, 0), [30]), plan([next(1, 30, r)], landedOn(1, 0), [30])], [['1-1'], ['1-2']]);
});

test('the best when it matters; near a win an anthem not heard yet, else the best', () => {
  const r = row(1, ANTHEM, [5, 9, 'chant'], [2, 10, 'intro'], [5, 6, 'verse']);
  assert.deepEqual(plan([next(1, 0, r, { best: true })], landedOn(1, 0)), ['1-0']);
  assert.deepEqual(plan([next(1, 0, r, { near: true })], landedOn(1, 0)), ['1-1']);
  assert.deepEqual(plan([next(1, 0, row(1, [4, 7, 'verse'], [3, 10, 'chorus']), { near: true })], landedOn(1, 0)), ['1-0'], 'no anthem: its best');
});

test('made again after each landing, it goes on as it was', () => {
  let seed = 5;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const kinds = ['chorus', 'verse', 'riff', 'chant', 'rap', 'intro', 'bridge'];
  const songs = Array.from({ length: 50 }, (_, i) => next(i + 1, i, row(i + 1, ANTHEM, ...Array.from({ length: 6 }, (): Note => [1 + rnd(5), 4 + rnd(7), kinds[rnd(7)]]))));
  const history = songs.flatMap((s) => landedOn(s.songId, 0, ...(rnd(2) ? [1 + rnd(6)] : [])));
  const whole = plan(songs, history, [20, 45]);
  for (let i = 1; i < songs.length; i++) {
    const before = songs[i - 1].hooks.find((h) => h.id === whole[i - 1])!;
    assert.deepEqual(plan(songs.slice(i), [...history, { songId: i, hookId: whole[i - 1] }], [20, 45], before), whole.slice(i), `from song ${i + 1}`);
  }
});

test('a hook nobody listened to is a moment of its own, as its slot promises; one too near the end is left out', () => {
  const r = { durationSec: 100, hooks: [{ id: 'r', tag: 'secondary', valid: true, downbeatSec: 5 }, { id: 'b', tag: 'best', valid: true, downbeatSec: 40 }, { id: 'a', tag: 'main', valid: true, downbeatSec: 90 }, { id: 'x', tag: 'main', valid: false, downbeatSec: 50 }] };
  assert.deepEqual(plannedHooks(r).map((h) => [h.id, h.moment, roomType(h)]), [['b', 'b', 'anthem'], ['r', 'r', 'twist']]);
  // To the last sound, not the file's end: a long fade, or silence after it.
  const late = { ...r, hooks: [...r.hooks, { id: 'r2', tag: 'secondary', valid: true, downbeatSec: 60 }] };
  assert.deepEqual([79, 81].map((audibleEndSec) => plannedHooks({ ...late, audibleEndSec }).map((h) => h.id)), [['b', 'r'], ['b', 'r', 'r2']]);
  assert.deepEqual(plannedHooks({ ...r, audibleEndSec: 50 }).map((h) => h.id), ['b', 'r'], 'the best stays with less');
  assert.equal(isNoted(r), false);
  assert.equal(isNoted(row(1, ANTHEM)), true);
});

test('a hook\'s separated parts come from the window that ends last, when several cover it', () => {
  const windows = [[0, 30], [10, 46.5], [28, 108], [70, 106.5]].map(([startSec, endSec]) => ({ startSec, endSec, startSample: startSec * 48000, lengthSamples: (endSec - startSec) * 48000 }));
  const meta = { windows } as unknown as StemsMeta;
  assert.deepEqual([stemWindowFor(meta, 29, 30)?.endSec, stemWindowFor(meta, 60, 61)?.endSec, stemWindowFor(meta, 84, 85)?.endSec, stemWindowFor(meta, 5, 12)?.endSec], [108, 108, 108, 30]);
  assert.equal(stemWindowFor(meta, 5, 40), null);
});

// ---- in the show ----------------------------------------------------------------------------------------------------
/** The test songs, each hook with a made-up note: the best an anthem, the alternates and reserves of every type. */
const noted = songs.map((s) => ({
  ...s, durationSec: analyses.get(s.id)!.source.durationSec,
  hooks: analyses.get(s.id)!.hooks.map((h, i): IndexHook => ({
    id: h.id, valid: h.valid, tag: h.tag, downbeatSec: h.downbeatSec, moment: h.downbeatSec,
    kind: h.tag === 'best' ? 'chorus' : ['verse', 'riff', 'intro'][(s.id + i) % 3], energy: h.tag === 'best' ? 5 : 2 + ((s.id + i) % 4), known: h.tag === 'best' ? 10 : 6 + ((s.id + i) % 5),
  })),
}));
const show = (options: SetupOptions = {}) => setup({ seed: 11, songs: noted, settings: { autoAdvance: false }, fixedQueue: songs.map((s) => s.id), ...options });
const journalOf = (log: readonly { type: string }[]) => log.flatMap((e) => (e.type === 'journal' ? [(e as unknown as { entry: JournalEntry }).entry] : []));
const tagOf = (songId: number, hookId: string | undefined) => analyses.get(songId)?.hooks.find((x) => x.id === hookId)?.tag;
function land(h: Harness, count = 1): void {
  for (let k = 0; k < count; k++) {
    const { position } = h.show;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}
function round(h: Harness, number: number, kind?: RoundKind): void {
  forceNewRound(h, { number, kind });
  h.advance(FLOW.shuffleSec + 0.1);
}
/** A show in round 2, with `heard` songs landed in round 1. */
function second(options: SetupOptions = {}, heard = 12): Harness {
  const h = show(options);
  h.send('unlock');
  land(h, heard);
  round(h, 2);
  return h;
}
const hooksOf = (h: Harness) => h.show.landings.map((l) => l.hookId);

dataTest('a first play and the Desgraciat and the Especial land on the best; a song heard again on the plan\'s hook', () => {
  const h = second();
  land(h, 14);
  const { landings } = h.show;
  assert.ok(landings.slice(0, 12).every((l) => !h.show.isFirstPlay(l.songId)) && landings.slice(12).every((l) => h.show.isFirstPlay(l.songId)));
  assert.ok(landings.slice(12).every((l) => tagOf(l.songId, l.hookId) === 'best'), 'first plays');
  const others = landings.slice(0, 12).filter((l) => tagOf(l.songId, l.hookId) !== 'best');
  assert.ok(others.length >= 9, `${others.length} of 12 on another moment`);
  for (const [number, kind] of [[3, 'desgraciat'], [4, 'special']] as const) {
    round(h, number, kind);
    land(h, 5);
    assert.ok(h.show.landings.every((l) => tagOf(l.songId, l.hookId) === 'best'), kind);
  }
});

dataTest('in the late and final Phases an anthem or the best, and a Suspense lands on the best', () => {
  const h = second();
  for (const phase of ['late', 'final'] as const satisfies PhaseName[]) {
    h.show.phaseName = () => phase;
    land(h, 3);
    for (const l of h.show.landings.slice(-3)) {
      const hook = h.show.hookCatalog.get(l.songId)!.find((x) => x.id === l.hookId)!;
      assert.ok(hook.tag === 'best' || roomType(hook) === 'anthem', `${phase}: ${hook.id}`);
    }
  }
  h.show.phaseName = () => 'early';
  const songId = h.show.queue.slice(h.show.position + 1, 12).find((id) => tagOf(id, h.show.roundHooks().get(h.show.queue.indexOf(id))) !== 'best');
  assert.ok(songId != null);
  while (h.show.queue[h.show.position + 1] !== songId) land(h);
  h.advance(3);
  assert.notEqual(tagOf(songId, h.show.nextHook?.hook.id), 'best', 'the Spin would land elsewhere');
  h.send('suspense', { on: true });
  h.advance(2);
  h.send('suspense', { on: false });
  h.until(() => h.show.status === 'playing' && h.show.landings.at(-1)?.songId === songId);
  assert.equal(tagOf(songId, hooksOf(h).at(-1)), 'best');
});

dataTest('the preview, what is prepared and the press agree; only the hook it lands on and the best are loaded', () => {
  const h = second();
  land(h, 2);
  h.advance(2);
  const songId = h.show.queue[h.show.position + 1];
  const planned = h.show.roundHooks().get(h.show.position + 1);
  assert.equal(h.show.nextHook?.hook.id, planned);
  assert.deepEqual(h.show.hooksToLoad(songId), [...new Set([planned, analyses.get(songId)!.hooks.find((x) => x.tag === 'best')!.id])]);
  h.send('next');
  assert.equal(h.show.transition?.plan.hook.id, planned);
});

dataTest('«Enrere»: the song lands on the same hook again; a plan that changes asks for the new hook\'s parts', () => {
  const h = second();
  land(h, 4);
  const undone = h.show.landings.at(-1)!;
  h.send('back');
  h.until(() => h.show.status === 'hold');
  land(h);
  assert.deepEqual([h.show.landings.at(-1)?.songId, hooksOf(h).at(-1)], [undone.songId, undone.hookId]);
  // A Phase that turns late once the next song is ready: the plan is another.
  h.advance(1);
  const songId = h.show.queue[h.show.position + 1];
  const was = h.show.nextHook?.hook.id;
  const other = analyses.get(songId)!.hooks.find((x) => x.valid && x.id !== was)!;
  h.show.roundHooks = () => new Map([[h.show.position + 1, other.id]]);
  const effects = h.advance(0.1);
  assert.deepEqual(effects.filter((e) => e.type === 'prepareHook'), [{ type: 'prepareHook', songId }]);
  assert.equal(h.show.nextHook?.hook.id, other.id);
});

dataTest('a restarted show goes on with the same plan, whatever its random stream', () => {
  const h = second({ cards: [], cardsInPlay: '' });
  land(h, 3);
  const record = replayJournal(journalOf(h.log));
  const again = show({ seed: 99, restore: record, startSec: 0.5 });
  again.send('unlock');
  assert.deepEqual([...again.show.roundHooks()], [...h.show.roundHooks()]);
  land(h, 5);
  land(again, 5);
  assert.deepEqual(hooksOf(again).slice(-5), hooksOf(h).slice(-5));
});

dataTest('nobody listened to the repertoire\'s hooks: its slots take turns, as before (D643)', () => {
  const h = setup({ seed: 11, settings: { autoAdvance: false }, fixedQueue: songs.map((s) => s.id) });
  assert.equal(h.show.hookCatalog.size, 0);
  assert.equal(h.show.songRef(songs[0].id).title, songs[0].title);
});

dataTest('the plan stays in the engine: no console is told a hook to come, and nothing public names one', () => {
  const h = second({ cards: allCards as never, cardsInPlay: '1-300' });
  land(h, 2);
  h.advance(3);
  const coming = [...h.show.roundHooks().values()];
  const events = h.log.flatMap((e) => (e.type === 'emit' ? [e.message as ShowEvent] : []));
  // A Spin says its own hook on the laptop's network, as it always has, once it has started.
  const names = (text: string) => coming.filter((id) => text.includes(`"${id}"`));
  const said = new Set(h.show.landings.map((l) => l.hookId));
  assert.ok(coming.length > 20);
  assert.deepEqual(names(JSON.stringify(h.show.snapshot())).filter((id) => !said.has(id)), []);
  const round2 = events.slice(events.findLastIndex((e) => e.type === 'scene.changed'));
  assert.deepEqual(names(JSON.stringify(round2)).filter((id) => !said.has(id)), []);
  const projector = JSON.stringify([projectorState(h.show.snapshot() as unknown as ShowState), ...events.map((e) => projectorEvent(e))]);
  assert.doesNotMatch(projector, /"hookId":"[^"]/);
  assert.doesNotMatch(projector, /hookPlan|hookCatalog|anthem|breather/);
});

// ---- a whole night of this year's -----------------------------------------------------------------------------------
test2026('a whole night with every hook accepted: fresh moments, the best on each song that completes a card, never two breathers', () => {
  const h = setup2026({ seed: 1, cardsInPlay: CARDS_2026, allHooks: true });
  const night = plan2026(null);
  h.show.setPlan(night);
  const landed: { songId: number; hookId: string; completes: boolean; round: number }[] = [];
  const tick = h.show.tick.bind(h.show);
  const took: number[] = [];
  h.show.tick = () => {
    const effects = tick();
    for (const e of effects) {
      if (e.type !== 'journal' || e.entry.kind !== 'song.landed') continue;
      landed.push({ songId: e.entry.songId, hookId: e.entry.hookId!, round: e.entry.round, completes: h.show.phaseModel.kind !== 'standing' && (h.show.phaseStep(e.entry.position)?.completes ?? 0) > 0 });
      h.show.hookPlan = null;
      const from = performance.now();
      h.show.roundHooks();
      took.push(performance.now() - from);
    }
    return effects;
  };
  runNight(h, night, AS_ALLOWED);
  const hook = (l: { songId: number; hookId: string }) => h.show.hookCatalog.get(l.songId)!.find((x) => x.id === l.hookId)!;
  const heard = new Map<number, Set<string>>();
  let [returns, repeats] = [0, 0];
  for (const [i, l] of landed.entries()) {
    const { moment, tag } = hook(l);
    const own = heard.get(l.songId);
    if (own) {
      returns++;
      if (own.has(moment)) repeats++;
    }
    heard.set(l.songId, (own ?? new Set()).add(moment));
    if (l.completes) assert.equal(tag, 'best', `round ${l.round}: song ${l.songId} completes a card`);
    const before = landed[i - 1];
    if (before?.round === l.round) assert.ok(!(roomType(hook(before)) === 'breather' && roomType(hook(l)) === 'breather'), `round ${l.round}: songs ${before.songId} and ${l.songId}`);
  }
  const reserves = landed.filter((l) => hook(l).tag === 'secondary').length;
  assert.ok(landed.filter((l) => l.completes).length >= 15);
  // Before: 35 reserves and 56 % (D643 with every hook accepted, the same nights).
  assert.ok(reserves >= 120, `${reserves} reserves in ${landed.length} landings`);
  assert.ok(repeats / returns <= 0.36, `${repeats} of ${returns} returns on a moment heard before`);
  // The middle one: a busy computer slows a few. A tick has 25 ms, and a landing makes one plan.
  const middle = took.sort((a, b) => a - b)[Math.floor(took.length / 2)];
  assert.ok(middle < 5, `a plan takes ${middle.toFixed(1)} ms`);
  console.log(`a night: ${landed.length} landings, ${reserves} on reserves, ${((100 * repeats) / returns).toFixed(0)} % of returns on a moment heard before, a plan in ${middle.toFixed(2)} ms`);
});
