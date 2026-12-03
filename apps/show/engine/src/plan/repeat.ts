// The Repeat (GLOSSARY): a song or track left playing plays to its real end, then starts again from its beginning, for as
// long as nobody moves on (U260 (a), the user's Q7 of 3 Dec: «Aguanta», «Parlem», the claim pad's hold, auto-advance off,
// «Enrere», the safety net, the Check's reveals, a Line's Celebration with «Cançó guanyadora», and the fail songs that
// aren't game music). Its seam is a trimmed restart (U261 (a), Q8): each pass is cut once the ending gets quiet (where
// its audio dies, so a long fade or trailing silence never plays), crossfading over REPEAT.xfadeSec into the next pass,
// which starts at the song's first sound (after the file's leading silence): the pass's last 0.15 s fades out as the
// song's first 0.15 s fades in (equal power), so there is never silence at the seam.
//
// Pure: where a decoded song's sound starts and dies (measured on its frames, once per buffer by the callers), the seam
// from them, where the playing song's next seam falls, and the baked seam of a buffer that loops by itself.
import type { Analysis } from '../analysis.ts';
import type { FrameSource } from '../frames.ts';
import { bestHook } from './hooks.ts';
import type { DeckClock } from './timeline.ts';

/** The Repeat's measurements and seam (config.ts REPEAT): the values read here. */
export interface RepeatTuning {
  /** The crossfade at the seam. */
  xfadeSec: number;
  /** The reference loudness: a song's best hook, from its pickup, this long (a track with no hook: the whole track). */
  refSec: number;
  /** Where the ending gets quiet: RMS windows this long, from the end back, until one is within `endDropDb` of the
   * reference (dB, negative). */
  endWindowSec: number;
  endDropDb: number;
  /** Where the sound starts: RMS windows this long, from the start on, until one is within `startDropDb` of it. */
  startWindowSec: number;
  startDropDb: number;
}

/** Where a decoded song's sound starts and dies, in song seconds. */
export interface SoundBounds {
  /** Its first sound: the start of its first window within `startDropDb` of the reference. */
  startSec: number;
  /** Where its ending gets quiet: the end of its last window within `endDropDb` of the reference. */
  endSec: number;
}

/** A song's Repeat seam, in song seconds. */
export interface RepeatSeam {
  /** Where each pass starts again: its first sound. The next pass starts there `xfadeSec` before the cut, fading in. */
  fromSec: number;
  /** Where each pass is cut: where its ending gets quiet. The pass fades out over its last `xfadeSec` up to here. */
  cutSec: number;
  xfadeSec: number;
}

/** The reference a song's sound is measured against: its best hook from the pickup (a track with none: all of it). */
export interface Reference {
  startSec: number;
  sec: number;
}

const CHUNK_SEC = 1;

/** The mean square of frames [from, to) over every channel, read a second at a time (never the whole song at once). */
function meanSquare(source: FrameSource, from: number, to: number, chunk: number): number {
  let sum = 0;
  let n = 0;
  for (let a = from; a < to; a += chunk) {
    for (const data of source.frames(a, Math.min(to, a + chunk))) {
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      n += data.length;
    }
  }
  return n ? sum / n : 0;
}

/**
 * Where the song's audio dies (seconds): the end of the last window, counted from the end, whose RMS is within `dropDb`
 * of the reference's. Trailing silence and the quiet end of a fade-out stay out. It only reads the tail (back into the
 * reference at the furthest: a track measured against all of itself), so it is cheap on a whole song. A song that is
 * never that loud from the reference on ends where the reference does.
 */
export function audibleEndSec(song: FrameSource, sampleRate: number, ref: Reference, { windowSec, dropDb }: { windowSec: number; dropDb: number }): number {
  const length = song.length;
  const refFrom = Math.round(ref.startSec * sampleRate);
  const refTo = Math.min(length, refFrom + Math.round(ref.sec * sampleRate));
  const threshold = meanSquare(song, refFrom, refTo, Math.round(CHUNK_SEC * sampleRate)) * 10 ** (dropDb / 10);
  const win = Math.max(1, Math.round(windowSec * sampleRate));
  for (let to = length; to - win >= refFrom; to -= win) {
    if (meanSquare(song, to - win, to, win) >= threshold) return to / sampleRate;
  }
  return refTo / sampleRate;
}

/**
 * Where the song's first sound is (seconds): the start of the first window, counted from the start, whose RMS is within
 * `dropDb` of the reference's. The file's leading silence (and the inaudible start of a fade-in) stays out. It reads
 * from the start only as far as that window, a second at a time. A song with no such window starts at 0.
 */
export function firstSoundSec(song: FrameSource, sampleRate: number, ref: Reference, { windowSec, dropDb }: { windowSec: number; dropDb: number }): number {
  const length = song.length;
  const refFrom = Math.round(ref.startSec * sampleRate);
  const refTo = Math.min(length, refFrom + Math.round(ref.sec * sampleRate));
  const chunk = Math.round(CHUNK_SEC * sampleRate);
  const threshold = meanSquare(song, refFrom, refTo, chunk) * 10 ** (dropDb / 10);
  const win = Math.max(1, Math.round(windowSec * sampleRate));
  const perChunk = Math.max(1, Math.floor(chunk / win)) * win;
  for (let a = 0; a < length; a += perChunk) {
    const channels = song.frames(a, Math.min(length, a + perChunk));
    const n = channels.reduce((m, c) => Math.max(m, c.length), 0);
    for (let w = 0; w < n; w += win) {
      let sum = 0;
      let count = 0;
      for (const data of channels) {
        const end = Math.min(data.length, w + win);
        for (let i = w; i < end; i++) sum += data[i] * data[i];
        count += Math.max(0, end - w);
      }
      if (count && sum / count >= threshold && threshold > 0) return (a + w) / sampleRate;
    }
  }
  return 0;
}

/** The reference of a song: its best hook ('best', then 'main', then any valid one), from its pickup. */
export function songReference(analysis: Analysis, tuning: Pick<RepeatTuning, 'refSec'>): Reference {
  const hook = bestHook(analysis);
  return { startSec: hook ? Math.max(0, hook.downbeatSec - (hook.pickupSec || 0)) : 0, sec: tuning.refSec };
}

/** Where a decoded song's sound starts and dies, both measured against its best hook (or the reference given). */
export function soundBounds(song: FrameSource, sampleRate: number, ref: Reference, tuning: RepeatTuning): SoundBounds {
  return {
    startSec: firstSoundSec(song, sampleRate, ref, { windowSec: tuning.startWindowSec, dropDb: tuning.startDropDb }),
    endSec: audibleEndSec(song, sampleRate, ref, { windowSec: tuning.endWindowSec, dropDb: tuning.endDropDb }),
  };
}

/**
 * The Repeat's seam of a song `durationSec` long from its measured bounds (absent: the file's start and end): it starts
 * again at its first sound and is cut where its ending gets quiet, never before a pass of two crossfades.
 */
export function repeatSeam(durationSec: number, bounds: Partial<SoundBounds> | null, xfadeSec: number): RepeatSeam {
  const fromSec = Math.min(Math.max(bounds?.startSec ?? 0, 0), Math.max(0, durationSec - 2 * xfadeSec));
  const cutSec = Math.min(durationSec, Math.max(bounds?.endSec ?? durationSec, fromSec + 2 * xfadeSec));
  return { fromSec, cutSec, xfadeSec };
}

/** Where the song is at the cut's moment, once the seam's crossfade is over: the next pass, a crossfade past its start. */
export const resumeSec = (seam: RepeatSeam): number => seam.fromSec + seam.xfadeSec;

const clockAt = (deck: DeckClock, pos: number) => deck.startCtx + (pos - deck.offset) / (deck.rate || 1);

/** When the playing song reaches its next cut (context time): on the deck's clock, or `after` when it is already past it
 * (left playing in its quiet tail: it starts again at once). The crossfade ends there: the next pass started
 * `xfadeSec` before, and plays `resumeSec` at this moment. */
export const seamAt = (deck: DeckClock, seam: RepeatSeam, after: number): number => Math.max(after, clockAt(deck, seam.cutSec));

/** One pass of the Repeat on the context clock: from one cut to the next. */
export const passSeconds = (deck: DeckClock, seam: RepeatSeam): number => (seam.cutSec - resumeSec(seam)) / (deck.rate || 1);

/**
 * When a song that runs out hands over (the auto-advance), on the context clock: `leadSec` before its audio dies
 * (`audibleEndSec`, its trailing silence and the quiet end of its fade left out), and never later than `marginSec` before
 * the file ends.
 */
export function runOutAt(deck: DeckClock & { endCtx: number }, audibleEndSec: number | null | undefined, marginSec: number, leadSec: number): number {
  const fileEnd = deck.endCtx - marginSec;
  return audibleEndSec == null ? fileEnd : Math.min(fileEnd, clockAt(deck, audibleEndSec) - leadSec);
}

/**
 * A buffer that plays the Repeat by itself, looping (an AudioBufferSourceNode's loop: the Celebration's Winning song,
 * a fail song played whole): song seconds [`firstSec`, cut) of `channels` (`firstSec` no later than the song's start),
 * where the pass's last `xfadeSec` before the cut already holds the crossfade (equal power) into the song's first
 * `xfadeSec` from its start. Played from 0 it is the song from `firstSec`; it loops from `loopStartSec` (the song's
 * `resumeSec`, where the crossfade has brought it) to its end (the cut). `channels` are the song's frames from `firstSec`
 * to the cut (a copy: they are changed in place and returned).
 */
export function bakeRepeat<C extends Float32Array>(channels: C[], sampleRate: number, firstSec: number, seam: RepeatSeam): { channels: C[]; loopStartSec: number; loopEndSec: number } {
  const first = Math.round(firstSec * sampleRate);
  const from = Math.round(seam.fromSec * sampleRate) - first;
  const length = channels.reduce((n, c) => Math.max(n, c.length), 0);
  const x = Math.max(0, Math.min(Math.round(seam.xfadeSec * sampleRate), Math.floor((length - from) / 2)));
  for (const data of channels) {
    for (let i = 0; i < x; i++) {
      const u = (i + 0.5) / x;
      const at = length - x + i;
      data[at] = data[at] * Math.cos((u * Math.PI) / 2) + data[from + i] * Math.sin((u * Math.PI) / 2);
    }
  }
  return { channels, loopStartSec: (from + x) / sampleRate, loopEndSec: length / sampleRate };
}
