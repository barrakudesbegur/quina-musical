// The round's hooks (D689): which moment of each song to come it lands on, planned over the whole known Queue. A song
// heard again takes a moment the room hasn't heard tonight, unlike its last one and unlike its neighbours', and the
// energy climbs to the next win. The best hook stays for the landings that matter: a first play, the Desgraciat, the
// Especial, a Suspense and the song that completes a card.
//
// What each hook is (its moment, kind, energy and how well it's known) was heard by a model and is kept in
// data/repertoires/<name>/moments.json, which tools/prep/analyze.py writes into the index's hooks. Without any, a song
// takes turns between its slots (hooks.ts pickHook, D643).
//
// Pure and exact: the cheapest way through every song to come (Viterbi), the same for the same Queue and landings.
import type { IndexHook, IndexSong } from '../analysis.ts';
import { HOOK_PLAN } from '../config.ts';
import { ALTERNATE_TAG, BEST_TAG } from './hook-tags.ts';
import { LANDING_TAGS, type HookLanding } from './hooks.ts';

/** What a hook does to the room (GLOSSARY.md › Anthem, Twist, Breather). */
export type RoomType = 'anthem' | 'twist' | 'breather';

/** A hook a landing may use, as far as the plan cares. */
export interface PlannedHook {
  id: string;
  tag: string;
  /** Hooks of a song with the same one feel like the same moment to the room. */
  moment: string;
  /** What it sounds like; null when nobody has listened. */
  feel: string | null;
  /** 1 (bare) to 5 (the full band). */
  energy: number;
  /** How sure the room is to know the song from it, 1 to 10. */
  known: number;
}

/** One landing to come. */
export interface SongToCome {
  songId: number;
  position: number;
  hooks: readonly PlannedHook[];
  /** It lands on its best hook whatever the plan: a first play tonight, or it completes a card. */
  best: boolean;
  /** A win may be near (the late and final Phases): an anthem, or the best. */
  near: boolean;
}

/** The kinds that sound alike side by side. */
const FEELS: Readonly<Record<string, string>> = Object.freeze({
  chorus: 'chorus', drop: 'groove', riff: 'groove', chant: 'chant', verse: 'verse', prechorus: 'verse', rap: 'talk', spoken: 'talk',
  bridge: 'bare', breakdown: 'bare', intro: 'bare', outro: 'bare',
});

export const roomType = ({ energy, known }: Pick<PlannedHook, 'energy' | 'known'>): RoomType =>
  energy <= HOOK_PLAN.breatherEnergy ? 'breather' : known >= HOOK_PLAN.anthem.known && energy >= HOOK_PLAN.anthem.energy ? 'anthem' : 'twist';

/** Somebody listened to this song's hooks. */
export const isNoted = (song: Pick<IndexSong, 'hooks'>): boolean => song.hooks.some((h) => h.known != null && h.energy != null);

const rank = (h: { tag: string }) => (LANDING_TAGS.indexOf(h.tag) + LANDING_TAGS.length) % LANDING_TAGS.length;
/** A hook nobody listened to (placed or moved by hand): a moment of its own, as its slot promises. */
const unheard = (tag: string) => (tag === BEST_TAG ? HOOK_PLAN.unheard.best : tag === ALTERNATE_TAG ? HOOK_PLAN.unheard.alternate : HOOK_PLAN.unheard.reserve);

/** An index song's hooks a landing may use: valid, and with `minTailSec` of the song left to hear (its best with less, as
 * a first play lands on it anyway); the best first, then the alternates and the reserves, each in song order. */
export function plannedHooks(song: Pick<IndexSong, 'hooks' | 'durationSec' | 'audibleEndSec'>, minTailSec: number = HOOK_PLAN.minTailSec): PlannedHook[] {
  const end = song.audibleEndSec ?? song.durationSec ?? Infinity;
  const usable = (tail: number) => song.hooks.filter((h): h is IndexHook & { tag: string } =>
    h.valid && h.tag != null && LANDING_TAGS.includes(h.tag) && (h.downbeatSec == null || h.downbeatSec < end - (h.tag === BEST_TAG ? 1 : tail)));
  const list = usable(minTailSec);
  return (list.length ? list : usable(1)).toSorted((a, b) => rank(a) - rank(b)).map((h) => ({
    id: h.id, tag: h.tag, moment: h.moment == null ? h.id : `at ${h.moment}`, feel: h.kind == null ? null : FEELS[h.kind] ?? h.kind,
    energy: h.energy ?? unheard(h.tag).energy, known: h.known ?? unheard(h.tag).known,
  }));
}

/** How loud the round wants to be at `position`: lower after its start or a win, full by the next one (`wins`, sorted). */
export function climbAt(position: number, wins: readonly number[]): number {
  const next = wins.find((w) => w >= position);
  if (next == null) return HOOK_PLAN.climb.to;
  const last = wins.findLast((w) => w < position) ?? -1;
  const { from, to, early } = HOOK_PLAN.climb;
  return from + (to - from) * Math.min(1, ((position - last) / Math.max(1, next - last)) * early);
}

/** What a hook costs its song: heard tonight (`heard`: the song's landings, oldest first), or like the last one. */
function songCost(hook: PlannedHook, heard: readonly PlannedHook[]): number {
  const { cost } = HOOK_PLAN;
  const ago = (same: (h: PlannedHook) => boolean) => heard.length - heard.findLastIndex(same);
  let sum = cost.unknown * (10 - hook.known) + (roomType(hook) === 'breather' ? cost.breather : 0);
  if (heard.some((h) => h.id === hook.id)) sum += cost.sameHook + cost.recentHook / ago((h) => h.id === hook.id);
  if (heard.some((h) => h.moment === hook.moment)) sum += cost.sameMoment + cost.recentMoment / ago((h) => h.moment === hook.moment);
  if (hook.feel != null && heard.at(-1)?.feel === hook.feel) sum += cost.likeItsLast;
  return sum;
}

/** What two hooks cost one after the other. */
function pairCost(a: PlannedHook, b: PlannedHook): number {
  const { cost } = HOOK_PLAN;
  let sum = 0;
  if (a.feel != null && a.feel === b.feel) sum += a.feel === 'chorus' ? cost.twoChoruses : cost.twoAlike;
  if (roomType(a) === 'breather' && roomType(b) === 'breather') sum += cost.twoBreathers;
  return sum;
}

/** The hooks song `s` may land on. */
function choices({ hooks, best, near }: SongToCome): readonly PlannedHook[] {
  const first = hooks.slice(0, 1); // its best, or what stands in for it
  if (best) return first;
  if (!near) return hooks;
  const anthems = hooks.filter((h) => roomType(h) === 'anthem');
  return anthems.length ? anthems : first;
}

/**
 * Every song to come and the hook it lands on.
 * @param songs    the rest of the Queue, in order
 * @param history  the landings counted tonight, oldest first
 * @param before   the hook of the song playing, the first one's neighbour (null at a round's start)
 * @param wins     the positions where the energy peaks: the songs that complete a card, or the round's expected end
 */
export function planRoundHooks({ songs, history, before, wins }: {
  songs: readonly SongToCome[]; history: readonly HookLanding[]; before: PlannedHook | null; wins: readonly number[];
}): Map<number, string> {
  const heard = new Map<number, PlannedHook[]>();
  const byId = new Map(songs.map((s) => [s.songId, new Map(s.hooks.map((h) => [h.id, h]))]));
  for (const l of history) {
    const hook = byId.get(l.songId)?.get(l.hookId);
    if (hook) heard.set(l.songId, [...(heard.get(l.songId) ?? []), hook]);
  }
  // From the last song back: what the rest of the round costs from each choice. So a plan made again after a landing
  // goes on as the one before it.
  const rows = songs.filter((s) => s.hooks.length).map((s) => ({ s, options: choices(s), rest: [] as number[] }));
  for (let i = rows.length - 1; i >= 0; i--) {
    const { s, options } = rows[i];
    const after = rows[i + 1];
    const target = climbAt(s.position, wins);
    rows[i].rest = options.map((h) => songCost(h, heard.get(s.songId) ?? []) + HOOK_PLAN.climb.cost * Math.abs(h.energy - target)
      + (after ? Math.min(...after.options.map((next, k) => pairCost(h, next) + after.rest[k])) : 0));
  }
  const plan = new Map<number, string>();
  let last = before;
  for (const { s, options, rest } of rows) {
    // On a tie the first listed: best, alternates, reserves.
    let pick = 0;
    const costs = options.map((h, k) => (last ? pairCost(last, h) : 0) + rest[k]);
    costs.forEach((c, k) => { if (c < costs[pick] - 1e-9) pick = k; });
    last = options[pick];
    plan.set(s.position, last.id);
  }
  return plan;
}
