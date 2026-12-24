// How long a Check's suspense lasts and where its heart beats: the more is at stake, the longer, and always in time with
// the music it comes out of. Only what the room already knows decides it (how many songs the card has got right, how many
// it needs, the music playing), never what the song turns out to be: a length that gave the answer away would be worse
// than no suspense. Pure; show.ts reveals with it, audio/synth/check-suspense.ts plays it, and the projector and the
// consoles pulse on the same heartbeats (`CheckSuspense`).
import type { WinKind } from '@quina/protocol';
import type { BeatGrid } from './beat.ts';

export interface SuspenseTuning {
  /** The first song of any card, and the last of a Line and of a full card: what the length aims for, in seconds. */
  firstSec: number;
  lastLineSec: number;
  lastCardSec: number;
  /** The heart's fast pulse: the music's beat, halved or doubled into this range. */
  pulseSec: readonly [number, number];
  /** With no music to follow. */
  freePulseSec: number;
}

export interface SuspenseTiming {
  sec: number;
  /** Each heartbeat, in seconds from its start: every other pulse, then every one of the last three. */
  heartbeats: number[];
}

export function suspenseTiming({ index, total, kind }: { index: number; total: number; kind: WinKind }, grid: BeatGrid | null, start: number, t: SuspenseTuning): SuspenseTiming {
  const stake = total > 1 ? Math.min(1, index / (total - 1)) : 1;
  const target = t.firstSec + ((kind === 'line' ? t.lastLineSec : t.lastCardSec) - t.firstSec) * stake ** 1.5;
  let pulse = grid ? 60 / grid.bpm : t.freePulseSec;
  while (pulse < t.pulseSec[0]) pulse *= 2;
  while (pulse > t.pulseSec[1]) pulse /= 2;
  // The first heartbeat waits for the music's next pulse; one just gone counts as now.
  const past = grid ? (((start - grid.downbeatAt) % pulse) + pulse) % pulse : 0;
  const lead = past < 0.03 ? -past : pulse - past;
  const pulses = Math.max(3, 2 * Math.round(((target - lead) / pulse - 1) / 2) + 1);
  const heartbeats = Array.from({ length: pulses }, (_, i) => i).filter((i) => i >= pulses - 3 || i % 2 === 0);
  // Whole milliseconds: the screens are told in them.
  const at = (i: number) => Math.max(0, Math.round((lead + i * pulse) * 1000)) / 1000;
  return { sec: at(pulses), heartbeats: heartbeats.map(at) };
}
