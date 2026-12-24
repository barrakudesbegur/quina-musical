// The Suspense as a mashup, planned: who joins the playing song, in which key and tempo, and who sings when. Every note comes
// from the songs. The rules are README.md's; each choice names the one it follows. Pure functions, all of it known as the
// song lands except the release, which can come at the end of any phrase.

/** parts.py's file: a song's parts around its hook. Beats are the song's own; the hook is beat `before`. */
export interface Parts {
  songId: number; title: string; artist: string; bpm: number; wobblePct: number; cents: number; before: number;
  beats: number[];
  notes: Record<'vocals' | 'other' | 'bass', number[][]>;
  levelDb: Record<'vocals' | 'other' | 'bass' | 'drums' | 'mix', number[]>;
  voice: { stepSec: number; level: number[] };
  /** Its sung sentences, in beats from the hook. */
  lines: [number, number][];
  kick: { db: number; steady: number };
  windowStartSample: number;
  /** Where its groove is, when its hook is a break without one; false when it has none, null when it's at the hook. */
  groove: Groove | false | null;
  /** Everybody in the village knows it (known.json). */
  known?: boolean;
  riff: { kind: string; beats: number[]; notes: number[][]; levelDb: number[]; windowStartSample: number } | null;
}

/** Eight bars of a song's drums and bass, and the notes of that bass. */
export interface Groove { beats: number[]; bass: number[][]; windowStartSample: number }

const BEATS_A_BAR = 4;
/** The groove is this many bars of one song from its hook, over and over. */
export const BASE_BARS = 8;
/** And comes in on this bar of them, so that the playing song's own line, four bars in, falls on the bars it was sung on. */
export const BASE_FROM = 4;
/** The longest a Suspense lasts, in bars of the plan (it releases by itself after 30 s). */
export const PLAN_BARS = 24;

// ---- Key ------------------------------------------------------------------------------------------------------------------

/** How a note sits over a bass note, by the semitones between them: 1 belongs, −1 hurts. */
const OVER_BASS = [1, -1, 0.25, 0.7, 0.75, 0.35, -0.7, 1, 0.3, 0.6, 0.4, -0.35];
const sum = (x: readonly number[]) => x.reduce((a, b) => a + b, 0);
const mean = (x: readonly number[]) => sum(x) / Math.max(1, x.length);
export const turned = (notes: readonly number[], semitones: number) => notes.map((_, i) => notes[(((i - semitones) % 12) + 12) % 12]);
function alike(a: readonly number[], b: readonly number[]): number {
  const [ma, mb] = [mean(a), mean(b)];
  const [da, db] = [a.map((x) => x - ma), b.map((x) => x - mb)];
  return sum(da.map((x, i) => x * db[i])) / Math.max(1e-9, Math.sqrt(sum(da.map((x) => x * x)) * sum(db.map((x) => x * x))));
}
const totals = (rows: readonly (readonly number[])[]) => Array.from({ length: 12 }, (_, i) => sum(rows.map((r) => r[i])));
/** The notes a song uses around its hook, all its parts together. */
const scaleOf = (p: Parts) => totals([...p.notes.vocals, ...p.notes.other, ...p.notes.bass]);

/** How well notes sit over a bass, beat by beat, from −1 to 1. */
function overBass(notes: readonly (readonly number[])[], bass: readonly (readonly number[])[]): number {
  let score = 0;
  let weight = 0;
  notes.forEach((row, k) => {
    const under = bass[k % bass.length];
    const w = sum(row) * sum(under);
    if (!w) return;
    let s = 0;
    for (let i = 0; i < 12; i++) if (row[i]) for (let j = 0; j < 12; j++) s += row[i] * under[j] * OVER_BASS[(((i - j) % 12) + 12) % 12];
    score += s;
    weight += w;
  });
  return weight ? score / weight : 0;
}
/** How well two parts sound together, beat by beat: a semitone or a tritone between them hurts either way round. */
export function together(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): number {
  return (overBass(a, b) + overBass(b, a)) / 2;
}

// ---- Tempo ----------------------------------------------------------------------------------------------------------------

/** The most a voice is stretched before it's heard. */
const MOST_STRETCH = 1.13;
/** How many of a song's beats go in one beat of `bpm` (a slow song counts double, or a fast one half), and how much faster
 * it then plays; null when it's too far. */
export function ride(song: number, bpm: number): { per: number; ratio: number } | null {
  const best = [1, 0.5, 2].map((per) => ({ per, ratio: (bpm * per) / song })).sort((a, b) => Math.abs(Math.log(a.ratio)) - Math.abs(Math.log(b.ratio)))[0];
  return Math.abs(Math.log(best.ratio)) <= Math.log(MOST_STRETCH) + 1e-9 ? best : null;
}

/** The tempo of each beat: the playing song's while it's still itself, then towards the next song's, or a little up when that
 * is out of reach (rule 10). */
export interface Tempo { from: number; to: number; meets: boolean }
const HOLDS_BARS = 2;
const GLIDE_BARS = 8;
export const tempoAt = ({ from, to }: Tempo, beat: number): number => from + (to - from) * Math.min(1, Math.max(0, (beat / BEATS_A_BAR - HOLDS_BARS) / GLIDE_BARS));
/** Seconds from the start to each beat of the plan. */
export function clock(tempo: Tempo, beats = PLAN_BARS * BEATS_A_BAR): number[] {
  const out = [0];
  for (let k = 0; k < beats; k++) out.push(out[k] + 60 / tempoAt(tempo, k + 0.5));
  return out;
}

// ---- Company --------------------------------------------------------------------------------------------------------------

export interface Guest { song: Parts; per: number; /** Semitones it moves, its tuning in them. */ shift: number; /** How alike its notes are to the groove's song's, how well its voice sits over that bass, and both. */ key: number; over: number; fit: number }
export interface Company {
  base: Guest;
  /** The playing song, two others still to land, and the next one. */
  a: Guest; first: Guest; second: Guest; next: Guest | null;
  riff: { from: Guest; notes: number[][]; fit: number } | null;
  tempo: Tempo;
}
/** The groove a mashup can stand on: the song's own at its hook, or wherever it has one. */
export function grooveOf(p: Parts): Groove | null {
  if (p.groove === false) return null;
  return p.groove ?? { beats: p.beats.slice(p.before, p.before + BASE_BARS * 4 + 1), bass: p.notes.bass.slice(p.before), windowStartSample: p.windowStartSample };
}
/** How much of the first four bars somebody sings. */
export const sung = (p: Parts) => mean(Array.from({ length: 16 }, (_, k) => (p.levelDb.vocals[p.before + k] - p.levelDb.mix[p.before + k] > -9 ? 1 : 0)));
export const at = (p: Parts, name: 'vocals' | 'other' | 'bass', beats: number, per: number) => Array.from({ length: beats }, (_, k) => p.notes[name][Math.min(p.notes[name].length - 1, p.before + Math.floor(k * per))]);

/** A song on the base, its line sung from `bar` for `bars`: the move, of two semitones at most, that fits it best (rules 4 and 6). */
export function seat(song: Parts, base: Parts, tempo: Tempo, bar = 4, bars = 4): Guest | null {
  const [now, later] = [ride(song.bpm, tempo.from), ride(song.bpm, tempo.to)];
  if (!now || !later || now.per !== later.per) return null;
  const { per } = now;
  const home = scaleOf(base);
  const all = grooveOf(base)!.bass;
  const bass = Array.from({ length: bars * 4 }, (_, k) => all[((bar + BASE_FROM) * 4 + k) % all.length]);
  const fine = (((base.cents - song.cents) / 100 + 1.5) % 1) - 0.5;
  const whole = Math.round((base.cents - song.cents) / 100 - fine);
  const moves = song === base ? [0] : [0, 1, -1, 2, -2];
  const best = moves.map((m) => {
    const key = alike(turned(scaleOf(song), m), home);
    const over = overBass(at(song, 'vocals', bars * 4, per).map((n) => turned(n, m)), bass);
    return { key, over, m, fit: 0.6 * key + 1.5 * (over - 0.2) - 0.06 * m * m };
  }).sort((x, y) => y.fit - x.fit)[0];
  return { song, per, shift: best.m + whole + fine, key: best.key, over: best.over, fit: best.fit };
}

/** The mashup's tempo: the playing song's, gliding to the next one's when it's within reach, else climbing a little. */
export function tempoFor(a: Parts, b: Parts, base: Parts): Tempo {
  const from = a === base ? a.bpm : a.bpm / ride(a.bpm, base.bpm)!.per;
  const reach = ride(b.bpm, from);
  const meets = reach != null && Math.abs(Math.log(reach.ratio)) <= Math.log(1.12);
  return { from, to: meets ? b.bpm / reach.per : from * 1.03, meets };
}
/** Who joins `a` before `b` lands, out of the songs still to land. */
export function company(a: Parts, b: Parts, pool: readonly Parts[]): Company {
  const others = pool.filter((p) => p.songId !== a.songId && p.songId !== b.songId && p.wobblePct < 1.5);
  // The base is the playing song's groove when it drives; a ballad stands on the best groove that takes it (rule 1).
  const bases = grooveOf(a) ? [a] : others.filter((p) => grooveOf(p) && ride(a.bpm, p.bpm)).sort((x, y) => (seat(a, y, still(y.bpm))?.fit ?? -1) - (seat(a, x, still(x.bpm))?.fit ?? -1));
  const base = bases[0] ?? a;
  const tempo = tempoFor(a, b, base);
  const rate = (bar: number, bars: number) => others.flatMap((p) => {
    const g = seat(p, base, tempo, bar, bars);
    if (!g) return [];
    const stretch = Math.abs(Math.log((tempo.to * g.per) / p.bpm));
    return [{ ...g, worth: g.fit + 0.35 * Math.min(1, sung(p) / 0.8) - 1.2 * stretch + (p.known ? 0.3 : 0) + (g.key < SAME_SCALE ? -0.3 : 0) + (turnOf(g, bars) ? 0 : -0.5) + (sung(p) < 0.6 ? -0.5 : 0) + (p.artist === a.artist || p.artist === b.artist ? -0.5 : 0) }];
  }).sort((x, y) => y.worth - x.worth);
  const guests = rate(0, 4);
  const first = guests.find((g) => turnOf(g, 4) === 4) ?? guests[0];
  const second = rate(0, 4).find((g) => g.song.songId !== first.song.songId && g.song.artist !== first.song.artist)!;
  const seatA = seat(a, base, tempo)!;
  // The riff under the voices: the best of anyone's, over this bass and with both singers (rules 2 and 6).
  const voiceA = at(a, 'vocals', 8, seatA.per).map((n) => turned(n, Math.round(seatA.shift)));
  const bass = grooveOf(base)!.bass.slice(0, 8);
  const riffs = guests.slice(0, 40).filter((g) => g.song.riff && g.per === 1 && Math.abs(g.shift) < 1.5 && g.song.riff.notes.length >= 8).map((g) => {
    const notes = g.song.riff!.notes.slice(0, 8).map((n) => turned(n, Math.round(g.shift)));
    return { from: g as Guest, notes, fit: 0.4 * overBass(notes, bass) + 0.3 * together(voiceA, notes) + 0.3 * alike(totals(notes), scaleOf(base)) + (g.song.known ? 0.05 : 0) };
  }).sort((x, y) => y.fit - x.fit);
  return { base: seat(base, base, tempo)!, a: seatA, first, second, next: seat(b, base, tempo, 9, 1), riff: riffs[0] && riffs[0].fit > RIFF_FITS ? riffs[0] : null, tempo };
}
const RIFF_FITS = 0.5;
/** Above this two songs share a scale, near enough for whole lines. */
const SAME_SCALE = 0.6;
const still = (bpm: number): Tempo => ({ from: bpm, to: bpm, meets: false });

// ---- Arrangement ----------------------------------------------------------------------------------------------------------

/** One part of one song for some bars of the plan. A voice always starts on its song's hook line. */
export interface Turn { who: 'a' | 'first' | 'second' | 'next' | 'riff'; part: 'voice' | 'riff' | 'chords'; bar: number; bars: number }
/** The groove never breaks, so what changes is who sings. It's a duel of two hooks everybody gets: the guest's whole line, the
 * playing song's answer with its own chords or a riff, and then the same two lines, shorter and shorter, with the next song's
 * first words let slip once (rules 3, 8 and 11). Held on, the other guest takes the first one's place and it starts again. A
 * singer at a time and at most one riff with them (rule 2); under a guest only the groove, since what's left of a song without
 * its singer still has some of its singer in it. */
export function arrange({ riff, next, a, first, second }: Pick<Company, 'riff' | 'next' | 'a' | 'first' | 'second'>): Turn[] {
  const turns: Turn[] = [];
  let bar = 0;
  const sing = (who: 'a' | 'first' | 'second' | 'next', bars: number) => {
    turns.push({ who, part: 'voice', bar, bars });
    if (who === 'a' && bars >= 2) turns.push({ ...(riff ? { who: 'riff', part: 'riff' } as const : { who: 'a', part: 'chords' } as const), bar, bars });
    bar += bars;
  };
  for (const rival of ['first', 'second', 'first'] as const) {
    const guest = { first, second }[rival];
    // Four bars, so that the playing song's own line falls on its own bars of the groove (BASE_FROM).
    sing(rival, 4);
    sing('a', Math.max(2, turnOf(a, 2) ?? turnOf(a, 4) ?? 2));
    if (turnOf(guest, 2) === 2 && bar % 4) sing(rival, 2);
    // Nobody answers themselves.
    const [one, other] = turns.findLast((t) => t.part === 'voice')!.who === 'a' ? ([rival, 'a'] as const) : (['a', rival] as const);
    [1, 1, 0.5, 0.5].forEach((bars, round) => {
      sing(one, bars);
      sing(round === 1 && next && rival === 'first' ? 'next' : other, bars);
    });
    for (let i = 0; bar % 4; i++) sing(i % 2 ? other : one, 0.5);
  }
  return turns.filter((t) => t.bar < PLAN_BARS);
}
/** The bars a release can take over from: where somebody has just finished, or every two bars at least. */
export const canEnd = (turns: readonly Turn[], bar: number): boolean => bar >= 2 && (bar % 2 === 0 || turns.some((t) => t.bar === bar && t.part === 'voice'));

/** Where to cut a voice near `sec` of its song so that no word is cut: its quietest moment around there. */
export function wordEnd({ voice, beats }: Pick<Parts, 'voice' | 'beats'>, sec: number, early: number, late: number): number {
  const index = (t: number) => Math.round((t - beats[0]) / voice.stepSec);
  let best = sec;
  let quiet = Infinity;
  for (let i = Math.max(0, index(sec - early)); i <= Math.min(voice.level.length - 1, index(sec + late)); i++) {
    const t = beats[0] + i * voice.stepSec;
    const cost = voice.level[i] + 0.12 * Math.abs(t - sec) / Math.max(early, late);
    if (cost < quiet) { quiet = cost; best = t; }
  }
  return best;
}
/** How many beats before the hook its line starts: its way in, when that's a word or two; 0 when it starts on the hook, or so far
 * back that the hook is the middle of a sentence. The sentences say it, or the voice does: back to its last breath. */
export function wayIn({ lines, voice, beats, before }: Pick<Parts, 'lines' | 'voice' | 'beats' | 'before'>): number {
  const start = lines[0]?.[0] ?? 0;
  if (start < -0.05) return start >= MOST_WAY_IN ? -start : 0;
  const beat = beats[before + 1] - beats[before];
  const hook = Math.round((beats[before] - beats[0]) / voice.stepSec);
  let i = hook;
  while (i > 0 && voice.level[i - 1] > 0.12) i--;
  const back = ((hook - i) * voice.stepSec) / beat;
  return back <= -MOST_WAY_IN && back > 0.1 ? back : 0;
}
const MOST_WAY_IN = -2.2;
/** The bars (of its own four beats) after which its singer has finished a sentence and not begun the next one. */
export function wholeAt({ lines }: Pick<Parts, 'lines'>, bars: number): boolean {
  const end = bars * BEATS_A_BAR;
  return lines.some(([, b]) => b >= end - 2.9 && b <= end + 0.6) && !lines.some(([a, b]) => a < end - 1.6 && b > end + 0.6);
}
/** How long its turn is on the groove, so that it says something whole: `most` bars at most; null when nothing it says fits. */
export function turnOf({ song, per }: Pick<Guest, 'song' | 'per'>, most: number): number | null {
  return [4, 2, 1].filter((bars) => bars <= most).find((bars) => wholeAt(song, bars * per)) ?? null;
}
