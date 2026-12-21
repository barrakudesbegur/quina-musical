// What the audition pages read of the prepared songs besides what the engine checks (analysis.ts): the index's rows for
// the song pickers, and the analysis fields only these pages show (tools/prep/analyze.py writes them).
import type { Analysis, Hook } from '../analysis.ts';
import { isRecord } from '../audio/loader.ts';
import { isArray } from './override.ts';

/** A song in data/analysis/index.json, as the pages' song lists show it. */
export interface IndexRow {
  id: number;
  title: string;
  artist: string;
  flags: string[];
  excluded: boolean;
  hooks: { id: string; tag: string; valid: boolean; provisional?: boolean }[];
}

export interface AuditionHook extends Hook {
  tagTimeSec?: number;
  beatIndex?: number;
  tagBarPositionBeats?: number;
  pickupBeats?: number;
  /** The automatic candidate this hook came from, if any. */
  auto?: string;
  provisional?: boolean;
}

export interface AuditionAnalysis extends Analysis {
  hooks: AuditionHook[];
  /** Each downbeat's index in `beats`. */
  downbeatBeatIndex?: number[];
  tempo: Analysis['tempo'] & {
    barSecIqrPct?: number;
    estimates?: { spotify?: number | null; librosa?: number | null; beatThisRaw?: number | null };
  };
  source: Analysis['source'] & { sha256?: string; durationDeltaSec?: number | null };
  loudness?: NonNullable<Analysis['loudness']> & { integratedLufs?: number };
  energy?: { barRmsDb?: number[] };
  /** The hand fixes it was derived with. */
  override?: { downbeatShiftBeats?: number | null; [field: string]: unknown } | null;
}

const isHookRow = (h: unknown): boolean => isRecord(h) && typeof h.id === 'string' && typeof h.tag === 'string' && (h.valid == null || typeof h.valid === 'boolean');

const isIndexRow = (row: unknown): row is IndexRow =>
  isRecord(row) && Number.isInteger(row.id) && typeof row.title === 'string' && typeof row.artist === 'string' &&
  isArray(row.flags) && row.flags.every((flag) => typeof flag === 'string') && typeof row.excluded === 'boolean' &&
  isArray(row.hooks) && row.hooks.every(isHookRow);

export function indexRows(index: unknown): readonly IndexRow[] {
  if (!isRecord(index) || !isArray(index.songs)) throw new Error('analysis index: bad schema');
  const rows = index.songs;
  if (!rows.every(isIndexRow)) throw new Error('analysis index: bad song entry');
  return rows;
}
