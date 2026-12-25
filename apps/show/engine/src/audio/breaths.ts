// Where a singer breathes before a hook, measured on the voice's own stem: the moments a start can open with the voice alone
// (plan/starts.ts «Voice alone»). The sentences of the prep (data/stems `lines`) are heard to a tenth of a second or two, and
// a bare voice that opens there is cut in the middle of a syllable. Pure.
import type { FrameSource } from '../frames.ts';
import type { Lines } from '../plan/lines.ts';
import { STARTS } from '../config.ts';

const STEP_SEC = 0.02;

/** A breath: this long before the hook, and whether a sentence starts from it. */
export interface Breath {
  sec: number;
  sentence: boolean;
}

/**
 * The breaths from which the voice then sings into the hook with no long hole, nearest first. `startSec`: the song second `voice` starts at;
 * `scale` undoes a stem's stored gain.
 */
export function breathsBefore(voice: FrameSource, sampleRate: number, startSec: number, hookSec: number, lines: Lines | null, scale = 1): Breath[] {
  const cfg = STARTS.breaths;
  const steps = Math.floor(Math.min(STARTS.maxSec + 0.5, hookSec - startSec) / STEP_SEC);
  if (steps < 10) return [];
  const per = Math.round(STEP_SEC * sampleRate);
  const first = Math.round((hookSec - startSec) * sampleRate) - steps * per;
  const channels = voice.frames(first, first + steps * per);
  const level = Array.from({ length: steps }, (_, k) => {
    let sum = 0;
    for (const c of channels) for (let i = k * per; i < (k + 1) * per && i < c.length; i++) sum += c[i] * c[i];
    return Math.sqrt(sum / Math.max(1, channels.length * per));
  });
  const loud = [...level].sort((a, b) => a - b)[Math.floor(0.9 * steps)];
  if (20 * Math.log10(loud * scale + 1e-9) < cfg.loudDb) return []; // too faint to be alone
  // Where a sentence starts a shorter, shallower breath will do.
  const near = (k: number) => lines?.some(([from]) => Math.abs(hookSec - (steps - k) * STEP_SEC - from) <= cfg.nearSec) ?? false;
  const under = (k: number, db: number) => level[k] < loud * 10 ** (db / 20);
  const quiet = level.map((_, k) => under(k, cfg.quietDb));
  const rests = level.map((_, k) => under(k, near(k) ? cfg.sentenceDb : cfg.quietDb));
  const out: Breath[] = [];
  let hole = 0; // quiet steps in a row, walking back from the hook
  let rest = 0; // …and steps of a breath
  for (let k = steps - 1; k >= 0; k--) {
    hole = quiet[k] ? hole + 1 : 0;
    if (hole * STEP_SEC > cfg.holeSec) break;
    rest = rests[k] ? rest + 1 : 0;
    // The quiet before a word: it opens in its last moment, with the word whole.
    if (rest === Math.round(cfg.minSec / STEP_SEC) && k + rest < steps) out.push({ sec: (steps - k - 1) * STEP_SEC, sentence: near(k + 1) });
  }
  return out;
}
