// The hook editor's model, apart from the page and the sound: a song's hooks in their slots, its marks, and what each
// edit does to the song's file (data/repertoires/<repertoire>/overrides/<id>.json). Every edit takes the file and returns
// a new one, so undo is the file before it.
//
// A hook is one object: the moment the song lands, and its lead-in, how long before that a transition may bring the song
// in. Each keeps its own seconds: moving one never moves another. The song's bars follow its best hook (a hook is where a
// bar starts), and tools/prep/steps/hooks.py lands a `placed` hook exactly where it is, whatever the bars do.
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
import { PREVIOUS_HOOKS, type PreviousRole } from './previous.ts';
import type { AuditionAnalysis, AuditionHook, IndexRow } from './song-data.ts';
import { withoutEmpty, type AutoHookDecision, type HookCandidate, type Mark, type Override } from './override.ts';

// ---------------------------------------------------------------------------------------------- the slots
export type SlotKind = 'best' | 'alternate' | 'reserve';
export type SlotId = 'best' | `${'alternate' | 'reserve'}-${number}`;

/** The slots always shown (D643: a best hook, two alternates, and reserves without a limit: one more once all are taken). */
const FIXED: readonly SlotId[] = ['best', 'alternate-1', 'alternate-2', 'reserve-1'];
const TAGS: Readonly<Record<SlotKind, string>> = { best: BEST_TAG, alternate: ALTERNATE_TAG, reserve: RESERVE_TAG };

export const kindOf = (slot: SlotId): SlotKind => (slot === 'best' ? 'best' : slot.startsWith('alternate') ? 'alternate' : 'reserve');
const isSlotId = (x: string): x is SlotId => /^(best|alternate-[12]|reserve-[1-9]\d*)$/.test(x);

export interface PlacedHook {
  slot: SlotId;
  /** Where the song lands, in its own seconds. */
  sec: number;
  /** How long before `sec` a transition may start bringing it in; null: nobody set it, the suggestion plays. */
  leadInSec: number | null;
  /** A draft of the computer's, until the user places, moves, swaps or accepts it. */
  provisional: boolean;
  /** What a drafted moment is, in a few words. */
  what?: string;
  /** Transition types (recipe ids) the show never uses into this hook. */
  avoid: readonly string[];
}

export type Hooks = ReadonlyMap<SlotId, PlacedHook>;

export const MAX_LEAD_IN_SEC = 6;
const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/** The slots the page lists, in order: the fixed ones, every reserve taken, and an empty one once those are all taken. */
export function slotsOf(hooks: Hooks): SlotId[] {
  const slots = [...FIXED];
  // Up to the last one taken: moving or deleting an earlier reserve leaves an empty slot, and never hides a later hook.
  const last = Math.max(0, ...[...hooks.keys()].filter((s) => kindOf(s) === 'reserve').map((s) => Number(s.split('-')[1])));
  for (let n = 2; n <= last; n++) slots.push(`reserve-${n}`);
  if (slots.slice(3).every((s) => hooks.has(s))) slots.push(`reserve-${last + 1}`);
  return slots;
}

/**
 * A song's hooks as its file has them. A file from before the editor names them by candidate: its best, its `main` ones
 * and its `secondary` ones take the slots in song order (alternates beyond two become reserves).
 */
export function readHooks(songId: number, override: Override): Hooks {
  const hooks = new Map<SlotId, PlacedHook>();
  const older: [string, AutoHookDecision][] = [];
  const put = (slot: SlotId, d: AutoHookDecision) => hooks.set(slot, {
    slot, sec: d.downbeatSec, leadInSec: d.leadInSec ?? null, avoid: d.avoid ?? [], ...(d.what ? { what: d.what } : {}),
    provisional: d.provisional === true || (d.tag === BEST_TAG && d.confirmedByUser !== true),
  });
  for (const [id, d] of Object.entries(override.autoHooks ?? {})) {
    const slot = id.startsWith(`${songId}-`) ? id.slice(`${songId}-`.length) : '';
    if (d.placed && isSlotId(slot)) put(slot, d);
    else older.push([id, d]);
  }
  const free = (kind: 'alternate' | 'reserve', most: number) => {
    for (let n = 1; n <= most; n++) if (!hooks.has(`${kind}-${n}`)) return `${kind}-${n}` as const;
    return null;
  };
  for (const [, d] of older.sort(([, x], [, y]) => x.downbeatSec - y.downbeatSec)) {
    const slot: SlotId | null = d.tag === BEST_TAG
      ? (hooks.has('best') ? null : 'best')
      : (d.tag === ALTERNATE_TAG ? free('alternate', 2) : null) ?? free('reserve', Infinity);
    if (slot) put(slot, d);
  }
  return new Map([...hooks].sort(([x], [y]) => order(x) - order(y)));
}

/** Two hooks this close are the same moment: a song's hooks are all different ones. */
const SAME_HOOK_SEC = 2;
export const hookAt = (hooks: Hooks, sec: number): PlacedHook | null => [...hooks.values()].find((h) => Math.abs(h.sec - sec) < SAME_HOOK_SEC) ?? null;

const order = (slot: SlotId): number => ({ best: 0, alternate: 100, reserve: 200 })[kindOf(slot)] + (Number(slot.split('-')[1]) || 0);

/** The file with these hooks and nothing left of how it named them before (candidates, pickups, vocal cues, «later»). */
function writeHooks(songId: number, override: Override, hooks: Hooks): Override {
  const { hookCues: _cues, autoHooksRejected: _rejected, reviewLater: _later, hookPickupBeats: _pickups, ...kept } = override;
  const autoHooks = Object.fromEntries([...hooks.values()].map((h): [string, AutoHookDecision] => [`${songId}-${h.slot}`, {
    tag: TAGS[kindOf(h.slot)], downbeatSec: round4(h.sec), placed: true,
    ...(h.leadInSec == null ? {} : { leadInSec: round4(h.leadInSec) }),
    ...(h.avoid.length ? { avoid: [...h.avoid] } : {}),
    ...(h.what ? { what: h.what } : {}),
    ...(h.provisional ? { provisional: true } : h.slot === 'best' ? { confirmedByUser: true } : {}),
  }]));
  // An empty list of marks is the user's too: they cleared last year's (marksOf shows those while there is no list).
  return { ...withoutEmpty({ ...kept, autoHooks }), ...(kept.marks ? { marks: kept.marks } : {}) };
}

// ---------------------------------------------------------------------------------------------- the beats
/** The index of the value of an ascending list nearest to `x`. */
export function nearest(list: readonly number[], x: number): number {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && x - list[lo - 1] <= list[lo] - x ? lo - 1 : lo;
}

export const snap = (a: AuditionAnalysis, sec: number): number => (a.beats.length ? a.beats[nearest(a.beats, sec)] : sec);

/** `sec` moved by whole beats: from a beat to another, or the same distance on for a place between two. */
export function byBeats(a: AuditionAnalysis, sec: number, beats: number): number {
  const at = nearest(a.beats, sec);
  const to = Math.min(a.beats.length - 1, Math.max(0, at + beats));
  return Math.max(0, a.beats[to] + (sec - a.beats[at]));
}

const downbeatBeats = (a: AuditionAnalysis): readonly number[] => a.downbeatBeatIndex ?? a.downbeats.map((d) => nearest(a.beats, d));

/** How many beats the song's bars move so that the beat nearest to `sec` starts one, from the nearer downbeat. */
function barShift(a: AuditionAnalysis, sec: number): number {
  const beat = nearest(a.beats, sec);
  const downs = downbeatBeats(a);
  const d = downs[nearest(downs, beat)];
  return d == null ? 0 : beat - d;
}

const phaseOf = (a: AuditionAnalysis, o: { downbeatShiftBeats?: number | null } | null | undefined): number =>
  o?.downbeatShiftBeats ?? (a.flags?.includes('auto_phase_from_tags') ? 2 : 0);

/**
 * The song on the bars its file has now. The analysis was derived from the file as it was then (the Mac app's server
 * never derives, D630), so an edit that moved the bars moves them here at once, and undo moves them back.
 */
export function onBars(a: AuditionAnalysis, override: Override): AuditionAnalysis {
  const delta = override.fixedGrid ? barShift(a, override.fixedGrid.downbeatSec) : phaseOf(a, override) - phaseOf(a, a.override);
  if (!delta) return a;
  const downbeatBeatIndex = downbeatBeats(a).map((d) => d + delta).filter((d) => d >= 0 && d < a.beats.length);
  return { ...a, downbeatBeatIndex, downbeats: downbeatBeatIndex.map((d) => a.beats[d]), override: { ...a.override, downbeatShiftBeats: override.downbeatShiftBeats ?? null } };
}

/** The file with the song's bars starting on its best hook. `a` is the song on the file's bars (onBars). */
function barsOnBest(a: AuditionAnalysis, override: Override, hooks: Hooks): Override {
  const best = hooks.get('best');
  const shift = best && !best.provisional ? barShift(a, best.sec) : 0;
  if (!shift || !best) return override;
  // A measured grid takes precedence over downbeatShiftBeats in analyze.py.
  if (override.fixedGrid) return { ...override, fixedGrid: { ...override.fixedGrid, downbeatSec: round4(snap(a, best.sec)) } };
  // From the bars as prepared, not from where they are now: moved again and again, they never drift off the song's start.
  const now = phaseOf(a, a.override);
  const prepared = downbeatBeats(a).map((d) => d - now);
  const beat = nearest(a.beats, best.sec);
  const value = beat - prepared[nearest(prepared, beat)];
  const halved = (a.flags ?? []).some((f) => f.startsWith('auto_half_time'));
  return { ...override, downbeatShiftBeats: value === 0 && !halved ? null : value };
}

// ---------------------------------------------------------------------------------------------- the edits
/** What an edit reads: the song on its bars now, its file, and the detector's places (a deleted best falls back to one). */
export interface Song {
  analysis: AuditionAnalysis;
  override: Override;
  candidates: readonly HookCandidate[];
}

const inSong = (a: AuditionAnalysis, sec: number): number => Math.min(Math.max(0, a.source.durationSec - 1), Math.max(0, sec));

function save({ analysis, override }: Song, hooks: Hooks): Override {
  return writeHooks(analysis.songId, barsOnBest(analysis, override, hooks), hooks);
}

const hooksOf = (song: Song): Map<SlotId, PlacedHook> => new Map(readHooks(song.analysis.songId, song.override));

/** Put a slot's hook at `sec` (on the nearest beat, unless `free`): a new one, or the one it has, moved with its lead-in. */
export function place(song: Song, slot: SlotId, sec: number, { free = false, leadInSec }: { free?: boolean; leadInSec?: number } = {}): Override {
  const hooks = hooksOf(song);
  const now = hooks.get(slot);
  hooks.set(slot, {
    slot, sec: inSong(song.analysis, free ? sec : snap(song.analysis, sec)), provisional: false,
    leadInSec: now?.leadInSec ?? leadInSec ?? null, avoid: now?.avoid ?? [],
  });
  return save(song, hooks);
}

/** Set how early a transition may bring the song in; null goes back to the suggestion. */
export function setLeadIn(song: Song, slot: SlotId, leadInSec: number | null): Override {
  const hooks = hooksOf(song);
  const h = hooks.get(slot);
  if (!h) return song.override;
  hooks.set(slot, { ...h, leadInSec: leadInSec == null ? null : Math.min(MAX_LEAD_IN_SEC, h.sec, Math.max(0, leadInSec)) });
  return save(song, hooks);
}

/** Move a hook to another slot; the hook that was there takes its place. Into the best slot it's the user's choice. */
export function swap(song: Song, from: SlotId, to: SlotId): Override {
  const hooks = hooksOf(song);
  const x = hooks.get(from);
  const y = hooks.get(to);
  if (!x || from === to) return song.override;
  hooks.set(to, { ...x, slot: to, provisional: false });
  if (y) hooks.set(from, { ...y, slot: from }); // a draft stays one: the show won't play it from there until it's accepted
  else hooks.delete(from);
  return save(song, withBest(song, hooks));
}

/** Take a hook away. The show always needs a best one: the computer's pick stands in, provisionally. */
export function remove(song: Song, slot: SlotId): Override {
  const hooks = hooksOf(song);
  const gone = hooks.get(slot);
  if (!gone) return song.override;
  hooks.delete(slot);
  return save(song, withBest(song, hooks, gone.sec));
}

function withBest({ analysis, candidates }: Song, hooks: Map<SlotId, PlacedHook>, notAt?: number): Hooks {
  if (hooks.has('best')) return hooks;
  const taken = [...hooks.values()].map((h) => h.sec);
  const far = (c: HookCandidate) => [...taken, ...(notAt == null ? [] : [notAt])].every((sec) => Math.abs(sec - c.downbeatSec) > 1);
  const pick = candidates.find(far) ?? candidates[0];
  const sec = pick ? pick.downbeatSec : analysis.downbeats[0] ?? 0;
  return hooks.set('best', { slot: 'best', sec, leadInSec: null, provisional: true, avoid: [] });
}

/** The song's hooks are good as they are: every draft left in it is the user's now. */
export function accept(song: Song): Override {
  const hooks = hooksOf(song);
  if (![...hooks.values()].some((h) => h.provisional)) return song.override;
  for (const [slot, h] of hooks) hooks.set(slot, { ...h, provisional: false });
  return save(song, hooks);
}

/** A drafted hook, before anybody heard it. */
export interface DraftedHook { slot: SlotId; sec: number; leadInSec: number | null; what: string }

/** The file with these drafts in the slots nobody has filled; a best hook that was only the computer's gives way. */
export function withDrafts(song: Song, drafts: readonly DraftedHook[]): Override {
  const hooks = hooksOf(song);
  for (const d of drafts) {
    if (hooks.get(d.slot)?.provisional === false) continue;
    hooks.delete(d.slot);
    if (!hookAt(hooks, d.sec)) hooks.set(d.slot, { ...d, provisional: true, avoid: [] });
  }
  return save(song, hooks);
}

/** Never (or again) use this transition type into this hook. */
export function setAvoided(song: Song, slot: SlotId, type: string, avoided: boolean): Override {
  const hooks = hooksOf(song);
  const h = hooks.get(slot);
  if (!h || h.avoid.includes(type) === avoided) return song.override;
  hooks.set(slot, { ...h, avoid: avoided ? [...h.avoid, type] : h.avoid.filter((x) => x !== type) });
  return save(song, hooks);
}

// ---------------------------------------------------------------------------------------------- the marks
/** A guide the show never reads: «there may be a hook around here». */
export interface MarkView extends Mark {
  /** What it was in 2025, for last year's hooks. */
  was?: PreviousRole;
}

/** The song's marks: the ones saved, or last year's hooks until the first edit of them. */
export function marksOf(analysis: AuditionAnalysis, override: Override): readonly MarkView[] {
  if (override.marks) return override.marks;
  return (PREVIOUS_HOOKS[analysis.source.sha256 ?? ''] ?? []).map(([sec, leadInSec, was]) => ({ sec, leadInSec, was }));
}

/** Two marks this close are the same press. */
const SAME_MARK_SEC = 0.15;
const withMarks = (override: Override, marks: readonly MarkView[]): Override =>
  ({ ...override, marks: marks.map((m) => ({ ...m, sec: round4(m.sec) })).sort((x, y) => x.sec - y.sec) });

export function addMark({ analysis, override }: Song, sec: number): Override {
  const marks = marksOf(analysis, override);
  if (marks.some((m) => Math.abs(m.sec - sec) < SAME_MARK_SEC)) return override;
  return withMarks(override, [...marks, { sec: inSong(analysis, sec) }]);
}

export function moveMark({ analysis, override }: Song, index: number, sec: number): Override {
  return withMarks(override, marksOf(analysis, override).map((m, i) => (i === index ? { ...m, sec: inSong(analysis, sec) } : m)));
}

export function removeMark({ analysis, override }: Song, index: number): Override {
  return withMarks(override, marksOf(analysis, override).filter((_, i) => i !== index));
}

// ---------------------------------------------------------------------------------------------- the songs
/** `done`: its best hook is the user's. `marked`: marks or other hooks, but not that yet. `out`: not in the show. */
export type SongStatus = 'todo' | 'marked' | 'done' | 'out';

export function statusOf(row: Pick<IndexRow, 'id' | 'excluded'>, override: Override): SongStatus {
  if (override.exclude ?? row.excluded) return 'out';
  const hooks = readHooks(row.id, override);
  if (hooks.get('best')?.provisional === false) return 'done';
  return override.marks?.length || [...hooks.values()].some((h) => !h.provisional) ? 'marked' : 'todo';
}

// ---------------------------------------------------------------------------------------------- trying a hook
/**
 * The song with this hook as the prep would derive it, to try it in a transition at once. What the prep measured at the
 * same place (its level, its id for the separated parts) stays.
 */
export function withHook(a: AuditionAnalysis, { sec, avoid }: PlacedHook, leadInSec: number): { analysis: AuditionAnalysis; hook: AuditionHook } {
  const prepared = a.hooks.find((h) => h.valid && Math.abs(h.downbeatSec - sec) < 0.002);
  const bar = nearest(a.downbeats, sec);
  const hook: AuditionHook = {
    ...(prepared ?? {
      id: `${a.songId}-try-${Math.round(sec * 1000)}`, tag: BEST_TAG,
      ...(a.loudness?.gainToTargetDb == null ? {} : { gainToTargetDb: a.loudness.gainToTargetDb }),
    }),
    valid: true, downbeatSec: sec, downbeatIndex: bar, pickupBeats: 0, pickupSec: 0, barSecLocal: localBar(a.downbeats, bar, a.tempo.barSecMedian),
    leadInSec: Math.min(sec, leadInSec), avoid: [...avoid],
  };
  return { analysis: { ...a, hooks: [hook, ...a.hooks.filter((h) => h !== prepared)] }, hook };
}

/** hooks.py's bar at a hook: the median of the eight before it. */
function localBar(downbeats: readonly number[], bar: number, fallback: number): number {
  const before = downbeats.slice(Math.max(0, bar - 8), bar + 1);
  const lengths = before.slice(1).map((d, i) => d - before[i]).sort((x, y) => x - y);
  if (lengths.length < 2) return bar + 1 < downbeats.length ? downbeats[bar + 1] - downbeats[bar] : fallback;
  const mid = lengths.length >> 1;
  return lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
}
