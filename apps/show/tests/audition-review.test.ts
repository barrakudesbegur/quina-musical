// The quick review of the hooks (engine/src/audition/review.ts): the songs left, where a nudged hook lands, and what each
// decision writes in the song's overrides file, the format the song page and tools/prep/analyze.py read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approve, autoHookIds, barLines, barShift, candidateState, changePickup, firstCandidate, landingOf, landingProblem, landingSec, later, mark,
  matches, moveByBars, moveByBeats, moveTo, nearest, nextSong, offsetBeats, offsetWords, onBars, progressOf, reject, runUpFrom, startSong, statusOf, voiceFits,
  type Landing, type SongStatus,
} from '../engine/src/audition/review.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../engine/src/plan/hook-tags.ts';
import { isOverride, withoutEmpty, type HookCandidate, type Override } from '../engine/src/audition/override.ts';
import { actionFor, type KeyAction } from '../engine/src/audition/keys.ts';
import { frameAt, zoomSpan } from '../engine/src/audition/pictures.ts';
import { reviewCandidates } from '../engine/src/audition/suggestions.ts';
import { cueStart } from '../engine/src/audition/song-player.ts';
import { ghostLayer } from '../engine/src/plan/layers.ts';
import type { AuditionAnalysis, AuditionHook, IndexRow } from '../engine/src/audition/song-data.ts';

/** 120 bpm in 4/4: a beat every half second, the first downbeat on beat `first`; `bars` with 4 beats each. */
function analysis({ first = 0, bars = 40, flags = [], override = null, hooks = [] }: { first?: number; bars?: number; flags?: string[]; override?: AuditionAnalysis['override']; hooks?: AuditionHook[] } = {}): AuditionAnalysis {
  const beats = Array.from({ length: bars * 4 }, (_, i) => i * 0.5);
  const downbeatBeatIndex = beats.map((_, i) => i).filter((i) => i >= first && (i - first) % 4 === 0);
  return {
    schemaVersion: 1, songId: 7, title: 'T', artist: 'A', source: { durationSec: bars * 2, sampleRate: 48000 },
    tempo: { bpm: 120, beatsPerBar: 4, barSecMedian: 2 }, beats, downbeatBeatIndex, downbeats: downbeatBeatIndex.map((i) => beats[i]), hooks, flags, override,
  };
}
const candidate = (k: number, downbeatSec: number): HookCandidate => ({ id: `7-auto-${k}`, bar: downbeatSec / 2, downbeatSec, score: 1 - k / 10, evidence: { chorus: 1, jump: 1, vocal: 0 }, suggestedTag: k ? 'main' : 'best' });
const CANDIDATES = [candidate(0, 20), candidate(1, 40), candidate(2, 60)];
const PROVISIONAL: Override = { autoHooks: { '7-auto-0': { tag: 'best', downbeatSec: 20, provisional: true } } };
const row = (over: Partial<IndexRow> = {}): IndexRow => ({ id: 7, title: 'T', artist: 'A', flags: [], excluded: false, hooks: [], ...over });

test('a song needs explicit confirmation; later and excluded songs say so', () => {
  assert.equal(statusOf(row({ hooks: [{ id: '7-best-0', tag: 'best', valid: true, provisional: true }] }), PROVISIONAL), 'todo');
  assert.equal(statusOf(row(), { autoHooks: { '7-auto-0': { tag: 'best', downbeatSec: 20 } } }), 'todo', 'an old best has no user confirmation');
  assert.equal(statusOf(row(), { autoHooks: { '7-auto-0': { tag: 'main', downbeatSec: 20 } } }), 'todo', 'a second hook alone is not the best one');
  assert.equal(statusOf(row({ hooks: [{ id: '7-best-0', tag: 'best', valid: true }] }), {}), 'todo', 'a hand tag of last year');
  assert.equal(statusOf(row(), later(PROVISIONAL)), 'later');
  assert.equal(statusOf(row({ excluded: true }), {}), 'out');
  assert.deepEqual(progressOf(['todo', 'approved', 'later', 'out', 'approved']), { approved: 2, later: 1, todo: 1, total: 4 });
  assert.ok(matches('all', 'out') && matches('later', 'later') && !matches('todo', 'later'));
});

test('the next song goes round the list from the open one, and a visit starts where the last one was', () => {
  const ids = [1, 2, 3, 4];
  const statuses = new Map<number, SongStatus>([[1, 'todo'], [2, 'approved'], [3, 'later'], [4, 'todo']]);
  assert.equal(nextSong(ids, statuses, 'todo', 1), 4);
  assert.equal(nextSong(ids, statuses, 'todo', 4), 1);
  assert.equal(nextSong(ids, statuses, 'all', 1, -1), 4);
  assert.equal(nextSong(ids, statuses, 'later', 3), null, 'the open song is the only one');
  assert.equal(nextSong(ids, statuses, 'todo', null), 1);
  assert.equal(startSong(ids, statuses, { asked: 2, last: 4 }), 2);
  assert.equal(startSong(ids, statuses, { asked: 99, last: 4 }), 4);
  assert.equal(startSong(ids, statuses, { asked: null, last: 2 }), 4, 'the last one was approved: the one after it');
  assert.equal(startSong(ids, new Map(ids.map((id): [number, SongStatus] => [id, 'approved'])), { asked: null, last: 3 }), 3);
});

test('a hook moves by bars on its beat, by beats, to the bar nearest to a moment, and never off the song', () => {
  const a = analysis({ first: 2 }); // downbeats at 1, 3, 5 … s
  const at = landingOf(a, {}, candidate(0, 21));
  assert.equal(landingSec(a, at), 21);
  assert.equal(landingSec(a, moveByBars(a, at, 1)), 23);
  assert.equal(landingSec(a, moveByBeats(a, at, -1)), 20.5);
  assert.equal(landingSec(a, moveByBars(a, moveByBeats(a, at, 1), -2)), 17.5);
  assert.equal(landingSec(a, moveTo(a, at, 33.9)), 33);
  assert.deepEqual(moveByBars(a, at, -100), at);
  assert.equal(moveByBeats(a, at, 1000).beat, a.beats.length - 1);
  assert.equal(changePickup(changePickup(at, 1), -3).pickupBeats, 0);
  assert.equal(changePickup(at, 99).pickupBeats, 2);
  assert.equal(runUpFrom(a, at), 20.4, 'only 600 ms before it');
  assert.equal(nearest([1, 2, 4], 3), 1, 'a tie goes to the earlier one');
});

test('the bars move with a hook off them, from the nearer side; the picture counts them from the hook', () => {
  const a = analysis();
  assert.deepEqual([40, 41, 42, 43, 44].map((beat) => barShift(a, beat)), [0, 1, 2, -1, 0]);
  const lines = barLines(a, { beat: 43, pickupBeats: 0 }, 17, 26);
  assert.deepEqual(lines.map((l) => [l.sec, l.fromHook, l.phrase]), [[17.5, -2, false], [19.5, -1, false], [21.5, 0, true], [23.5, 1, false], [25.5, 2, false]]);
  // A short bar (2 beats): the shift is to a downbeat the song has.
  const short = { ...a, downbeatBeatIndex: [0, 4, 6, 10], downbeats: [0, 2, 3, 5] };
  assert.equal(barShift(short, 5), 1);
  assert.equal(barShift(short, 9), -1);
});

test('an approval is the song’s one best hook, as the song page writes it', () => {
  const a = analysis();
  const before: Override = {
    note: 'kept', autoHooks: { ...PROVISIONAL.autoHooks, '7-auto-2': { tag: 'main', downbeatSec: 60 } }, autoHooksRejected: ['7-auto-1'], reviewLater: true, mine: 1,
  };
  const after = approve(a, before, CANDIDATES[1], landingOf(a, before, CANDIDATES[1]));
  assert.deepEqual(after, { note: 'kept', autoHooks: { '7-auto-2': { tag: 'main', downbeatSec: 60 }, '7-auto-1': { tag: 'best', downbeatSec: 40, confirmedByUser: true } }, mine: 1 });
  assert.ok(isOverride(after));
  assert.deepEqual(approve(a, PROVISIONAL, CANDIDATES[0], landingOf(a, PROVISIONAL, CANDIDATES[0])), { autoHooks: { '7-auto-0': { tag: 'best', downbeatSec: 20, confirmedByUser: true } } });
  // Opened again, it is the one heard first, with its pickup.
  const withPickup = approve(a, PROVISIONAL, CANDIDATES[1], { beat: 84, pickupBeats: 1.5 });
  assert.deepEqual(withPickup.hookPickupBeats, { '7-best-0': 1.5 });
  assert.equal(firstCandidate(withPickup, CANDIDATES), 1);
  assert.deepEqual(landingOf(a, withPickup, CANDIDATES[1]), { beat: 84, pickupBeats: 1.5 });
  assert.equal(approve(a, withPickup, CANDIDATES[1], { beat: 84, pickupBeats: 0 }).hookPickupBeats, undefined);
});

test('a hook a beat off moves the song’s bars, on top of what its file moved already', () => {
  const beatOn = (a: AuditionAnalysis, o: Override, beats: number) => approve(a, o, CANDIDATES[0], moveByBeats(a, landingOf(a, o, CANDIDATES[0]), beats));
  const a = analysis();
  assert.deepEqual(beatOn(a, PROVISIONAL, 1), { autoHooks: { '7-auto-0': { tag: 'best', downbeatSec: 20.5, confirmedByUser: true } }, downbeatShiftBeats: 1 });
  assert.equal(beatOn(a, PROVISIONAL, -1).downbeatShiftBeats, -1);
  // Derived with that shift, the bars are there: another bar keeps it, a beat back takes it away.
  const shifted = analysis({ first: 1, override: { downbeatShiftBeats: 1 } });
  const saved = beatOn(a, PROVISIONAL, 1);
  const landing: Landing = landingOf(shifted, saved, CANDIDATES[0]);
  assert.equal(landingSec(shifted, landing), 20.5);
  assert.equal(approve(shifted, saved, CANDIDATES[0], moveByBars(shifted, landing, 1)).downbeatShiftBeats, 1);
  assert.equal(approve(shifted, saved, CANDIDATES[0], moveByBeats(shifted, landing, -1)).downbeatShiftBeats, undefined);
  // The other candidates follow the moved bars.
  assert.equal(landingSec(shifted, landingOf(shifted, saved, CANDIDATES[1])), 40.5);
  // A second hook of the song stays on a downbeat.
  assert.equal(beatOn(a, { autoHooks: { ...PROVISIONAL.autoHooks, '7-auto-2': { tag: 'main', downbeatSec: 60 } } }, 1).autoHooks?.['7-auto-2'].downbeatSec, 60.5);
  // Halved songs: the tags chose the phase; the file's shift counts from before that, and says 0 out loud.
  const halved = analysis({ flags: ['auto_half_time_librosa', 'auto_phase_from_tags'] });
  assert.equal(beatOn(halved, PROVISIONAL, 1).downbeatShiftBeats, 3);
  assert.equal(beatOn(halved, PROVISIONAL, -2).downbeatShiftBeats, 4, 'two beats on is as near: the same bars');
  assert.equal(beatOn(analysis({ flags: ['auto_half_time'], override: { downbeatShiftBeats: 1 } }), PROVISIONAL, -1).downbeatShiftBeats, 0);
});

test('turning a hook down leaves the next one playing meanwhile, so the song always has a hook', () => {
  const a = analysis();
  const first = reject(a, PROVISIONAL, CANDIDATES, '7-auto-0');
  assert.deepEqual(first, { override: { autoHooks: { '7-auto-1': { tag: 'best', downbeatSec: 40, provisional: true } }, autoHooksRejected: ['7-auto-0'] }, next: 1 });
  const third = reject(a, first.override, CANDIDATES, '7-auto-2');
  assert.deepEqual([third.next, third.override.autoHooks], [1, first.override.autoHooks], 'one that was not playing changes nothing else; back to the one left');
  const all = reject(a, third.override, CANDIDATES, '7-auto-1');
  assert.deepEqual(all, {
    override: { autoHooks: { '7-auto-1': { tag: 'best', downbeatSec: 40, provisional: true } }, autoHooksRejected: ['7-auto-0', '7-auto-2', '7-auto-1'] }, next: null,
  });
  assert.equal(statusOf(row(), all.override), 'todo');
  // The user's own approval turned down goes with its pickup.
  const approved = approve(a, {}, CANDIDATES[0], { beat: 40, pickupBeats: 1 });
  assert.equal(reject(a, approved, CANDIDATES, '7-auto-0').override.hookPickupBeats, undefined);
});

test('a save that lands elsewhere than approved is told', () => {
  const hook = (over: Partial<AuditionHook>): AuditionAnalysis => analysis({ hooks: [{ id: '7-best-0', tag: 'best', auto: '7-auto-0', valid: true, downbeatSec: 20, downbeatIndex: 10, pickupSec: 0, pickupBeats: 0, ...over }] });
  const wanted = { sec: 20, pickupBeats: 0 };
  assert.equal(landingProblem(hook({}), '7-auto-0', BEST_TAG, wanted), null);
  assert.match(landingProblem(hook({ downbeatSec: 18 }), '7-auto-0', BEST_TAG, wanted) ?? '', /2\.00 s earlier/);
  assert.match(landingProblem(hook({ pickupBeats: 0.5 }), '7-auto-0', BEST_TAG, wanted) ?? '', /pickup is 0\.5/);
  assert.match(landingProblem(hook({ valid: false, issues: ['downbeat_past_end'] }), '7-auto-0', BEST_TAG, wanted) ?? '', /downbeat_past_end/);
  assert.match(landingProblem(analysis(), '7-auto-0', BEST_TAG, wanted) ?? '', /not in the song/);
  assert.match(landingProblem(hook({}), '7-auto-0', ALTERNATE_TAG, wanted) ?? '', /not in the song/, 'a mark is checked as the hook of its own tag');
});

// ---------------------------------------------------------------------------------------------- alternate and reserve hooks (D643)
const FIVE = [...CANDIDATES, candidate(3, 80), candidate(4, 100)];
/** A role on candidate k where it lands now (or `landing`), as the page does; the result's file. */
function marked(a: AuditionAnalysis, o: Override, k: number, landing?: Landing, tag: typeof ALTERNATE_TAG | typeof RESERVE_TAG | null = ALTERNATE_TAG): Override {
  const r = mark(a, o, FIVE, FIVE[k], landing ?? landingOf(a, o, FIVE[k]), tag);
  assert.ok(r);
  return r;
}

test('Save two alternates and two reserves, where they land; it never counts as the approval', () => {
  const a = analysis({ bars: 60 });
  let o = marked(a, PROVISIONAL, 1);
  o = marked(a, o, 3, { beat: moveByBars(a, landingOf(a, o, FIVE[3]), -1).beat, pickupBeats: 1 });
  o = marked(a, o, 2, undefined, RESERVE_TAG);
  o = marked(a, o, 4, undefined, RESERVE_TAG);
  assert.deepEqual(o.autoHooks, {
    ...PROVISIONAL.autoHooks,
    '7-auto-1': { tag: ALTERNATE_TAG, downbeatSec: 40 }, '7-auto-3': { tag: ALTERNATE_TAG, downbeatSec: 78 },
    '7-auto-2': { tag: RESERVE_TAG, downbeatSec: 60 }, '7-auto-4': { tag: RESERVE_TAG, downbeatSec: 100 },
  });
  assert.deepEqual(o.hookPickupBeats, { '7-main-1': 1 }, 'the pickup under the id analyze.py gives the later alternate');
  assert.deepEqual(landingOf(a, o, FIVE[3]), { beat: 156, pickupBeats: 1 }, 'opened again, it is heard where it was marked');
  assert.deepEqual(FIVE.map((c) => candidateState(o, c.id)), [null, 'alternate', 'reserve', 'alternate', 'reserve']);
  assert.equal(statusOf(row(), o), 'todo', 'marks are no approval');
  assert.equal(statusOf(row(), approve(a, o, FIVE[0], landingOf(a, o, FIVE[0]))), 'approved');
  assert.ok(isOverride(o));
});

test('Remove extra unmarks one, X turns it down, Enter makes it the best hook; the pickups follow their hooks', () => {
  const a = analysis({ bars: 60 });
  let o = marked(a, approve(a, PROVISIONAL, FIVE[0], { beat: 40, pickupBeats: 0.5 }), 1, { beat: 80, pickupBeats: 1 });
  o = marked(a, o, 2, { beat: 120, pickupBeats: 1.5 });
  assert.deepEqual(o.hookPickupBeats, { '7-best-0': 0.5, '7-main-0': 1, '7-main-1': 1.5 });
  const unmarked = marked(a, o, 1, undefined, null);
  assert.deepEqual([candidateState(unmarked, FIVE[1].id), unmarked.hookPickupBeats], [null, { '7-best-0': 0.5, '7-main-0': 1.5 }], 'the other alternate is main-0 now, with its pickup');
  const turnedDown = reject(a, o, FIVE, FIVE[2].id).override;
  assert.deepEqual([candidateState(turnedDown, FIVE[2].id), turnedDown.hookPickupBeats], ['rejected', { '7-best-0': 0.5, '7-main-0': 1 }]);
  const best = approve(a, o, FIVE[1], landingOf(a, o, FIVE[1]));
  assert.deepEqual(best.autoHooks, { '7-auto-1': { tag: BEST_TAG, downbeatSec: 40, confirmedByUser: true }, '7-auto-2': { tag: ALTERNATE_TAG, downbeatSec: 60 } }, 'the old best goes, as before');
  assert.deepEqual(best.hookPickupBeats, { '7-best-0': 1, '7-main-0': 1.5 });
  assert.equal(marked(a, turnedDown, 2).autoHooksRejected, undefined, 'marking a turned down one takes it back');
});

test('a hand tag of the tag is counted first; a pickup left by a hook that went never passes to another', () => {
  const a = analysis({ bars: 60, hooks: [{ id: '7-main-0', tag: ALTERNATE_TAG, valid: true, downbeatSec: 10, downbeatIndex: 5, pickupSec: 0 }] });
  // As tools/prep/tests/test_hooks_auto.py has analyze.py number them.
  const autoHooks = {
    '7-auto-3': { tag: RESERVE_TAG, downbeatSec: 100 }, '7-auto-2': { tag: ALTERNATE_TAG, downbeatSec: 80 }, '7-auto-0': { tag: BEST_TAG, downbeatSec: 40 }, '7-auto-1': { tag: ALTERNATE_TAG, downbeatSec: 60 },
  };
  assert.deepEqual(Object.fromEntries(autoHookIds(a, autoHooks)), { '7-auto-0': '7-best-0', '7-auto-1': '7-main-1', '7-auto-2': '7-main-2', '7-auto-3': '7-secondary-0' });
  const o = marked(a, { ...PROVISIONAL, hookPickupBeats: { '7-main-0': 2, '7-main-1': 1 } }, 1);
  assert.deepEqual(o.hookPickupBeats, { '7-main-0': 2 }, 'the hand tag keeps its own; a stale one under the new id goes');
});

test('roles can be chosen directly, updated in place and never demote an existing alternate implicitly', () => {
  const a = analysis({ bars: 60 });
  let o = marked(a, PROVISIONAL, 1, undefined, RESERVE_TAG);
  assert.equal(candidateState(o, FIVE[1].id), 'reserve');
  o = marked(a, o, 1);
  o = marked(a, o, 2);
  assert.equal(mark(a, o, FIVE, FIVE[3], landingOf(a, o, FIVE[3]), ALTERNATE_TAG), null);
  o = marked(a, o, 1, { beat: 88, pickupBeats: 1 });
  assert.equal(landingOf(a, o, FIVE[1]).beat, 88);
  o = marked(a, o, 2, undefined, RESERVE_TAG);
  assert.deepEqual(FIVE.map((c) => candidateState(o, c.id)), [null, 'alternate', 'reserve', null, null]);
});

test('Choosing alternate on the best hook leaves the next free candidate as the best meanwhile, provisionally; with none free it refuses', () => {
  const a = analysis({ bars: 60 });
  const r = mark(a, PROVISIONAL, FIVE, FIVE[0], landingOf(a, PROVISIONAL, FIVE[0]), ALTERNATE_TAG);
  assert.deepEqual(r?.autoHooks, { '7-auto-0': { tag: ALTERNATE_TAG, downbeatSec: 20 }, '7-auto-1': { tag: BEST_TAG, downbeatSec: 40, provisional: true } });
  const all = { autoHooks: { '7-auto-0': { tag: BEST_TAG, downbeatSec: 20 } }, autoHooksRejected: ['7-auto-1', '7-auto-2'] };
  assert.equal(mark(a, all, CANDIDATES, CANDIDATES[0], landingOf(a, all, CANDIDATES[0]), ALTERNATE_TAG), null);
  // A rejection of the best never takes a marked candidate for its stand-in.
  const withMark = marked(a, PROVISIONAL, 1);
  assert.deepEqual(reject(a, withMark, FIVE, '7-auto-0').override.autoHooks, { '7-auto-1': { tag: ALTERNATE_TAG, downbeatSec: 40 }, '7-auto-2': { tag: BEST_TAG, downbeatSec: 60, provisional: true } });
});

test('a mark a beat off moves the song’s bars and its other hooks, as an approval does; the page then decides on those bars', () => {
  const a = analysis({ bars: 60 });
  const best = approve(a, PROVISIONAL, FIVE[0], landingOf(a, PROVISIONAL, FIVE[0]));
  const o = marked(a, best, 1, moveByBeats(a, landingOf(a, best, FIVE[1]), 1));
  assert.deepEqual([o.downbeatShiftBeats, o.autoHooks], [1, { '7-auto-0': { tag: BEST_TAG, downbeatSec: 20.5, confirmedByUser: false }, '7-auto-1': { tag: ALTERNATE_TAG, downbeatSec: 40.5 } }]);
  // The Mac app derives nothing: the page's song moves onto the file's bars, so the next mark is on them too.
  const on = onBars(a, o);
  assert.equal(on.downbeats[0], 0.5);
  assert.equal(landingSec(on, landingOf(on, o, FIVE[2])), 60.5);
  const next = marked(on, o, 2);
  assert.deepEqual([next.downbeatShiftBeats, next.autoHooks?.['7-auto-2']], [1, { tag: ALTERNATE_TAG, downbeatSec: 60.5 }]);
  assert.equal(onBars(on, PROVISIONAL).downbeats[0], 0, 'undone, the bars go back');
  assert.equal(onBars(a, best), a, 'the same bars: the same song');
});

test('an override is written without its empty fields, whatever else it holds kept', () => {
  assert.deepEqual(withoutEmpty({ note: null, autoHooks: {}, autoHooksRejected: [], exclude: false, downbeatShiftBeats: 0, other: 'x' }), { exclude: false, downbeatShiftBeats: 0, other: 'x' });
  assert.ok(!isOverride({ reviewLater: 'yes' }));
});

test('pan and zoom keep a pointer anchor and clamp to the song', () => {
  const view = frameAt(300, 100, 24);
  assert.deepEqual(view, { from: 92, to: 116 });
  assert.deepEqual(zoomSpan(view, 300, 0.5, 0.25), { from: 95, to: 107 });
  assert.deepEqual(frameAt(300, -10, 24), { from: 0, to: 24 });
  assert.deepEqual(frameAt(300, 305, 24), { from: 276, to: 300 });
  assert.deepEqual(zoomSpan(view, 300, 100, 0.25), { from: 0, to: 300 });
  assert.deepEqual(zoomSpan(view, 300, 0, 0), { from: 92, to: 92.5 });
});

test('a key runs its action with exactly its modifiers; ⌘Z undoes, and the browser keeps the rest', () => {
  const ran: string[] = [];
  const actions: KeyAction[] = [{ key: 'arrowleft', run: () => ran.push('seek') }, { key: 'arrowleft', shift: true, run: () => ran.push('bar') }, { key: 'r', run: () => ran.push('again') }];
  const press = (key: string, mods: Partial<KeyboardEvent> = {}) => actionFor({ key, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, target: null, ...mods } as KeyboardEvent, actions, () => ran.push('undo'))?.();
  press('ArrowLeft');
  press('ArrowLeft', { shiftKey: true });
  press('ArrowLeft', { altKey: true });
  press('R');
  press('r', { metaKey: true });
  press('z', { metaKey: true });
  assert.deepEqual(ran, ['seek', 'bar', 'again', 'undo']);
});

test('a beat’s nudge is told in bars and beats, without moving the waveform', () => {
  const a = analysis({ bars: 60 });
  const home: Landing = { beat: 40, pickupBeats: 0 };
  const on = moveByBeats(a, home, 1);
  assert.equal(offsetBeats(home, on), 1);
  assert.equal(offsetWords(offsetBeats(home, on), 4), '+1 beat');
  assert.deepEqual([-1, -4, 6, -9, 8, 0].map((n) => offsetWords(n, 4)), ['−1 beat', '−1 bar', '+1 bar 2 beats', '−2 bars 1 beat', '+2 bars', '']);
  assert.deepEqual(barLines(a, on, 19, 23).map((l) => l.sec), [20.5, 22.5], 'the hook’s bar starts on it');
});

test('L plays three clicks and the music alone on four, even with ordinary marks enabled', () => {
  const cue = { from: 18.9, landing: 20, beatSec: 0.5, beatsPerBar: 4 };
  for (const marks of [false, true]) {
    for (const beatsPerBar of [3, 4, 6]) {
      assert.deepEqual(cueStart({ ...cue, beatsPerBar, fromSilence: true }, marks),
        { offset: 20, delay: 1.55, count: [18.5, 19, 19.5], bell: false });
    }
    assert.deepEqual(cueStart(cue, marks), { offset: 18.9, delay: 0.05, count: marks ? [18, 18.5, 19, 19.5] : [], bell: marks });
  }
});

test('the preview keeps a longer pickup, clamped to the start', () => {
  const a = analysis();
  assert.equal(runUpFrom(a, {beat: 40, pickupBeats: 2}), 18.9);
  assert.equal(runUpFrom(a, {beat: 0, pickupBeats: 0}), 0);
});

test('a measured grid follows a beat correction and leaves the original grid intact on undo', () => {
  const a = analysis();
  const o = { ...PROVISIONAL, fixedGrid: { bpm: 120, downbeatSec: 20 } };
  const reviewed = approve(a, o, CANDIDATES[0], { beat: 41, pickupBeats: 0 });
  assert.deepEqual(reviewed.fixedGrid, { bpm: 120, downbeatSec: 20.5 });
  assert.equal(onBars(a, reviewed).downbeats[10], 20.5);
  assert.equal(onBars(a, o).downbeats[10], 20);
});

test('recording-specific suggestions open before a provisional pick but never replace a human decision', () => {
  const a = analysis({ bars: 100 });
  a.source.sha256 = 'c2664e1d500b1f7640ad5bdf68f4ab46297877d16d797ef455ff731e80a3cf19';
  const list = reviewCandidates(a, CANDIDATES);
  assert.equal(list[0].label, 'AI pick');
  assert.equal(landingOf(a, PROVISIONAL, list[0]).pickupBeats, 1);
  assert.equal(firstCandidate(PROVISIONAL, list), 0);
  assert.equal(statusOf(row(), PROVISIONAL), 'todo');
  assert.equal(firstCandidate({ ...PROVISIONAL, autoHooksRejected: [list[0].id] }, list), 1);
  const reserve = list.find((c) => c.suggestedTag === RESERVE_TAG)!;
  const kept = mark(a, PROVISIONAL, list, reserve, landingOf(a, {}, reserve), RESERVE_TAG)!;
  assert.equal(candidateState(kept, reserve.id), 'reserve');
  assert.equal(statusOf(row(), kept), 'todo');
  const chosen = approve(a, kept, CANDIDATES[1], landingOf(a, {}, CANDIDATES[1]));
  assert.equal(firstCandidate(chosen, list), list.indexOf(CANDIDATES[1]));
  assert.equal(statusOf(row(), chosen), 'approved');
  assert.equal(reviewCandidates(analysis(), CANDIDATES), CANDIDATES);
});

test('a vocal entrance is independent of the pickup, never after it or on a stale landing', () => {
  const a = analysis();
  const landing = { beat: 40, pickupBeats: 2 };
  assert.ok(voiceFits(a, landing, 18.5));
  assert.ok(!voiceFits(a, landing, 19.1));
  assert.ok(!voiceFits(a, moveByBars(a, landing, -1), 18.5));
  assert.ok(!voiceFits(a, landing, 1));
  const hookCues = { '7-auto-0': { voiceSec: 18.5, note: 'voice' } };
  assert.deepEqual(approve(a, { ...PROVISIONAL, hookCues }, CANDIDATES[0], landing).hookCues, hookCues);
  assert.ok(!isOverride({ hookCues: { x: { voiceSec: 'bad' } } }));
});

test('a cued ghost starts on the vocal, never late, and observes key compatibility in the show', () => {
  const args = { T: 10, pickupAt: 9, gapStart: 8.5, gB: { beat: 0.5, bar: 2, bpb: 4 }, bar: 2, minStart: 5, phase: 'mid' as const, rng: () => 0.5, keysMatch: true, cueAt: 6.25 };
  const ghost = ghostLayer(args);
  const lane = ghost?.events.find((e) => e.kind === 'stemLane');
  assert.equal(lane?.at, 6.25);
  assert.equal(lane?.until, 8.5);
  assert.equal(ghost?.voice, true);
  assert.equal(ghostLayer({ ...args, keysMatch: false })?.voice, false);
  assert.equal(ghostLayer({ ...args, voice: false })?.voice, false);
  assert.equal(ghostLayer({ ...args, cueAt: 4.9 }), null);
  assert.equal(ghostLayer({ ...args, cueAt: 8.6 }), null);
});
