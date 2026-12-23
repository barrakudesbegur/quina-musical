// The hook editor's model (engine/src/hooks/slots.ts): the slots a song's file holds, what each edit writes in it, its
// marks, and the bars that follow the best hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accept, addMark, byBeats, marksOf, moveMark, onBars, place, readHooks, remove, removeMark, setAvoided, setLeadIn, slotsOf, statusOf, swap, withDrafts, withHook, type SlotId, type Song,
} from '../engine/src/hooks/slots.ts';
import { PREVIOUS_HOOKS } from '../engine/src/hooks/previous.ts';
import { isOverride, type HookCandidate, type Override } from '../engine/src/hooks/override.ts';
import { readLevels, suggestedLeadIn } from '../engine/src/hooks/levels.ts';
import type { AuditionAnalysis } from '../engine/src/hooks/song-data.ts';

/** 120 bpm in 4/4: a beat every half second, bars from beat `first`. */
function analysis({ first = 0, bars = 60, sha256 }: { first?: number; bars?: number; sha256?: string } = {}): AuditionAnalysis {
  const beats = Array.from({ length: bars * 4 }, (_, i) => i * 0.5);
  const downbeatBeatIndex = beats.map((_, i) => i).filter((i) => i >= first && (i - first) % 4 === 0);
  return {
    schemaVersion: 1, songId: 7, title: 'T', artist: 'A', source: { durationSec: bars * 2, sampleRate: 48000, sha256 },
    tempo: { bpm: 120, beatsPerBar: 4, barSecMedian: 2 }, beats, downbeatBeatIndex, downbeats: downbeatBeatIndex.map((i) => beats[i]), hooks: [], flags: [], override: null,
  };
}
const candidate = (k: number, downbeatSec: number): HookCandidate => ({ id: `7-auto-${k}`, bar: downbeatSec / 2, downbeatSec, score: 1 - k / 10, evidence: { chorus: 1, jump: 1, vocal: 0 }, suggestedTag: k ? 'main' : 'best' });
const CANDIDATES = [candidate(0, 20), candidate(1, 40), candidate(2, 60)];
const PROVISIONAL: Override = { autoHooks: { '7-auto-0': { tag: 'best', downbeatSec: 20, provisional: true } } };
const RAW = analysis();
/** The song as the session hands it to an edit: on the bars its file has. */
const song = (override: Override, a = RAW): Song => ({ analysis: onBars(a, override), override, candidates: CANDIDATES });
const secs = (o: Override): Record<string, number> => Object.fromEntries([...readHooks(7, o)].map(([slot, h]) => [slot, h.sec]));

test('a file from before the editor takes the slots: its best, then its others in song order', () => {
  const old: Override = { autoHooks: {
    'a': { tag: 'secondary', downbeatSec: 90 }, 'b': { tag: 'main', downbeatSec: 60 }, 'c': { tag: 'best', downbeatSec: 20 }, 'd': { tag: 'main', downbeatSec: 40 }, 'e': { tag: 'main', downbeatSec: 70 },
  } };
  assert.deepEqual(secs(old), { best: 20, 'alternate-1': 40, 'alternate-2': 60, 'reserve-1': 70, 'reserve-2': 90 });
  assert.equal(readHooks(7, old).get('best')?.provisional, true, 'an old best was never confirmed');
});

test('a hook goes on the nearest beat, and between two only when asked', () => {
  const placed = place(song(PROVISIONAL), 'alternate-1', 41.7);
  assert.deepEqual(secs(placed), { best: 20, 'alternate-1': 41.5 });
  assert.ok(isOverride(placed));
  assert.equal(secs(place(song(PROVISIONAL), 'alternate-1', 41.7, { free: true }))['alternate-1'], 41.7);
  assert.equal(byBeats(RAW, 41.7, 1), 42.2, 'a hook between two beats keeps its distance to them');
});

test('moving a hook keeps its lead-in and what it turned down, and no other hook moves', () => {
  let o = place(song(PROVISIONAL), 'alternate-1', 40, { leadInSec: 2 });
  o = setAvoided(song(o), 'alternate-1', 'R5', true);
  o = place(song(o), 'alternate-1', 50);
  const hook = readHooks(7, o).get('alternate-1');
  assert.deepEqual([hook?.sec, hook?.leadInSec, hook?.avoid], [50, 2, ['R5']]);
  assert.equal(secs(o).best, 20);
  assert.deepEqual(readHooks(7, setAvoided(song(o), 'alternate-1', 'R5', false)).get('alternate-1')?.avoid, []);
});

test('the lead-in stays between 0 and 6 s, inside the song, and null is the suggestion again', () => {
  const at = (sec: number, leadIn: number | null) => readHooks(7, setLeadIn(song(place(song({}), 'best', sec)), 'best', leadIn)).get('best')?.leadInSec;
  assert.deepEqual([at(30, 9), at(30, -1), at(30, 1.25), at(30, null), at(3, 5)], [6, 0, 1.25, null, 3]);
});

test('the best hook starts a bar: the bars move with it, and back when the file is the one before', () => {
  const o = place(song(PROVISIONAL), 'best', 21); // beat 42, two beats into a bar
  assert.equal(o.downbeatShiftBeats, 2);
  assert.ok(onBars(RAW, o).downbeats.includes(21));
  assert.equal(onBars(RAW, PROVISIONAL), RAW);
  // Every later edit is on the bars it has now.
  assert.equal(place(song(o), 'alternate-1', 40).downbeatShiftBeats, 2);
  assert.equal(place(song(o), 'best', 20).downbeatShiftBeats, undefined, 'back on the prepared bars');
  assert.equal(place(song(PROVISIONAL), 'alternate-1', 41).downbeatShiftBeats, undefined, 'only the best one moves them');
  let moved = o;
  for (const sec of [22, 23, 24, 25]) moved = place(song(moved), 'best', sec);
  assert.equal(moved.downbeatShiftBeats, 2, 'moved again and again, the bars never drift');
});

test('two hooks change places, and one moved into an empty slot leaves its own', () => {
  const o = place(song(place(song({}), 'best', 20)), 'reserve-1', 60);
  assert.deepEqual(secs(swap(song(o), 'reserve-1', 'best')), { best: 60, 'reserve-1': 20 });
  assert.deepEqual(secs(swap(song(o), 'reserve-1', 'alternate-2')), { best: 20, 'alternate-2': 60 });
  assert.equal(swap(song(o), 'alternate-1', 'best'), o, 'nothing to move');
  // A draft that gives its place up is still a draft: the show won't play it from there until it's accepted.
  const swapped = readHooks(7, swap(song(place(song(PROVISIONAL), 'alternate-1', 41)), 'alternate-1', 'best'));
  assert.deepEqual([swapped.get('best')?.provisional, swapped.get('alternate-1')?.provisional], [false, true]);
});

test('without its best hook the computer’s next pick stands in, until it is accepted', () => {
  const o = remove(song(place(song(PROVISIONAL), 'best', 20)), 'best');
  assert.deepEqual([secs(o).best, readHooks(7, o).get('best')?.provisional], [40, true]);
  const row = { id: 7, excluded: false };
  assert.equal(statusOf(row, o), 'todo');
  const accepted = accept(song(o));
  assert.equal(statusOf(row, accepted), 'done');
  assert.equal(accept(song(accepted)), accepted, 'accepting twice changes nothing');
  assert.equal(statusOf(row, addMark(song(PROVISIONAL), 12)), 'marked');
  assert.equal(statusOf({ id: 7, excluded: true }, accepted), 'out');
});

test('the slots: four always, one more reserve once all are taken, and none hidden by a gap before it', () => {
  const slots = (...taken: SlotId[]) => slotsOf(new Map(taken.map((slot) => [slot, { slot, sec: 1, leadInSec: null, provisional: false, avoid: [] }])));
  const four = ['best', 'alternate-1', 'alternate-2', 'reserve-1'];
  assert.deepEqual(slots(), four);
  assert.deepEqual(slots('reserve-1'), [...four, 'reserve-2']);
  assert.deepEqual(slots('reserve-1', 'reserve-2'), [...four, 'reserve-2', 'reserve-3']);
  assert.deepEqual(slots('reserve-2'), [...four, 'reserve-2'], 'the first reserve was moved away');
});

test('last year’s hooks are the marks until the user has their own, even none', () => {
  const [sha256, [first]] = Object.entries(PREVIOUS_HOOKS)[0];
  const a = analysis({ sha256, bars: 120 });
  const was = marksOf(a, PROVISIONAL);
  assert.deepEqual([was[0].sec, was[0].leadInSec, was[0].was], first);
  let o: Override = PROVISIONAL;
  for (const _ of was) o = removeMark(song(o, a), 0);
  assert.deepEqual(marksOf(a, o), []);
  o = place(song(o, a), 'alternate-1', 40);
  assert.deepEqual(marksOf(a, o), [], 'an edit of a hook doesn’t bring them back');
});

test('marks stay in song order, and two at the same place are one', () => {
  let o = addMark(song({}), 30);
  o = addMark(song(o), 10);
  assert.equal(addMark(song(o), 30.1), o);
  assert.deepEqual(marksOf(RAW, o).map((m) => m.sec), [10, 30]);
  assert.deepEqual(marksOf(RAW, moveMark(song(o), 0, 50)).map((m) => m.sec), [30, 50]);
});

test('a hook is tried as the prep would derive it', () => {
  const o = setLeadIn(song(place(song(PROVISIONAL), 'best', 21)), 'best', 1.5);
  const best = readHooks(7, o).get('best');
  assert.ok(best);
  const { analysis: a, hook } = withHook(onBars(RAW, o), { ...best, avoid: ['R1'] }, 1.5);
  assert.deepEqual([hook.downbeatSec, a.downbeats[hook.downbeatIndex], hook.barSecLocal, hook.leadInSec, hook.avoid], [21, 21, 2, 1.5, ['R1']]);
  assert.equal(a.hooks[0], hook);
});

test('the suggested lead-in is the hook’s beat’s, or a second without the levels file', () => {
  const levels = readLevels({ schemaVersion: 1, songId: 7, hopSec: 0.05, parts: { vocals: [-90, -20], drums: [], bass: [], other: [] }, leadIn: RAW.beats.map((b) => b / 10) });
  assert.ok(levels);
  assert.equal(suggestedLeadIn(levels, RAW.beats, 20.1), 2);
  assert.equal(suggestedLeadIn(null, RAW.beats, 20), 1);
  assert.equal(suggestedLeadIn(null, RAW.beats, 0.4), 0.4, 'never before the song starts');
  assert.equal(readLevels(null), null);
  assert.equal(readLevels({ schemaVersion: 2, hopSec: 0.05, parts: { vocals: [] }, leadIn: [] }), null);
});

test('drafts fill only the slots nobody filled, keep their words until moved, and Enter takes them all', () => {
  const mine = place(song(PROVISIONAL), 'alternate-1', 41);
  const drafted = withDrafts(song(mine), [
    { slot: 'best', sec: 60, leadInSec: null, what: 'Last chorus' }, { slot: 'alternate-1', sec: 20, leadInSec: null, what: 'Riff' }, { slot: 'reserve-1', sec: 80, leadInSec: 2, what: 'Bridge' },
  ]);
  assert.deepEqual(secs(drafted), { best: 60, 'alternate-1': 41, 'reserve-1': 80 }, "the user's own stays");
  const hooks = readHooks(7, drafted);
  assert.deepEqual([hooks.get('best')?.what, hooks.get('best')?.provisional, hooks.get('reserve-1')?.leadInSec], ['Last chorus', true, 2]);
  assert.equal(statusOf({ id: 7, excluded: false }, withDrafts(song({}), [{ slot: 'best', sec: 60, leadInSec: null, what: '' }, { slot: 'reserve-1', sec: 80, leadInSec: null, what: '' }])), 'todo', 'drafts are not work done');
  assert.equal(readHooks(7, place(song(drafted), 'best', 62)).get('best')?.what, undefined, 'moved, it may be another moment');
  const taken = accept(song(drafted));
  assert.ok([...readHooks(7, taken).values()].every((h) => !h.provisional));
  assert.equal(statusOf({ id: 7, excluded: false }, taken), 'done');
});
