// The playground's notes (the user, 18 Dec 2026: "a way to mark when they dont sond good and maybe include a comment, or
// approve"): a verdict on a try that played, «Bé» or «Sona malament», with a comment. The relay appends each as one JSON
// line to data/repertoires/<repertoire>/transition-notes.jsonl (POST /api/transition-notes), and the Orchestrator reads
// that file to fix the transitions: so a line says in words what played and why, and holds all it takes to play it
// again exactly (`replayOf`). Plain data and checks only: the relay imports this file too.
import type { PhaseName } from '@quina/protocol';
import type { Landing } from '../audition/review.ts';
import type { PlanSummary } from '../plan/planner.ts';

export type Verdict = 'good' | 'bad';
export const VERDICTS: readonly Verdict[] = ['good', 'bad'];
/** As the page says them (the user's words). */
export const VERDICT_WORDS: Readonly<Record<Verdict, string>> = { good: 'Bé', bad: 'Sona malament' };
export const MAX_COMMENT = 2000;

/** A song of the pair as it played: which song, and the hook it played with. */
export interface NoteSong {
  id: number;
  title: string;
  artist: string;
  hook: {
    /** Seconds into the song where the hook's downbeat is. */
    sec: number;
    /** Where it lands, by the song's analysis (analysis.beats index), and the pickup before it in beats. */
    beat: number;
    pickupBeats: number;
    /** Which hook it was: «approved», «candidate 2», «plays now, not approved»… */
    is: string;
  };
}

/** What the page sends: one try and the verdict on it. */
export interface NoteInput {
  verdict: Verdict;
  comment: string;
  /** A is the song playing, B the next one. */
  a: NoteSong;
  b: NoteSong;
  /** The type asked for (a recipe id, plan/recipes.ts), or null when the show chose («What the show would pick»). */
  askedType: string | null;
  askedName: string | null;
  /** The type that really played, and why it isn't the asked one (null when it is, or the show chose). */
  playedType: string;
  playedName: string;
  whyNotAsked: string | null;
  /** What played, in the page's words (the Spin's length, how A left, the landing…). */
  plan: { label: string; value: string }[];
  phase: PhaseName;
  /** The Pace of the song playing, seconds a song (22 is a first play at 14). */
  paceSec: number;
  /** How much of A was heard before Next: its last seconds (`short`) or all of it from its hook (`whole`). */
  heard: 'short' | 'whole';
  ticks: boolean;
  /** The draw: the same seed and history, with the same pair, hooks, type, Phase and Pace, play the same transition. */
  seed: number;
  /** The transitions before it the show remembered (it turns down what it just played); empty unless the show chose. */
  history: PlanSummary[];
}

/** A line of the file: the input, with when, the repertoire and the code it played on. */
export interface TransitionNote extends NoteInput {
  /** ISO time, the relay's clock. */
  at: string;
  repertoire: string;
  /** The commit the relay ran (`git describe --always --dirty`: «-dirty» when its checkout had changes), null when it couldn't tell. */
  code: string | null;
}

/** All it takes to play a note again. */
export interface Replay {
  a: number;
  b: number;
  aHook: Landing;
  bHook: Landing;
  asked: string | null;
  phase: PhaseName;
  pace: number;
  lead: 'short' | 'whole';
  ticks: boolean;
  seed: number;
  history: PlanSummary[];
}

/** A try as the page holds it, and the verdict on it, as the relay takes it. */
export function noteInput(x: {
  verdict: Verdict;
  comment: string;
  a: NoteSong;
  b: NoteSong;
  take: { asked: string | null; phase: PhaseName; pace: number; lead: 'short' | 'whole'; ticks: boolean; seed: number; history: readonly PlanSummary[] };
  askedName: string | null;
  played: { type: string; name: string; whyNotAsked: string | null; words: readonly { label: string; value: string }[] };
}): NoteInput {
  const { take, played } = x;
  return {
    verdict: x.verdict, comment: x.comment.trim(), a: x.a, b: x.b, askedType: take.asked, askedName: x.askedName,
    playedType: played.type, playedName: played.name, whyNotAsked: played.whyNotAsked, plan: played.words.map(({ label, value }) => ({ label, value })),
    phase: take.phase, paceSec: take.pace, heard: take.lead, ticks: take.ticks, seed: take.seed, history: [...take.history],
  };
}

export const replayOf = (n: NoteInput): Replay => ({
  a: n.a.id,
  b: n.b.id,
  aHook: { beat: n.a.hook.beat, pickupBeats: n.a.hook.pickupBeats },
  bHook: { beat: n.b.hook.beat, pickupBeats: n.b.hook.pickupBeats },
  asked: n.askedType,
  phase: n.phase,
  pace: n.paceSec,
  lead: n.heard,
  ticks: n.ticks,
  seed: n.seed,
  history: n.history,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length <= max;
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const TYPE_ID = /^[A-Z]+\d*$/;
const PHASES: readonly string[] = ['early', 'mid', 'late', 'final'];

function songErrors(x: unknown, side: string): string[] {
  if (!isObject(x)) return [`${side}: not a song`];
  const out: string[] = [];
  if (!Number.isInteger(x.id) || (x.id as number) < 1) out.push(`${side}.id`);
  if (!isText(x.title) || !isText(x.artist)) out.push(`${side}.title, ${side}.artist`);
  const h = x.hook;
  if (!isObject(h) || !isNumber(h.sec) || !isCount(h.beat) || !isNumber(h.pickupBeats) || h.pickupBeats < 0 || !isText(h.is)) out.push(`${side}.hook`);
  return out;
}

/** What is wrong with a note the page sent, field by field; empty when it can be saved. */
export function noteErrors(x: unknown): string[] {
  if (!isObject(x)) return ['not a note'];
  const out = [...songErrors(x.a, 'a'), ...songErrors(x.b, 'b')];
  if (!VERDICTS.includes(x.verdict as Verdict)) out.push('verdict: good or bad');
  if (!isText(x.comment, MAX_COMMENT)) out.push(`comment: text, at most ${MAX_COMMENT} characters`);
  if (x.askedType !== null && !(isText(x.askedType, 8) && TYPE_ID.test(x.askedType))) out.push('askedType');
  if (x.askedName !== null && !isText(x.askedName)) out.push('askedName');
  if (!isText(x.playedType, 8) || !TYPE_ID.test(x.playedType) || !isText(x.playedName)) out.push('playedType, playedName');
  if (x.whyNotAsked !== null && !isText(x.whyNotAsked, 1000)) out.push('whyNotAsked');
  if (!Array.isArray(x.plan) || x.plan.length > 20 || !x.plan.every((w) => isObject(w) && isText(w.label) && isText(w.value, 400))) out.push('plan');
  if (!PHASES.includes(x.phase as string)) out.push('phase');
  if (!isNumber(x.paceSec) || x.paceSec <= 0 || x.paceSec > 120) out.push('paceSec');
  if (x.heard !== 'short' && x.heard !== 'whole') out.push('heard');
  if (typeof x.ticks !== 'boolean') out.push('ticks');
  if (!Number.isInteger(x.seed) || (x.seed as number) < 0 || (x.seed as number) >= 2 ** 32) out.push('seed');
  if (!Array.isArray(x.history) || x.history.length > 16 || !x.history.every((s) => isObject(s) && Number.isInteger(s.songId) && typeof s.hookId === 'string' && typeof s.recipe === 'string')) out.push('history');
  return out;
}

/** The line to append: its fields in a fixed order, so the file reads the same from line to line. */
export function noteLine(input: NoteInput, stamp: { at: string; repertoire: string; code: string | null }): TransitionNote {
  const { verdict, comment, a, b, askedType, askedName, playedType, playedName, whyNotAsked, plan, phase, paceSec, heard, ticks, seed, history } = input;
  return {
    at: stamp.at, repertoire: stamp.repertoire, code: stamp.code, verdict, comment: comment.trim(),
    a: { id: a.id, title: a.title, artist: a.artist, hook: { sec: a.hook.sec, beat: a.hook.beat, pickupBeats: a.hook.pickupBeats, is: a.hook.is } },
    b: { id: b.id, title: b.title, artist: b.artist, hook: { sec: b.hook.sec, beat: b.hook.beat, pickupBeats: b.hook.pickupBeats, is: b.hook.is } },
    askedType, askedName, playedType, playedName, whyNotAsked,
    plan: plan.map(({ label, value }) => ({ label, value })),
    phase, paceSec, heard, ticks, seed, history,
  };
}

/** The file's notes, newest first; a line that isn't a note is left out. */
export function parseNotes(text: string): TransitionNote[] {
  const out: TransitionNote[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const x: unknown = JSON.parse(line);
      if (isObject(x) && typeof x.at === 'string' && noteErrors(x).length === 0) out.push(x as unknown as TransitionNote);
    } catch {
      // Not a note.
    }
  }
  return out.reverse();
}
