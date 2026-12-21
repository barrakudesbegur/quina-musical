// The playground's notes (the user, 18 Dec 2026: "a way to mark when they dont sond good and maybe include a comment, or
// approve"): a verdict on a try that played, «Bé» or «Sona malament», with a comment. The relay appends each as one JSON
// line to data/repertoires/<repertoire>/transition-notes.jsonl (POST /api/transition-notes), and the Orchestrator reads
// that file to fix the transitions: so a line says in words what played and why, and holds all it takes to play it
// again exactly (`replayOf`). Plain data and checks only: the relay imports this file too.
import { VERDICTS, MAX_COMMENT, noteErrors, parseNoteLines, stampNote, type PhaseName, type Verdict } from '@quina/protocol';
// The checks are shared with the cloud's store (D630): packages/protocol/review.ts.
export { VERDICTS, MAX_COMMENT, noteErrors, type Verdict };
import type { LeadIn } from './trial.ts';
import type { Landing } from '../audition/review.ts';
import type { PlanSummary } from '../plan/planner.ts';

/** As the page says them (the user's words). */
export const VERDICT_WORDS: Readonly<Record<Verdict, string>> = { good: 'Bé', bad: 'Sona malament' };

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
    voiceSec?: number;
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
  lead: LeadIn; solo?: boolean;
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
  take: { asked: string | null; phase: PhaseName; pace: number; lead: LeadIn; solo?: boolean; ticks: boolean; seed: number; history: readonly PlanSummary[] };
  askedName: string | null;
  played: { type: string; name: string; whyNotAsked: string | null; words: readonly { label: string; value: string }[] };
}): NoteInput {
  const { take, played } = x;
  return {
    verdict: x.verdict, comment: x.comment.trim(), a: x.a, b: x.b, askedType: take.asked, askedName: x.askedName,
    playedType: played.type, playedName: played.name, whyNotAsked: played.whyNotAsked, plan: [...played.words.map(({ label, value }) => ({ label, value })),
      ...(take.lead === 'drum' ? [{ label: 'Preview start', value: 'Drum' }] : []),
      ...(take.solo ? [{ label: 'Preview mix', value: 'B only' }] : [])],
    phase: take.phase, paceSec: take.pace, heard: take.lead === 'whole' ? 'whole' : 'short', ticks: take.ticks, seed: take.seed, history: [...take.history],
  };
}

// Older Mac review servers retain the printed hook description but omit new structured fields.
function replayLanding({ beat, pickupBeats, voiceSec, is }: NoteSong['hook']): Landing {
  const saved = is.match(/, voice at (\d+(?:\.\d+)?) s$/);
  const voice = voiceSec ?? (saved ? Number(saved[1]) : null);
  return { beat, pickupBeats, ...(voice == null ? {} : { voiceSec: voice }) };
}

export const replayOf = (n: NoteInput): Replay => ({
  a: n.a.id,
  b: n.b.id,
  aHook: replayLanding(n.a.hook),
  bHook: replayLanding(n.b.hook),
  asked: n.askedType,
  phase: n.phase,
  pace: n.paceSec,
  lead: n.plan.some(w => w.label === 'Preview start' && w.value === 'Drum') ? 'drum' : n.heard,
  ...(n.plan.some(w => w.label === 'Preview mix' && w.value === 'B only') ? { solo: true } : {}),
  ticks: n.ticks,
  seed: n.seed,
  history: n.history,
});

/** The line to append (packages/protocol/review.ts stampNote: its fields in a fixed order). */
export const noteLine = (input: NoteInput, stamp: { at: string; repertoire: string; code: string | null }): TransitionNote =>
  stampNote(input as unknown as Record<string, unknown>, stamp) as unknown as TransitionNote;

/** The file's notes, newest first; a line that isn't a note is left out. */
export const parseNotes = (text: string): TransitionNote[] => parseNoteLines(text) as unknown as TransitionNote[];
