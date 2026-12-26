// The analysis JSON contract (written by tools/prep/analyze.py, schema v1). The engine checks every file as
// it loads; a song whose analysis fails the check is left out of the round instead of breaking a landing.

import { DEFAULT_POOL, isPoolId } from '@quina/protocol';

export const ANALYSIS_SCHEMA_VERSION = 1;

/** A hook of a song: the downbeat a landing puts at T, and the pickup before it. */
export interface Hook {
  id: string;
  tag: string;
  valid: boolean;
  downbeatSec: number;
  downbeatIndex: number;
  pickupSec: number;
  /** How long before the hook a transition may start bringing the song in (the hook editor); absent: nobody said. */
  leadInSec?: number;
  /** Transition types (recipe ids) the user turned down into this hook: the show never draws them. */
  avoid?: readonly string[];
  barSecLocal?: number;
  gainToTargetDb?: number;
  issues?: string[];
}

/** One song's analysis (data/analysis/<id>.json), with the fields the engine reads. */
export interface Analysis {
  schemaVersion: number;
  songId: number;
  title: string;
  artist: string;
  source: { durationSec: number; sampleRate: number };
  /** `isStable`: the bars keep one tempo (not checked; the planner tests read it). */
  tempo: { bpm: number; beatsPerBar: number; barSecMedian: number; isStable?: boolean };
  beats: number[];
  downbeats: number[];
  hooks: Hook[];
  loudness?: { gainToTargetDb?: number };
  volume?: number;
  flags?: string[];
}

/** A song as data/analysis/index.json lists it. */
export interface IndexSong {
  id: number;
  title: string;
  artist: string;
  /** Its pools (D178, D268), from songs.json: sorted, one or more. Absent means pool "1" (DEFAULT_POOL). */
  pools?: string[];
  bpm?: number;
  beatsPerBar?: number;
  excluded: boolean;
  durationSec?: number;
  /** Where its audio dies: the quiet end of a fade-out comes after. */
  audibleEndSec?: number;
  hooks: IndexHook[];
}

/** A hook as the index lists it, with what was heard there (data/repertoires/<name>/moments.json, D689). */
export interface IndexHook {
  id: string;
  valid: boolean;
  tag?: string;
  downbeatSec?: number;
  /** The song second of the first hook that feels like the same moment: this one's own, or an earlier one's. */
  moment?: number;
  /** What part of the song it is: `chorus`, `verse`, `rap`, `intro`… */
  kind?: string;
  /** 1 (bare) to 5 (the full band). */
  energy?: number;
  /** How sure the room is to know the song from it within two seconds, 1 to 10. */
  known?: number;
}

/** Untrusted JSON: a plain object whose fields are still to be checked. */
type JsonObject = { readonly [key: string]: unknown };

const isRecord = (x: unknown): x is JsonObject => typeof x === 'object' && x !== null;
const isArray = (x: unknown): x is readonly unknown[] => Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
// `every` stops at the first miss, so the previous value is always a checked number.
const sorted = (a: readonly unknown[]) =>
  a.every((x, i) => {
    const previous = a[i - 1];
    return isNum(x) && (i === 0 || (isNum(previous) && x >= previous));
  });

/** @returns problems; empty when the file is usable */
export function analysisProblems(a: unknown): string[] {
  const problems: string[] = [];
  if (!isRecord(a)) return ['not an object'];
  const source: JsonObject = isRecord(a.source) ? a.source : {};
  const tempo: JsonObject = isRecord(a.tempo) ? a.tempo : {};
  if (a.schemaVersion !== ANALYSIS_SCHEMA_VERSION) problems.push(`schemaVersion ${a.schemaVersion}`);
  if (!Number.isInteger(a.songId)) problems.push('songId');
  if (!isNum(source.durationSec) || source.durationSec <= 0) problems.push('source.durationSec');
  if (!isNum(tempo.bpm) || !isNum(tempo.barSecMedian) || !Number.isInteger(tempo.beatsPerBar)) problems.push('tempo');
  if (!isArray(a.beats) || !sorted(a.beats)) problems.push('beats');
  if (!isArray(a.downbeats) || a.downbeats.length < 2 || !sorted(a.downbeats)) problems.push('downbeats');
  if (!isArray(a.hooks)) problems.push('hooks');
  else {
    const usable = a.hooks.filter((h) => isRecord(h) && h.valid && isNum(h.downbeatSec) && Number.isInteger(h.downbeatIndex) && isNum(h.pickupSec ?? 0));
    if (!usable.length) problems.push('no valid hook');
  }
  return problems;
}

/** The analysis, typed, or an Error naming every problem. */
export function checkAnalysis(a: unknown): Analysis {
  const problems = analysisProblems(a);
  if (problems.length) throw new Error(`analysis ${(isRecord(a) ? a.songId : undefined) ?? '?'}: ${problems.join(', ')}`);
  return a as Analysis; // analysisProblems checked every field the engine relies on
}

/**
 * A song's pools as the index gives them (D268): `pools`, each a pool id, sorted. A row without them is in
 * DEFAULT_POOL: a repertoire never split into pools is all pool 1.
 */
export function indexPools(s: Pick<IndexSong, 'pools'>): string[] {
  const pools = Array.isArray(s.pools) ? s.pools.filter(isPoolId) : [];
  return pools.length ? [...new Set(pools)].sort() : [DEFAULT_POOL];
}

/** The songs a round may use: in the index, not excluded, with at least one valid hook. */
export function playableSongs(index: unknown): IndexSong[] {
  if (!isRecord(index) || index.schemaVersion !== ANALYSIS_SCHEMA_VERSION || !isArray(index.songs)) throw new Error('analysis index: bad schema');
  // The id and hooks are checked; the rest of each entry is trusted (analyze.py writes the index).
  return index.songs.filter((s): s is IndexSong => isRecord(s) && Number.isInteger(s.id) && !s.excluded && isArray(s.hooks) && s.hooks.some((h) => isRecord(h) && Boolean(h.valid)));
}

/** A stored stem window of a song (cache/<id>/stems/<stem>.<startSample>.flac). */
export interface StemWindow {
  startSample: number;
  lengthSamples: number;
  startSec: number;
  endSec: number;
}

/**
 * Stems written by tools/prep/stems.py (data/stems/<id>.json): drums, bass and vocals, stored at `stemGain`
 * scale in windows of the song (cache/<id>/stems/<stem>.<startSample>.flac); "other" = mix − the rest.
 */
export interface StemsMeta {
  schemaVersion: number;
  songId: number;
  sampleRate: number;
  stems: string[];
  stemGain: number;
  windows: StemWindow[];
  bars?: Record<string, number[]>;
  /** The song's sung sentences, [start, end] in seconds (tools/prep/steps/lines.py). */
  lines?: [number, number][];
}

/** The fields the engine reads are there and sane (the rest is trusted: stems.py writes the file). */
function isStemsMeta(m: unknown): m is StemsMeta {
  if (!isRecord(m) || m.schemaVersion !== 1 || !Number.isInteger(m.songId) || m.sampleRate !== 48000) return false;
  if (!isArray(m.stems) || !isNum(m.stemGain) || m.stemGain <= 0 || !isArray(m.windows)) return false;
  return m.windows.every((w) => isRecord(w) && Number.isInteger(w.startSample) && isNum(w.startSec) && isNum(w.endSec) && w.endSec > w.startSec);
}

/** @returns the metadata when it is usable, else null */
export function checkStemsMeta(m: unknown): StemsMeta | null {
  return isStemsMeta(m) ? m : null;
}

/** The stored window that covers [fromSec, toSec] of the song, if any: windows may overlap (each hook has its own), and
 * the one that ends last leaves the most to play after it. */
export function stemWindowFor(meta: StemsMeta, fromSec: number, toSec: number): StemWindow | null {
  return meta.windows.filter((w) => w.startSec <= fromSec + 1e-6 && w.endSec >= toSec - 1e-6)
    .reduce<StemWindow | null>((best, w) => (best && best.endSec >= w.endSec ? best : w), null);
}

// ---- Signatures (data/signatures/<id>.json, written by tools/prep/signatures.py) ---------------------------
/** The intro riff, the build into a chorus, or the chorus's instrumental line: never a vocal line. */
export type SignatureKind = 'riff' | 'build' | 'motif';

/**
 * One Signature candidate: a short, recognizable instrumental piece of the song, cut to its own file
 * (`/signatures/<songId>/<id>.flac`). `anchorSec` is where its first downbeat falls inside that file: the
 * engine lines that moment up with a beat. Only `approved: true` ones play: per song the best-scoring one
 * (`pick: 'auto'`) unless it was vetoed, or the ones picked by hand (`pick: 'manual'`).
 */
export interface SignatureMeta {
  id: string;
  kind: SignatureKind;
  /** Which part it was cut from ('instrumental': the mix without the vocals). */
  stem: 'instrumental' | 'other' | 'drums' | 'bass' | 'mix';
  /** Where it was cut from the song (for the audition page). */
  startSec: number;
  endSec: number;
  /** Length of its file. */
  durationSec: number;
  anchorSec: number;
  beats: number;
  bpm: number;
  /** Brings it to the loudness target. */
  gainDb: number;
  score: number;
  /** Whether it plays (tools/prep/signatures.py applies the audition page's decisions). */
  approved: boolean | null;
  /** Why it plays: picked by hand, or the automatic pick; null when it does not. */
  pick?: 'manual' | 'auto' | null;
  /** Vetoed on the audition page. */
  vetoed?: boolean;
}

export interface SignaturesMeta {
  schemaVersion: 1;
  songId: number;
  sampleRate: number;
  signatures: SignatureMeta[];
  /** The song's Signatures are turned off on the audition page: none plays. */
  off?: boolean;
}

const SIGNATURE_KINDS: readonly string[] = ['riff', 'build', 'motif'];
const SIGNATURE_STEMS: readonly string[] = ['instrumental', 'other', 'drums', 'bass', 'mix'];
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function isSignatureMeta(s: unknown): s is SignatureMeta {
  if (!s || typeof s !== 'object') return false;
  const r = s as Record<string, unknown>;
  return typeof r.id === 'string' && /^\d+-[a-z]+-\d+$/.test(r.id) && typeof r.kind === 'string' && SIGNATURE_KINDS.includes(r.kind) &&
    typeof r.stem === 'string' && SIGNATURE_STEMS.includes(r.stem) && finite(r.startSec) && finite(r.endSec) &&
    finite(r.durationSec) && r.durationSec > 0 && finite(r.anchorSec) && r.anchorSec >= 0 && r.anchorSec < r.durationSec &&
    finite(r.beats) && r.beats > 0 && finite(r.bpm) && r.bpm > 0 && finite(r.gainDb) && finite(r.score) &&
    (r.approved === null || typeof r.approved === 'boolean');
}

/** The file's Signatures, or null when it is not a schema-1 Signatures file. Malformed entries are dropped. */
export function checkSignaturesMeta(m: unknown): SignaturesMeta | null {
  if (!m || typeof m !== 'object') return null;
  const r = m as Record<string, unknown>;
  if (r.schemaVersion !== 1 || !Number.isInteger(r.songId) || !finite(r.sampleRate) || !Array.isArray(r.signatures)) return null;
  return { schemaVersion: 1, songId: r.songId as number, sampleRate: r.sampleRate, signatures: r.signatures.filter(isSignatureMeta), off: r.off === true };
}
