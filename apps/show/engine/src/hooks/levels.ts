// How loud each part of a song is over time (data/levels/<id>.json, from its separated stems), and the lead-in suggested
// for a hook on each beat. Not every song has the file yet: without it the voice isn't drawn and every suggestion is the
// same second.
import { isRecord } from '../audio/loader.ts';
import { nearest } from './slots.ts';

export interface Levels {
  hopSec: number;
  /** dBFS per hop, down to −90. */
  vocals: readonly number[];
  /** Seconds, one per beat of the song's analysis. */
  leadIn: readonly number[];
}

export const DEFAULT_LEAD_IN_SEC = 1;

const isNumbers = (x: unknown): x is number[] => Array.isArray(x) && x.every((n) => typeof n === 'number');

export function readLevels(x: unknown): Levels | null {
  if (!isRecord(x) || x.schemaVersion !== 1 || typeof x.hopSec !== 'number' || !(x.hopSec > 0) || !isRecord(x.parts)) return null;
  const { vocals } = x.parts;
  return isNumbers(vocals) && isNumbers(x.leadIn) ? { hopSec: x.hopSec, vocals, leadIn: x.leadIn } : null;
}

/** The lead-in that plays while nobody has set one: how long before `sec` a transition may start bringing the song in. */
export function suggestedLeadIn(levels: Levels | null, beats: readonly number[], sec: number): number {
  const suggested = beats.length ? levels?.leadIn[nearest(beats, sec)] : undefined;
  return Math.min(sec, suggested ?? DEFAULT_LEAD_IN_SEC);
}
