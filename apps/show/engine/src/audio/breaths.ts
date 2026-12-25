// Where a singer breathes before a hook, measured on the voice's own stem: the moments a start can open with the voice alone
// (plan/starts.ts «Voice alone»). The sentences of the prep (data/stems `lines`) are heard to a tenth of a second or two, and
// a bare voice that opens there is cut in the middle of a syllable. Pure.
import type { FrameSource } from '../frames.ts';
import type { Lines } from '../plan/lines.ts';
import { STARTS } from '../config.ts';

const STEP_SEC = 0.02;

/**
 * Seconds before the hook of each breath from which the voice then sings into the hook with no long hole, nearest first.
 * Those next to a sentence's start come alone when there are any. `startSec`: the song second `voice` starts at.
 */
export function breathsBefore(voice: FrameSource, sampleRate: number, startSec: number, hookSec: number, lines: Lines | null): number[] {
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
  const quiet = level.map((x) => x < loud * 10 ** (cfg.quietDb / 20));
  const out: number[] = [];
  let hole = 0; // quiet steps in a row, walking back from the hook
  for (let k = steps - 1; k >= 0; k--) {
    if (!quiet[k]) {
      hole = 0;
      continue;
    }
    hole++;
    if (hole * STEP_SEC > cfg.holeSec) break;
    // The quiet before a word: it opens in its last moment, with the word whole.
    if (hole === Math.round(cfg.minSec / STEP_SEC) && k + hole < steps) out.push((steps - k - 1) * STEP_SEC);
  }
  const atSentence = out.filter((b) => lines?.some(([from]) => Math.abs(hookSec - b - from) <= cfg.nearSec));
  return atSentence.length ? atSentence : out;
}
