// The quick review of the hooks, apart from the page and the sound: which songs are left, what each key does to a song's
// overrides file, and where a nudged hook lands. The files are the ones the song page writes (override.ts): an approval
// is the candidate's `autoHooks` entry, tagged best and no longer provisional, so each song keeps one best hook (U56 b);
// a mark is one tagged as an alternate or a reserve hook (D643).
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
import type { AuditionAnalysis, AuditionHook, IndexRow } from './song-data.ts';
import { withoutEmpty, type AutoHookDecision, type HookCandidate, type Override } from './override.ts';

// ---------------------------------------------------------------------------------------------- the songs
/** `todo`: its hook is nobody's choice yet (the bulk-approved one plays meanwhile); `out`: excluded from the show. */
export type SongStatus = 'todo' | 'later' | 'approved' | 'out';

const isBest = (d: AutoHookDecision) => d.tag === BEST_TAG;

export function statusOf(row: Pick<IndexRow, 'hooks' | 'excluded'>, override: Override): SongStatus {
  if (override.exclude ?? row.excluded) return 'out';
  if (override.reviewLater) return 'later';
  const best = Object.values(override.autoHooks ?? {}).filter(isBest);
  if (best.length) return best.some((d) => !d.provisional) ? 'approved' : 'todo';
  // No automatic hook approved: a hand tag (songs.json) is the user's choice.
  return row.hooks.some((h) => h.tag === BEST_TAG && h.valid && !h.provisional) ? 'approved' : 'todo';
}

export type Filter = 'todo' | 'later' | 'all';
export const FILTERS: readonly Filter[] = ['todo', 'later', 'all'];
export const matches = (filter: Filter, status: SongStatus): boolean => filter === 'all' || filter === status;

export interface Progress {
  approved: number;
  later: number;
  todo: number;
  /** The songs the show can play (the excluded ones are nobody's to review). */
  total: number;
}

export function progressOf(statuses: Iterable<SongStatus>): Progress {
  const n = { approved: 0, later: 0, todo: 0, out: 0 };
  for (const s of statuses) n[s]++;
  return { approved: n.approved, later: n.later, todo: n.todo, total: n.approved + n.later + n.todo };
}

/** The first song in the filter after `from` (or before it, `step` −1), round the list's end; never `from` itself. */
export function nextSong(ids: readonly number[], statuses: ReadonlyMap<number, SongStatus>, filter: Filter, from: number | null, step: 1 | -1 = 1): number | null {
  const at = from == null ? (step === 1 ? -1 : ids.length) : ids.indexOf(from);
  for (let k = 1; k <= ids.length; k++) {
    const id = ids[(((at + step * k) % ids.length) + ids.length) % ids.length];
    if (id === from) continue;
    if (matches(filter, statuses.get(id) ?? 'todo')) return id;
  }
  return null;
}

/** Where a session starts: the asked song, else the last one seen while it still needs a decision, else the next that does. */
export function startSong(ids: readonly number[], statuses: ReadonlyMap<number, SongStatus>, { asked, last }: { asked: number | null; last: number | null }): number | null {
  if (asked != null && ids.includes(asked)) return asked;
  const seen = last != null && ids.includes(last) ? last : null;
  if (seen != null && statuses.get(seen) === 'todo') return seen;
  return nextSong(ids, statuses, 'todo', seen) ?? seen ?? ids[0] ?? null;
}

// ---------------------------------------------------------------------------------------------- the landing
/** Where a candidate lands: a beat of the song (an index of its analysis's beats) and the pickup heard before it. */
export interface Landing {
  beat: number;
  pickupBeats: number;
}

export const PICKUP_STEP_BEATS = 0.5;
export const MAX_PICKUP_BEATS = 2;

const last = <T>(list: readonly T[]): number => list.length - 1;
const clampIndex = (i: number, list: readonly unknown[]): number => Math.min(last(list), Math.max(0, i));

/** The index of the value of an ascending list nearest to `x`. */
export function nearest(list: readonly number[], x: number): number {
  let lo = 0;
  let hi = last(list);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && x - list[lo - 1] <= list[lo] - x ? lo - 1 : lo;
}

/** The downbeats as beat indexes (analyze.py writes them; an older file has none: found from their times). */
const downbeatBeats = (a: AuditionAnalysis): readonly number[] => a.downbeatBeatIndex ?? a.downbeats.map((d) => nearest(a.beats, d));

/** The song's bar phase as a file gives it, in beats (analyze.py: its `downbeatShiftBeats`, else 2 where the tags chose it). */
const phaseOf = (a: AuditionAnalysis, o: { downbeatShiftBeats?: number | null } | null | undefined): number =>
  o?.downbeatShiftBeats ?? (a.flags?.includes('auto_phase_from_tags') ? 2 : 0);

/**
 * The song on the bars its file has now. The analysis was derived from the file as it was then (the Mac app's review
 * server never derives, D630, and the relay derives behind), so a decision that moved the bars moves them here at once,
 * for the song's next decisions too, and undo moves them back.
 */
export function onBars(a: AuditionAnalysis, override: Override): AuditionAnalysis {
  const delta = phaseOf(a, override) - phaseOf(a, a.override);
  if (!delta) return a;
  const downbeatBeatIndex = downbeatBeats(a).map((d) => d + delta).filter((d) => d >= 0 && d < a.beats.length);
  return { ...a, downbeatBeatIndex, downbeats: downbeatBeatIndex.map((d) => a.beats[d]), override: { ...a.override, downbeatShiftBeats: override.downbeatShiftBeats ?? null } };
}

/** The bar a beat is in, and how many beats after its downbeat (negative before the first one). */
function barOf(a: AuditionAnalysis, beat: number): { bar: number; offset: number } {
  const downs = downbeatBeats(a);
  let bar = downs.findLastIndex((d) => d <= beat);
  if (bar < 0) bar = 0;
  return { bar, offset: beat - downs[bar] };
}

/** How many beats the song's bars move so that `beat` starts one: 0 on a downbeat, else from the nearer downbeat. */
export function barShift(a: AuditionAnalysis, beat: number): number {
  const downs = downbeatBeats(a);
  const { bar, offset } = barOf(a, beat);
  const next = downs[bar + 1];
  return next != null && next - beat < offset ? beat - next : offset;
}

/**
 * Where a candidate lands as the song's file stands: where it was approved, else its own place, on the downbeat nearest
 * to it (the bars may have moved since the detection, with another candidate's approval or on the song page).
 */
export function landingOf(a: AuditionAnalysis, override: Override, candidate: HookCandidate): Landing {
  const placed = override.autoHooks?.[candidate.id];
  if (!placed || placed.provisional) return { beat: downbeatBeats(a)[nearest(a.downbeats, candidate.downbeatSec)], pickupBeats: 0 };
  const hookId = autoHookIds(a, override.autoHooks).get(candidate.id) ?? '';
  return { beat: nearest(a.beats, placed.downbeatSec), pickupBeats: override.hookPickupBeats?.[hookId] ?? 0 };
}

export const landingSec = (a: AuditionAnalysis, { beat }: Landing): number => a.beats[clampIndex(beat, a.beats)];

export const moveByBeats = (a: AuditionAnalysis, landing: Landing, beats: number): Landing => ({ ...landing, beat: clampIndex(landing.beat + beats, a.beats) });

/** A bar earlier or later, on the same beat of it. */
export function moveByBars(a: AuditionAnalysis, landing: Landing, bars: number): Landing {
  const downs = downbeatBeats(a);
  const { bar, offset } = barOf(a, landing.beat);
  const to = bar + bars;
  if (to < 0 || to >= downs.length) return landing;
  return { ...landing, beat: clampIndex(downs[to] + offset, a.beats) };
}

/** On the downbeat nearest to a moment of the song («hook here»). */
export const moveTo = (a: AuditionAnalysis, landing: Landing, sec: number): Landing => ({ ...landing, beat: downbeatBeats(a)[nearest(a.downbeats, sec)] });

/** What a drop on the bars' picture snaps to: the bars as they stand with the hook (`bar`), or any beat (`beat`, ⌥). */
export type Snap = 'bar' | 'beat';

/**
 * Where the hook lands when the wave is dropped with `sec` under the hook line: on the nearest bar line of the picture
 * (the song's bars as the landing has them, so a hook a beat off stays a beat off, as ⇧← ⇧→ keep it), or on the
 * nearest beat (the bars then move with it, as ⌥← ⌥→ move them). The pickup stays.
 */
export function snapTo(a: AuditionAnalysis, landing: Landing, sec: number, snap: Snap): Landing {
  if (snap === 'beat') return { ...landing, beat: nearest(a.beats, sec) };
  const shift = barShift(a, landing.beat);
  const downs = downbeatBeats(a).map((d) => d + shift).filter((d) => d >= 0 && d < a.beats.length);
  if (!downs.length) return landing;
  return { ...landing, beat: downs[nearest(downs.map((d) => a.beats[d]), sec)] };
}

/**
 * The song second under the hook line while the wave is dragged: the wave follows the pointer, so dragging it to the
 * left brings later music under the line. `secPerPx` is the picture's scale; never off the song.
 */
export const dragSec = (startSec: number, dxPx: number, secPerPx: number, durationSec: number): number =>
  Math.min(durationSec, Math.max(0, startSec - dxPx * secPerPx));

/** How far a landing is from another one, in beats of the song (positive: later). */
export const offsetBeats = (from: Landing, to: Landing): number => to.beat - from.beat;

/** That distance in words, in bars and beats: «+1 beat», «−2 bars», «+1 bar 2 beats»; empty when none. */
export function offsetWords(beats: number, beatsPerBar: number): string {
  if (beats === 0) return '';
  const n = Math.abs(beats);
  const bars = Math.floor(n / beatsPerBar);
  const rest = n % beatsPerBar;
  const parts = [bars ? `${bars} ${bars === 1 ? 'bar' : 'bars'}` : '', rest ? `${rest} ${rest === 1 ? 'beat' : 'beats'}` : ''].filter(Boolean);
  return `${beats > 0 ? '+' : '−'}${parts.join(' ')}`;
}

/** How far the song's bars are moved for this landing, in seconds (the bars' picture slides its lines by it). */
export function gridShiftSec(a: AuditionAnalysis, landing: Landing): number {
  const shift = barShift(a, landing.beat);
  const beat = clampIndex(landing.beat, a.beats);
  return shift === 0 ? 0 : a.beats[beat] - a.beats[clampIndex(beat - shift, a.beats)];
}

export const changePickup = (landing: Landing, steps: number): Landing => ({
  ...landing, pickupBeats: Math.min(MAX_PICKUP_BEATS, Math.max(0, landing.pickupBeats + steps * PICKUP_STEP_BEATS)),
});

export const sameLanding = (x: Landing, y: Landing): boolean => x.beat === y.beat && x.pickupBeats === y.pickupBeats;

/** The bar's length at the landing, from the bars before it (as hooks.py's barSecLocal, over 4 bars). */
export function barSecAt(a: AuditionAnalysis, landing: Landing): number {
  const { bar } = barOf(a, landing.beat);
  const from = Math.max(0, bar - 4);
  return bar > from ? (a.downbeats[bar] - a.downbeats[from]) / (bar - from) : a.tempo.barSecMedian;
}

/** The song's bars before the landing to hear first: whole bars, at least `minSec`. */
export function runUpBars(a: AuditionAnalysis, landing: Landing, minSec = 3.5): number {
  return Math.max(1, Math.ceil(minSec / barSecAt(a, landing) - 0.05));
}

/** Where the review starts playing: the run-up's bars before the landing, or the song's start. */
export const runUpFrom = (a: AuditionAnalysis, landing: Landing): number => Math.max(0, landingSec(a, landing) - runUpBars(a, landing) * barSecAt(a, landing));

/** A bar line of the picture: the hook's bar is 0, and every fourth from it starts a phrase. */
export interface BarLine {
  sec: number;
  fromHook: number;
  phrase: boolean;
}

/** The bar lines between two moments, counted from the landing, on the bars as they would be with it (barShift). */
export function barLines(a: AuditionAnalysis, landing: Landing, from: number, to: number): BarLine[] {
  const shift = barShift(a, landing.beat);
  const downs = downbeatBeats(a).map((d) => d + shift).filter((d) => d >= 0 && d < a.beats.length);
  const hookBar = downs.indexOf(landing.beat);
  return downs.flatMap((d, i) => {
    const sec = a.beats[d];
    const fromHook = i - hookBar;
    return sec < from || sec > to ? [] : [{ sec, fromHook, phrase: fromHook % 4 === 0 }];
  });
}

// ---------------------------------------------------------------------------------------------- the decisions
/** How many alternate hooks a song keeps: its marks beyond them are reserve hooks (D643). */
export const ALTERNATES = 2;

/**
 * The ids analyze.py gives the song's automatic hooks (tools/prep/steps/hooks.py with_auto_hooks, snap_hooks):
 * «<song>-<tag>-<n>», counted per tag after the song's hand tags, in time order. A hook's pickup is kept under its id
 * (`hookPickupBeats`), as the song page keeps every hook's.
 */
export function autoHookIds(a: AuditionAnalysis, autoHooks: Override['autoHooks']): Map<string, string> {
  const next = new Map<string, number>();
  const ids = new Map<string, string>();
  for (const [candidate, { tag }] of Object.entries(autoHooks ?? {}).sort(([, x], [, y]) => x.downbeatSec - y.downbeatSec)) {
    const n = next.get(tag) ?? a.hooks.filter((h) => h.tag === tag && !h.auto).length;
    next.set(tag, n + 1);
    ids.set(candidate, `${a.songId}-${tag}-${n}`);
  }
  return ids;
}

/**
 * The file with these automatic hooks, each pickup under the id its hook has among them now: the ids count a tag's hooks
 * in time order, so a mark, an unmark or a move renumbers the others. `pickups` sets some (0: none); the others keep
 * theirs, and a hook that goes takes its own with it.
 */
function withHooks(a: AuditionAnalysis, override: Override, autoHooks: Record<string, AutoHookDecision>, pickups: Record<string, number> = {}): Override {
  const before = autoHookIds(a, override.autoHooks);
  const after = autoHookIds(a, autoHooks);
  const beats = new Map([...before].map(([candidate, id]) => [candidate, override.hookPickupBeats?.[id] ?? 0]));
  for (const [candidate, n] of Object.entries(pickups)) beats.set(candidate, n);
  const auto = new Set([...before.values(), ...after.values()]);
  const others = Object.entries(override.hookPickupBeats ?? {}).filter(([id]) => !auto.has(id));
  const placed = [...after].flatMap(([candidate, id]): [string, number][] => {
    const n = beats.get(candidate) ?? 0;
    return n ? [[id, n]] : [];
  });
  return { ...override, autoHooks, hookPickupBeats: Object.fromEntries([...others, ...placed]) };
}

/** The candidate to hear first: the approved one (the bulk approval's is the top one), else the best not turned down. */
export function firstCandidate(override: Override, candidates: readonly HookCandidate[]): number {
  const approved = candidates.findIndex((c) => override.autoHooks?.[c.id]?.tag === BEST_TAG);
  if (approved >= 0) return approved;
  return Math.max(0, candidates.findIndex((c) => !override.autoHooksRejected?.includes(c.id)));
}

/** A candidate as the page labels it: the best hook (the user's, not the bulk approval's), marked, turned down, or none. */
export type CandidateState = 'best' | 'alternate' | 'reserve' | 'rejected' | null;
export function candidateState(override: Override, id: string): CandidateState {
  const placed = override.autoHooks?.[id];
  if (placed?.tag === ALTERNATE_TAG) return 'alternate';
  if (placed?.tag === RESERVE_TAG) return 'reserve';
  if (placed && isBest(placed) && !placed.provisional) return 'best';
  return override.autoHooksRejected?.includes(id) ? 'rejected' : null;
}

const isMark = (d: AutoHookDecision | undefined): d is AutoHookDecision => d?.tag === ALTERNATE_TAG || d?.tag === RESERVE_TAG;

const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/**
 * A candidate kept where it lands now, with this tag; for the best, any other best goes (one per song, D227's
 * provisional one included). A landing off the song's downbeats moves its bars with it (`downbeatShiftBeats`), and the
 * song's other hooks with the bars: a hook is always a downbeat (GLOSSARY: Hook), and the song plays on from there in
 * the same bars.
 */
function place(a: AuditionAnalysis, override: Override, id: string, landing: Landing, tag: string): Override {
  const shift = barShift(a, landing.beat);
  const bars = shift === 0 ? {} : shiftedBars(a, shift);
  const others = Object.entries(override.autoHooks ?? {}).filter(([other, d]) => other !== id && !(tag === BEST_TAG && isBest(d)))
    .map(([other, d]): [string, AutoHookDecision] => [other, { ...d, downbeatSec: round4(a.beats[clampIndex(nearest(a.beats, d.downbeatSec) + shift, a.beats)]) }]);
  const autoHooks = { ...Object.fromEntries(others), [id]: { tag, downbeatSec: round4(landingSec(a, landing)) } };
  return withoutEmpty({
    ...withHooks(a, override, autoHooks, { [id]: landing.pickupBeats }),
    ...bars,
    autoHooksRejected: (override.autoHooksRejected ?? []).filter((x) => x !== id),
    ...(tag === BEST_TAG ? { reviewLater: null } : {}),
  });
}

/** Approve a candidate where it lands now, as the song's best hook: a mark it had goes, and so does the old best. */
export const approve = (a: AuditionAnalysis, override: Override, candidate: HookCandidate, landing: Landing): Override =>
  place(a, override, candidate.id, landing, BEST_TAG);

/** The song's bars moved by `shift` beats more than the analysis has them now. */
function shiftedBars(a: AuditionAnalysis, shift: number): Pick<Override, 'downbeatShiftBeats'> {
  const flags = a.flags ?? [];
  // After an automatic halving the tags chose the phase (0 or 2 beats), unless the file says one: ours counts from 0.
  const now = a.override?.downbeatShiftBeats ?? (flags.includes('auto_phase_from_tags') ? 2 : 0);
  const value = now + shift;
  const halved = flags.some((f) => f.startsWith('auto_half_time'));
  return { downbeatShiftBeats: value === 0 && !halved ? null : value };
}

/** The first candidate neither kept nor turned down: the one that stands in for a best taken away. */
const freeCandidate = (override: Override, candidates: readonly HookCandidate[]): HookCandidate | null =>
  candidates.find((c) => !override.autoHooks?.[c.id] && !override.autoHooksRejected?.includes(c.id)) ?? null;

/** The song's best hook, provisionally, on the candidate's own downbeat (as hooks_auto.py --provisional picks it). */
const standIn = (a: AuditionAnalysis, c: HookCandidate): AutoHookDecision =>
  ({ tag: BEST_TAG, downbeatSec: round4(a.downbeats[nearest(a.downbeats, c.downbeatSec)]), provisional: true });

/** What «M» or ⇧M did, for the page to say. */
export interface MarkResult {
  override: Override;
  /** The tag the candidate has now (null: unmarked). */
  tag: string | null;
  /** Another alternate that became a reserve hook (⇧M beside two alternates). */
  demoted: string | null;
  /** The candidate that is the best hook meanwhile, when the mark took the best away. */
  standIn: string | null;
}

/**
 * «M»: a candidate marked where it lands now (kept as an approval is), as an alternate hook while the song has fewer
 * than two, else as a reserve hook; on a marked one, the mark goes. A mark that takes the song's best hook away leaves
 * the first free candidate standing in as it, provisionally (as a rejection does).
 * @returns null when the candidate is the best and every other one is kept or turned down
 */
export function mark(a: AuditionAnalysis, override: Override, candidates: readonly HookCandidate[], candidate: HookCandidate, landing: Landing): MarkResult | null {
  const placed = override.autoHooks ?? {};
  if (isMark(placed[candidate.id])) {
    const rest = Object.fromEntries(Object.entries(placed).filter(([id]) => id !== candidate.id));
    return { override: withoutEmpty(withHooks(a, override, rest)), tag: null, demoted: null, standIn: null };
  }
  const alternates = Object.values(placed).filter((d) => d.tag === ALTERNATE_TAG).length;
  const tag = alternates < ALTERNATES ? ALTERNATE_TAG : RESERVE_TAG;
  const marked = place(a, override, candidate.id, landing, tag);
  const wasBest = placed[candidate.id] != null && isBest(placed[candidate.id]);
  if (!wasBest) return { override: marked, tag, demoted: null, standIn: null };
  const free = freeCandidate(marked, candidates);
  if (!free) return null;
  const withStandIn = withHooks(a, marked, { ...marked.autoHooks, [free.id]: standIn(onBars(a, marked), free) });
  return { override: withoutEmpty(withStandIn), tag, demoted: null, standIn: free.id };
}

/**
 * ⇧M: a marked candidate from alternate to reserve hook or back, where it lands now. A song keeps two alternates: a
 * reserve made an alternate beside two others makes the higher-numbered of them a reserve hook.
 * @returns null when the candidate isn't marked
 */
export function switchMark(a: AuditionAnalysis, override: Override, candidates: readonly HookCandidate[], candidate: HookCandidate, landing: Landing): MarkResult | null {
  const was = override.autoHooks?.[candidate.id];
  if (!isMark(was)) return null;
  if (was.tag === ALTERNATE_TAG) return { override: place(a, override, candidate.id, landing, RESERVE_TAG), tag: RESERVE_TAG, demoted: null, standIn: null };
  const marked = place(a, override, candidate.id, landing, ALTERNATE_TAG);
  const number = (id: string) => {
    const i = candidates.findIndex((c) => c.id === id);
    return i < 0 ? candidates.length : i;
  };
  const alternates = Object.entries(marked.autoHooks ?? {}).filter(([id, d]) => id !== candidate.id && d.tag === ALTERNATE_TAG).map(([id]) => id);
  if (alternates.length < ALTERNATES) return { override: marked, tag: ALTERNATE_TAG, demoted: null, standIn: null };
  const demoted = alternates.reduce((x, y) => (number(y) > number(x) ? y : x));
  const placed = marked.autoHooks ?? {};
  const autoHooks = { ...placed, [demoted]: { ...placed[demoted], tag: RESERVE_TAG } };
  return { override: withoutEmpty(withHooks(a, marked, autoHooks)), tag: ALTERNATE_TAG, demoted, standIn: null };
}

/**
 * Turn a candidate down (and unmark it). The show always has a hook to land on: when it was the one playing (bulk-
 * approved or the user's), the first candidate neither kept nor turned down stands in meanwhile, provisionally (as
 * hooks_auto.py --provisional would pick it). With none left, the turned down one stays provisional until a place is
 * chosen by hand.
 * @returns the new file, and the next candidate to hear (null when all are turned down)
 */
export function reject(a: AuditionAnalysis, override: Override, candidates: readonly HookCandidate[], id: string): { override: Override; next: number | null } {
  const rejected = [...new Set([...(override.autoHooksRejected ?? []), id])];
  const left = candidates.findIndex((c) => !rejected.includes(c.id));
  const at = candidates.findIndex((c) => c.id === id);
  const after = candidates.findIndex((c, i) => i > at && !rejected.includes(c.id));
  const placed = Object.fromEntries(Object.entries(override.autoHooks ?? {}).filter(([other]) => other !== id));
  const wasPlaying = override.autoHooks?.[id] != null && isBest(override.autoHooks[id]);
  const stand = freeCandidate({ autoHooks: placed, autoHooksRejected: rejected }, candidates) ?? candidates[at];
  if (wasPlaying && stand && !Object.values(placed).some(isBest)) placed[stand.id] = standIn(a, stand);
  return {
    override: withoutEmpty({ ...withHooks(a, override, placed), autoHooksRejected: rejected }),
    next: after >= 0 ? after : left >= 0 ? left : null,
  };
}

/** Come back later: the song keeps the hook it has and leaves the list of songs still to review. */
export const later = (override: Override): Override => withoutEmpty({ ...override, reviewLater: true });

/** What's wrong with how a saved approval or mark was derived: it must land where the page said, with its pickup. */
export function landingProblem(derived: AuditionAnalysis, candidateId: string, tag: string, wanted: { sec: number; pickupBeats: number }): string | null {
  const hook = derived.hooks.find((h) => h.auto === candidateId && h.tag === tag);
  if (!hook) return 'the saved hook is not in the song’s hooks';
  if (!hook.valid) return `the hook can’t be played there (${(hook.issues ?? []).join(', ') || 'not valid'})`;
  const off = hook.downbeatSec - wanted.sec;
  if (Math.abs(off) > 0.02) return `it lands ${Math.abs(off).toFixed(2)} s ${off < 0 ? 'earlier' : 'later'} than approved`;
  if ((hook.pickupBeats ?? 0) !== wanted.pickupBeats) return `its pickup is ${hook.pickupBeats ?? 0} beats, not ${wanted.pickupBeats}`;
  return null;
}

// ---------------------------------------------------------------------------------------------- trying a hook
/** hooks.py's LOCAL_BARS: the bars before a hook whose median is its local bar. */
const LOCAL_BARS = 8;

/**
 * The song as it would be derived with this landing as its best hook (hooks.py snap_hooks), so a hook can be tried in a
 * transition before it is saved: its bars moved with it, and the hook in front of the ones it has. A landing the song
 * already has is that hook itself, with everything the prep measured there.
 */
export function withLanding(a: AuditionAnalysis, landing: Landing): { analysis: AuditionAnalysis; hook: AuditionHook } {
  const sec = landingSec(a, landing);
  const prepared = a.hooks.find((h) => h.valid && Math.abs(h.downbeatSec - sec) < 0.002 && (h.pickupBeats ?? 0) === landing.pickupBeats);
  if (prepared) return { analysis: a, hook: prepared };
  const shift = barShift(a, landing.beat);
  const downbeatBeatIndex = downbeatBeats(a).map((d) => d + shift).filter((d) => d >= 0 && d < a.beats.length);
  const downbeats = downbeatBeatIndex.map((d) => a.beats[d]);
  const bar = nearest(downbeats, sec);
  const before = downbeats.slice(Math.max(0, bar - LOCAL_BARS), bar + 1);
  const lengths = before.slice(1).map((d, i) => d - before[i]).sort((x, y) => x - y);
  const mid = lengths.length >> 1;
  const barSecLocal = lengths.length < 2 ? a.tempo.barSecMedian : lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
  const hook: AuditionHook = {
    id: `${a.songId}-try-${landing.beat * 10 + landing.pickupBeats * 2}`, tag: BEST_TAG, valid: true, downbeatSec: sec, downbeatIndex: bar, beatIndex: landing.beat,
    pickupBeats: landing.pickupBeats, pickupSec: Math.min(sec, (landing.pickupBeats * barSecLocal) / a.tempo.beatsPerBar), barSecLocal,
    ...(a.loudness?.gainToTargetDb == null ? {} : { gainToTargetDb: a.loudness.gainToTargetDb }),
  };
  return { analysis: { ...a, downbeats, downbeatBeatIndex, hooks: [hook, ...a.hooks] }, hook };
}
