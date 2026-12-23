// The hand fixes of a song, data/repertoires/<repertoire>/overrides/<id>.json, as the hook editor reads and writes them,
// and the automatic hook candidates (tools/prep/hooks_auto.py).
// tools/prep/analyze.py applies a file when the relay re-derives the song after a save. Unknown fields are kept as they
// are, so the editor never loses what another wrote.
import { isOverrideShape } from '@quina/protocol';
import { isRecord } from '../audio/loader.ts';

/** A hook of the song: its tag and where it lands (analyze.py adds it to the song's hooks). */
export interface AutoHookDecision {
  tag: string;
  downbeatSec: number;
  /** A draft (tools/listen), hooks_auto.py's bulk pick (D227) or a stand-in for a deleted best one, until the user takes it.
   * The show plays a provisional best hook, never a provisional alternate or reserve (hooks.py). */
  provisional?: boolean;
  /** What the moment is, in a few words, for a draft («Final chorus with choir»). Gone once the hook is moved. */
  what?: string;
  /** The best hook is the user's: placed, moved, swapped in or accepted. */
  confirmedByUser?: boolean;
  /** Saved by the hook editor: it lands exactly at `downbeatSec`, on any beat or between two (hooks.py). */
  placed?: boolean;
  /** How long before it a transition may start bringing the song in; absent: the suggestion. */
  leadInSec?: number;
  /** Transition types (recipe ids) the show never uses into it. */
  avoid?: string[];
}

/** A guide the user left while listening, in song seconds: the show never reads it. */
export interface Mark {
  sec: number;
  /** Last year's fade-in, for a mark that was a hook then: the hook made from it starts with it. */
  leadInSec?: number;
}

export interface Override {
  marks?: Mark[] | null;
  fixedGrid?: { bpm: number; downbeatSec: number };
  note?: string | null;
  downbeatShiftBeats?: number | null;
  tempoFactor?: number | null;
  exclude?: boolean | null;
  disableHooks?: string[] | null;
  hookDownbeats?: Record<string, number> | null;
  hookPickupBeats?: Record<string, number> | null;
  /** Signature id → picked (true) or vetoed (false); tools/prep/signatures.py applies them. */
  signatures?: Record<string, boolean> | null;
  /** No Signature plays for this song. */
  signaturesOff?: boolean | null;
  /** Approved automatic hooks: candidate id → its tag and where it lands. */
  autoHooks?: Record<string, AutoHookDecision> | null;
  /** Automatic candidates turned down (before the editor). */
  autoHooksRejected?: string[] | null;
  /** Hand tags whose suggested one-bar shift was turned down. */
  hookShiftDeclined?: string[] | null;
  /** Marked "come back later" in the review before the editor (nothing reads it now). */
  reviewLater?: boolean | null;
  [field: string]: unknown;
}

/** One automatic candidate (data/hooks/<id>.json), best first. */
export interface HookCandidate {
  id: string;
  downbeatSec: number;
  suggestedTag: string;
  bar: number;
  score: number;
  evidence: { chorus: number; jump: number; vocal: number };
}

/** data/hooks/<id>.json (tools/prep/hooks_auto.py). */
export interface AutoHooksMeta {
  candidates: HookCandidate[];
  refine: { hookId: string; bar: number; suggestShiftBars: number }[];
}

export const isArray = (x: unknown): x is readonly unknown[] => Array.isArray(x);

export const isAutoHooksMeta = (x: unknown): x is AutoHooksMeta =>
  isRecord(x) && isArray(x.candidates) && isArray(x.refine) &&
  x.candidates.every((c) => isRecord(c) && typeof c.id === 'string' && Number.isInteger(c.bar) && typeof c.downbeatSec === 'number' && typeof c.score === 'number' && isRecord(c.evidence)) &&
  x.refine.every((r) => isRecord(r) && typeof r.hookId === 'string' && Number.isInteger(r.bar) && Number.isInteger(r.suggestShiftBars));

/** POST /api/override/<id> (relay/server.ts): the re-derived analysis, or why it failed. */
export interface SaveReply {
  ok: boolean;
  log?: string;
  error?: string;
  analysis?: unknown;
  /** False where the server can't derive (the Mac app's review server, D630: no Python there): the page keeps the song
   * as it has it, and the prep derives it after the agents' pull. */
  derived?: boolean;
  /** With the cloud's store (D630): the saves this server still has to send it (shown as «Pendent de desar»). */
  pending?: number;
}

const optional = (x: unknown, check: (x: unknown) => boolean) => x == null || check(x);

/** The shape the cloud's store checks too (D630): packages/protocol/review.ts. */
export const isOverride = (x: unknown): x is Override => isOverrideShape(x);

export function checkOverride(x: unknown): Override {
  if (!isOverride(x)) throw new Error('override: unexpected fields');
  return x;
}

/** The override without its empty fields (null, undefined, {} and []), the others in order: what a save writes. */
export function withoutEmpty(override: Override): Override {
  const keep = (v: unknown) => v != null && !(typeof v === 'object' && !isArray(v) && !Object.keys(v).length) && !(isArray(v) && !v.length);
  return Object.fromEntries(Object.entries(override).filter(([, v]) => keep(v)));
}

export const isSaveReply = (x: unknown): x is SaveReply =>
  isRecord(x) && typeof x.ok === 'boolean' && optional(x.log, (v) => typeof v === 'string') && optional(x.error, (v) => typeof v === 'string');
