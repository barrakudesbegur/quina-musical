// Which hook a song lands on (D643): its best hook on its first play of the night, in the late and final Phases, out of a
// Suspense and all through the Desgraciat and the Especial (D669); otherwise (early and mid) whichever of its best and alternate hooks it landed on longest ago tonight, its
// reserve hooks joining once each alternate has had a turn. "Tonight" is the Game's counted landings over all its rounds:
// one undone with «Enrere» doesn't count, and a restarted show knows them from the journal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataTest } from './support/data.ts';
import { setup, songs, analyses, forceNewRound, type Harness } from './support/harness.ts';
import { bestHook, pickHook, usableHooks, type HookLanding } from '../engine/src/plan/hooks.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../engine/src/plan/hook-tags.ts';
import { FLOW, PHASES } from '../engine/src/config.ts';
import { foldHooks, replayJournal, type JournalEntry, type PhaseName, type RoundKind } from '@quina/protocol';
import type { Analysis, Hook } from '../engine/src/analysis.ts';

const SONG = 7;
const hook = (id: string, tag: string, downbeatSec: number): Hook => ({ id, tag, valid: true, downbeatSec, downbeatIndex: Math.round(downbeatSec * 2), pickupSec: 0.5 });
const song = (hooks: Hook[], durationSec = 240): Analysis => ({
  schemaVersion: 1, songId: SONG, title: 'Song', artist: 'Artist', source: { durationSec, sampleRate: 44_100 },
  tempo: { bpm: 120, beatsPerBar: 4, barSecMedian: 2 }, beats: [], downbeats: [], hooks,
});

/** Lands `analysis` `times` times (another song in between), each pick counted: the hooks it landed on. */
function landings(analysis: Analysis, times: number, phase: { bestHookOnly?: boolean } = {}, history: HookLanding[] = []): string[] {
  const ids: string[] = [];
  for (let k = 0; k < times; k++) {
    const picked = pickHook(analysis, phase, history);
    assert.ok(picked);
    history.push({ songId: SONG, hookId: picked.id }, { songId: SONG + 1, hookId: 'other' });
    ids.push(picked.id);
  }
  return ids;
}

test('the late and final Phases land only best hooks; early and mid let a song heard again take its turns', () => {
  assert.deepEqual((['early', 'mid', 'late', 'final'] as const).map((p) => PHASES[p].bestHookOnly), [false, false, true, true]);
  assert.deepEqual([BEST_TAG, ALTERNATE_TAG, RESERVE_TAG], ['best', 'main', 'secondary'], "last year's stored names");
});

test('early and mid: the best and alternate hooks take turns, longest ago first, one not landed on yet first', () => {
  // Listed in song order, an alternate before the best: a tie goes to the best, then the alternates in order.
  const s = song([hook('a1', ALTERNATE_TAG, 30), hook('b', BEST_TAG, 60), hook('a2', ALTERNATE_TAG, 120)]);
  assert.deepEqual(landings(s, 5), ['b', 'a1', 'a2', 'b', 'a1']);
  // A first play landed on the best (bestHookOnly), then three landings in early or mid.
  const history: HookLanding[] = [];
  assert.deepEqual(landings(s, 1, { bestHookOnly: true }, history), ['b']);
  assert.deepEqual(landings(s, 3, {}, history), ['a1', 'a2', 'b']);
  // Landings near a win land the best whatever came before, and count: the alternates' turns come back after them.
  assert.deepEqual(landings(s, 2, { bestHookOnly: true }, history), ['b', 'b']);
  assert.deepEqual(landings(s, 2, {}, history), ['a1', 'a2']);
  // The same landings give the same hook (a restarted show, the coming Spin's preview and the press agree).
  assert.equal(pickHook(s, {}, history)?.id, pickHook(s, {}, [...history])?.id);
});

test('reserve hooks join only once each alternate has had a turn', () => {
  const s = song([hook('b', BEST_TAG, 40), hook('r1', RESERVE_TAG, 60), hook('a1', ALTERNATE_TAG, 80), hook('r2', RESERVE_TAG, 100), hook('a2', ALTERNATE_TAG, 140)]);
  assert.deepEqual(landings(s, 8), ['b', 'a1', 'a2', 'r1', 'r2', 'b', 'a1', 'a2']);
  // Alternate a2 hasn't landed yet (a first play, then a1): the reserves wait, never landed or not.
  assert.equal(pickHook(s, {}, [{ songId: SONG, hookId: 'b' }, { songId: SONG, hookId: 'a1' }])?.id, 'a2');
  assert.equal(pickHook(s, {}, [{ songId: SONG, hookId: 'a2' }, { songId: SONG, hookId: 'b' }])?.id, 'a1');
});

test('a song with no alternate hooks always lands on its best hook, reserves or not', () => {
  assert.deepEqual(landings(song([hook('b', BEST_TAG, 40)]), 3), ['b', 'b', 'b']);
  assert.deepEqual(landings(song([hook('r1', RESERVE_TAG, 20), hook('b', BEST_TAG, 40), hook('r2', RESERVE_TAG, 80)]), 3), ['b', 'b', 'b']);
});

test('a hook too close to the end for the clip is skipped; with no usable best another usable hook takes its turn', () => {
  // a2 at 230 s of 240: too close to the end for a 12 s tail.
  const s = song([hook('b', BEST_TAG, 60), hook('a1', ALTERNATE_TAG, 90), hook('a2', ALTERNATE_TAG, 230)]);
  assert.deepEqual(landings(s, 3), ['b', 'a1', 'b']);
  const noBest = song([hook('b', BEST_TAG, 235), hook('r1', RESERVE_TAG, 50), hook('a1', ALTERNATE_TAG, 90)]);
  assert.deepEqual(landings(noBest, 3, { bestHookOnly: true }), ['a1', 'r1', 'a1'], 'the alternate first, then turns');
  assert.equal(pickHook(song([hook('b', BEST_TAG, 239.5)]), {}), null, 'nothing usable');
  assert.equal(bestHook(noBest)?.id, 'b', 'bestHook stays best-first, usable or not');
  assert.equal(bestHook(song([hook('r1', RESERVE_TAG, 20), hook('x', 'other', 30), hook('a1', ALTERNATE_TAG, 50)]))?.id, 'a1');
});

test('foldHooks: the round in progress joins as the next one starts, each song and hook at its latest counted landing', () => {
  const landing = (songId: number, hookId: string | undefined, undone = false) => ({ songId, hookId, undone });
  const r1 = { number: 1, landings: [landing(5, '5-best-0'), landing(3, '3-best-0'), landing(9, '9-best-0', true), landing(9, '9-main-0'), landing(4, undefined)] };
  assert.deepEqual(foldHooks([], r1, 2), [{ songId: 5, hookId: '5-best-0' }, { songId: 3, hookId: '3-best-0' }, { songId: 9, hookId: '9-main-0' }], 'undone and unknown left out');
  const before = [{ songId: 3, hookId: '3-best-0' }, { songId: 3, hookId: '3-main-0' }];
  assert.deepEqual(foldHooks(before, r1, 2).map((h) => h.hookId), ['3-main-0', '5-best-0', '3-best-0', '9-main-0'], '3-best-0 moves to its latest landing');
  assert.deepEqual(foldHooks(before, r1, 1), before, 'round 1 started again: not counted twice');
  assert.deepEqual(foldHooks(before, null, 1), before);
});

// ---- the show: the Game's landings decide --------------------------------------------------------------------------
const journalOf = (log: readonly { type: string }[]) => log.flatMap((e) => (e.type === 'journal' ? [(e as unknown as { entry: JournalEntry }).entry] : []));
const tagOf = (songId: number, hookId: string | undefined) => analyses.get(songId)?.hooks.find((x) => x.id === hookId)?.tag;
/** The usable alternates of a song, as the engine sees them for a 14 s slot. */
const alternatesOf = (songId: number) => usableHooks(analyses.get(songId)!, 12).filter((h) => h.tag === ALTERNATE_TAG);
const fixedQueue = () => songs.map((s) => s.id);

function landNext(h: Harness): void {
  const position = h.show.position;
  h.send('next');
  h.until(() => h.show.position === position + 1 && h.show.status === 'playing', 120);
}
/** A round's `count` songs (all of round 1's), at the Phase given. */
function playRound(h: Harness, count: number, phase: PhaseName): void {
  h.show.phaseName = () => phase;
  for (let k = 0; k < count; k++) landNext(h);
}
function nextRound(h: Harness, number: number, kind?: RoundKind): void {
  forceNewRound(h, { number, kind });
  h.advance(FLOW.shuffleSec + 0.1);
}
const lastHook = (h: Harness) => h.show.landings.at(-1)?.hookId;

dataTest('a first play lands on its best hook in every Phase', () => {
  for (const phase of ['early', 'mid', 'late', 'final'] as const) {
    const h = setup({ seed: 11, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
    h.send('unlock');
    playRound(h, 3, phase);
    for (const l of h.show.landings) assert.equal(tagOf(l.songId, l.hookId), BEST_TAG, `${phase}: song ${l.songId}`);
  }
});

dataTest('a song heard again: an alternate in early and mid, its best in late and final (the Phase decides, an override included)', () => {
  const h = setup({ seed: 12, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
  h.send('unlock');
  playRound(h, 8, 'mid');
  nextRound(h, 2);
  // Round 2 replays round 1's songs: two each in late, final, early and mid.
  for (const phase of ['late', 'final', 'early', 'mid'] as const) {
    playRound(h, 2, phase);
    for (const l of h.show.landings.slice(-2)) {
      const want = PHASES[phase].bestHookOnly || !alternatesOf(l.songId).length ? BEST_TAG : ALTERNATE_TAG;
      assert.equal(tagOf(l.songId, l.hookId), want, `${phase}: song ${l.songId}`);
    }
  }
  // Round 3 (mid): the songs that landed on their best near a win take an alternate's turn; the others the next one.
  const round2 = new Map(h.show.landings.map((l) => [l.songId, l.hookId]));
  nextRound(h, 3);
  playRound(h, 8, 'mid');
  for (const l of h.show.landings) {
    const alts = alternatesOf(l.songId).map((x) => x.id);
    if (alts.length < 2) continue;
    assert.ok(l.hookId !== round2.get(l.songId) && alts.includes(l.hookId!), `song ${l.songId}: ${round2.get(l.songId)} → ${l.hookId}, an alternate not landed on yet`);
  }
});

dataTest('out of a Suspense a song lands on its best hook, a Spin turned Suspense included', () => {
  for (const when of ['pressed', 'beforeExit', 'afterExit'] as const) {
    const h = setup({ seed: 13, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
    h.show.phaseName = () => 'mid';
    h.send('unlock');
    playRound(h, 4, 'mid');
    nextRound(h, 2);
    landNext(h);
    const songId = h.show.queue[h.show.position + 1];
    assert.ok(alternatesOf(songId).length, 'a song with alternates');
    h.advance(3);
    if (when !== 'pressed') {
      h.send('next');
      const t = h.show.transition;
      assert.ok(t && t.aExitStart != null);
      assert.equal(tagOf(songId, t.plan.hook.id), ALTERNATE_TAG, 'the Spin picked an alternate');
      h.advance(when === 'beforeExit' ? 0.3 : t.aExitStart + 0.2 - h.clock.t);
    }
    h.send('suspense', { on: true });
    assert.equal(tagOf(songId, h.show.suspense?.open.hook.id), BEST_TAG, when);
    h.advance(2);
    h.send('suspense', { on: false });
    h.until(() => h.show.status === 'playing' && h.show.landings.at(-1)?.songId === songId);
    assert.equal(tagOf(songId, lastHook(h)), BEST_TAG, `${when}: it lands on its best hook`);
  }
});

dataTest('the Desgraciat and the Especial land every song on its best hook, always; a normal round after them takes turns again (D669)', () => {
  for (const kind of ['desgraciat', 'special'] as const) {
    const h = setup({ seed: 16, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
    h.send('unlock');
    playRound(h, 8, 'mid');
    nextRound(h, 2, kind);
    for (const phase of ['early', 'mid', 'late', 'final'] as const) {
      playRound(h, 1, phase);
      h.advance(1);
      const next = h.show.queue[h.show.position + 1];
      assert.ok(!h.show.isFirstPlay(next) && alternatesOf(next).length, 'a song heard before, with alternates');
      assert.deepEqual([h.show.nextHook?.songId, tagOf(next, h.show.nextHook?.hook.id)], [next, BEST_TAG], `${kind} ${phase}: the hook prepared for the next song`);
    }
    // A restarted show, and a Suspense, still in the round.
    const again = setup({ seed: 99, fixedQueue: fixedQueue(), restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
    again.send('unlock');
    playRound(again, 1, 'mid');
    again.advance(3);
    again.send('suspense', { on: true });
    again.advance(2);
    again.send('suspense', { on: false });
    again.until(() => again.show.status === 'playing' && again.show.position === 5);
    const landed = again.show.landings;
    assert.equal(landed.length, 6);
    for (const l of landed) assert.equal(tagOf(l.songId, l.hookId), BEST_TAG, `${kind}: song ${l.songId}`);
    nextRound(again, 3);
    playRound(again, 6, 'mid');
    for (const l of again.show.landings) assert.equal(tagOf(l.songId, l.hookId), alternatesOf(l.songId).length ? ALTERNATE_TAG : BEST_TAG, `round 3: song ${l.songId}`);
  }
});

dataTest('a landing undone with «Enrere» does not count: the song lands on the same hook again', () => {
  const h = setup({ seed: 14, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
  h.send('unlock');
  playRound(h, 4, 'mid');
  nextRound(h, 2);
  landNext(h);
  landNext(h);
  const undone = h.show.landings.at(-1)!;
  assert.equal(tagOf(undone.songId, undone.hookId), ALTERNATE_TAG);
  h.send('back');
  h.until(() => h.show.status === 'hold');
  assert.ok(!h.show.hookHistory().some((l) => l.songId === undone.songId && l.hookId === undone.hookId), 'not counted');
  landNext(h);
  assert.deepEqual([h.show.landings.at(-1)?.songId, lastHook(h)], [undone.songId, undone.hookId]);
});

dataTest('a restarted show lands the same hook: the journal keeps each landing\'s hook and the earlier rounds\'', () => {
  const h = setup({ seed: 15, fixedQueue: fixedQueue(), settings: { autoAdvance: false } });
  h.send('unlock');
  playRound(h, 5, 'mid');
  nextRound(h, 2);
  landNext(h);
  landNext(h);
  const record = replayJournal(journalOf(h.log));
  assert.deepEqual(record, h.show.record(), 'the record equals the replay');
  assert.deepEqual(record.hooksBefore?.map((l) => tagOf(l.songId, l.hookId)), Array(5).fill(BEST_TAG), "round 1's first plays");
  assert.deepEqual(record.round?.landings.map((l) => l.hookId), h.show.landings.map((l) => l.hookId));
  // The show goes on, and a new page resumes the same Game (another random stream).
  landNext(h);
  const again = setup({ seed: 99, restore: record, startSec: 0.5 });
  assert.deepEqual(again.show.hookHistory(), record.hooksBefore?.concat(record.round!.landings.map((l) => ({ songId: l.songId, hookId: l.hookId! }))));
  again.send('unlock');
  landNext(again);
  const [song, hookId] = [h.show.landings.at(-1)?.songId, lastHook(h)];
  assert.equal(tagOf(song!, hookId), ALTERNATE_TAG);
  assert.deepEqual([again.show.landings.at(-1)?.songId, lastHook(again)], [song, hookId]);
  assert.deepEqual(replayJournal([...journalOf(h.log).slice(0, record.seq), ...journalOf(again.log)]), again.show.record());
});
