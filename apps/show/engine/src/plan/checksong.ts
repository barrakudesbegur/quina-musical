// A Check's revealed song (D107): it starts at its hook's pickup and plays on until the next reveal, a step back or
// the Check's end; near its end it repeats its last phrase, as a song left playing does anywhere else (D239,
// plan/loop.ts). Pure: where the audio dies (its tail measured on the decoded buffer), the loop, how far into a pass a
// late start goes, and when the snippet can hand over to the full song. audio/check.ts plays it.
import { lastBarsLoop, lastPhraseLoop } from './loop.ts';
import type { Analysis } from '../analysis.ts';
import type { FrameSource } from '../frames.ts';

/** A looping buffer, in its own seconds: the first pass plays from `startSec` (the pickup), every pass reaches `outSec`
 * and the next one plays from `fromSec`, fading in over the outgoing pass's last `xfadeSec` (equal power). */
export interface CheckLoop {
  startSec: number;
  fromSec: number;
  outSec: number;
  xfadeSec: number;
}

export interface TailOptions {
  /** The reference: the hook, from its pickup, this long. */
  refStartSec: number;
  refSec: number;
  /** The RMS windows the tail is measured in. */
  windowSec: number;
  /** The audio counts as dead once it stays this far under the reference (dB, negative). */
  dropDb: number;
}

const meanSquare = (source: FrameSource, from: number, to: number): number => {
  let sum = 0;
  let n = 0;
  for (const data of source.frames(from, to)) {
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    n += data.length;
  }
  return n ? sum / n : 0;
};

/**
 * Where the song's audio dies (seconds): the end of the last window, counted from the end, whose RMS is within
 * `dropDb` of the hook's. Trailing silence and the quiet end of a fade-out stay out, so a loop jumps back while the
 * song is still loud. It only reads the tail (and the reference), so it is cheap on a whole song. A song that is never
 * that loud after its hook ends where the reference does.
 */
export function audibleEndSec(song: FrameSource, sampleRate: number, { refStartSec, refSec, windowSec, dropDb }: TailOptions): number {
  const length = song.length;
  const refFrom = Math.round(refStartSec * sampleRate);
  const refTo = Math.min(length, refFrom + Math.round(refSec * sampleRate));
  const threshold = meanSquare(song, refFrom, refTo) * 10 ** (dropDb / 10);
  const win = Math.max(1, Math.round(windowSec * sampleRate));
  for (let to = length; to - win >= refTo; to -= win) {
    if (meanSquare(song, to - win, to) >= threshold) return to / sampleRate;
  }
  return refTo / sampleRate;
}

export interface SongLoopOptions {
  analysis: Analysis;
  /** The hook's pickup: the first pass starts here. */
  startSec: number;
  /** The hook's downbeat index: phrases count from it (as from a landed hook). Null: none known. */
  hookDownbeatIndex: number | null;
  /** Where the audio dies (audibleEndSec). */
  audibleEndSec: number;
  /** LOOP.stayTailSec: the loop ends at least this long before the song does, as Aguanta's. */
  stayTailSec: number;
  /** The phrase loop's crossfade (LOOP.fadeSec: a click guard on the downbeat, as Aguanta's). */
  phraseXfadeSec: number;
  /** The crossfade back to the pickup when the song has no phrase to loop. */
  pickupXfadeSec: number;
}

/**
 * The loop of a revealed song, the same as a song left playing anywhere else (D239, plan/loop.ts): from the hook's
 * pickup it plays on into its last full phrase (8 bars, else 4, counted from the hook) that ends before its tail, and
 * repeats that phrase, else its last 4 bars. The tail is `stayTailSec`, or longer when the audio dies earlier (a long
 * fade, trailing silence), so the loop never jumps out of the quiet. Only a song with no such bars (no beat grid) jumps
 * back to its pickup instead (pickupLoop).
 */
export function songLoop({ analysis, startSec, hookDownbeatIndex, audibleEndSec, stayTailSec, phraseXfadeSec, pickupXfadeSec }: SongLoopOptions): CheckLoop {
  const tailSec = Math.max(stayTailSec, analysis.source.durationSec - audibleEndSec);
  const deck = { startCtx: 0, offset: 0, rate: 1 };
  const phrase = lastPhraseLoop({ analysis, deck, landedDownbeatIndex: hookDownbeatIndex }, startSec, tailSec) ?? lastBarsLoop({ analysis, deck }, startSec, tailSec);
  if (phrase) return { startSec, fromSec: phrase.fromSec, outSec: phrase.toSec, xfadeSec: phraseXfadeSec };
  return pickupLoop({ startSec, endSec: Math.min(audibleEndSec, analysis.source.durationSec), xfadeSec: pickupXfadeSec });
}

/**
 * The loop back to the pickup (a snippet, or a song with no beat grid): each pass plays from `startSec` until `endSec`
 * (where its usable audio ends), the next one fading in over the outgoing pass's last `xfadeSec`. Never shorter than one
 * crossfade.
 */
export function pickupLoop({ startSec, endSec, xfadeSec }: { startSec: number; endSec: number; xfadeSec: number }): CheckLoop {
  return { startSec, fromSec: startSec, outSec: Math.max(startSec + 2 * xfadeSec, endSec), xfadeSec };
}

/**
 * Where a voice that should have started at its reveal starts in its buffer when it starts `lateSec` after it: as far
 * into the pass as the reveal is old, so it stays in time with the screens, unless that leaves less than `minAheadSec`
 * before the jump: then from the pickup.
 */
export function entryOffset(loop: CheckLoop, lateSec: number, minAheadSec: number): number {
  const offset = loop.startSec + Math.max(0, lateSec);
  return offset <= loop.outSec - minAheadSec ? offset : loop.startSec;
}

/** The first audio frame at or after `t` (seconds), so voices that must line up start on whole samples. */
export function atFrame(t: number, sampleRate: number): number {
  return Math.ceil(t * sampleRate - 1e-6) / sampleRate;
}

/** A voice on the audio clock: from `at` it plays its buffer from `offsetSec`, and its buffer's 0 is `originSec` in the
 * song (the snippet's pickup, or 0 for the song itself). */
export interface VoiceClock {
  at: number;
  offsetSec: number;
  originSec: number;
}

/** The song second that voice plays at context time `t`. */
export function songSecAt(voice: VoiceClock, t: number): number {
  return voice.originSec + voice.offsetSec + (t - voice.at);
}

/**
 * When the snippet hands over to the full song: the first frame `leadSec` from now, once the snippet is at its level
 * (`voiceAt`), so long as the handover's crossfade ends by `outAt` (where the snippet's own pass starts fading out).
 * Null: too late in this pass; the next pass is the song's.
 */
export function handoverAt({ now, voiceAt, outAt, leadSec, xfadeSec, sampleRate }: { now: number; voiceAt: number; outAt: number; leadSec: number; xfadeSec: number; sampleRate: number }): number | null {
  const at = atFrame(Math.max(now + leadSec, voiceAt), sampleRate);
  return at + xfadeSec <= outAt ? at : null;
}

/** An equal-power crossfade's two gain curves, `points` long, scaled to `level`: the outgoing voice's and the incoming's. */
export function equalPowerCurves(level: number, points: number): { out: Float32Array; in: Float32Array } {
  const out = new Float32Array(points);
  const inc = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = points > 1 ? i / (points - 1) : 1;
    out[i] = level * Math.cos((x * Math.PI) / 2);
    inc[i] = level * Math.sin((x * Math.PI) / 2);
  }
  return { out, in: inc };
}

/**
 * The snippet's exact start in the song: the index rounds its pickup to 0.1 ms, a few samples off, and the handover
 * plays both together. The lag within ±`searchFrames` frames of `startSec` where the snippet's samples (from
 * `fromSec` in, past its fade-in, `lengthSec` of them) best match the song's.
 */
export function snippetStartSec(snippet: Float32Array, song: FrameSource, sampleRate: number, startSec: number, { searchFrames = 8, fromSec = 0.1, lengthSec = 0.05 } = {}): number {
  const base = Math.round(startSec * sampleRate);
  const from = Math.round(fromSec * sampleRate);
  const n = Math.min(Math.round(lengthSec * sampleRate), snippet.length - from);
  // The song's first channel over every lag's frames, read once.
  const first = base - searchFrames + from;
  const window = song.frames(Math.max(0, first), base + searchFrames + from + Math.max(0, n))[0] ?? new Float32Array(0);
  const windowStart = Math.max(0, first);
  let best = 0;
  let bestError = Infinity;
  for (let lag = -searchFrames; lag <= searchFrames; lag++) {
    const at = base + lag + from;
    if (at < 0 || at + n > song.length || n <= 0) continue;
    let error = 0;
    for (let i = 0; i < n; i++) {
      const d = snippet[from + i] - window[at - windowStart + i];
      error += d * d;
    }
    if (error < bestError) {
      bestError = error;
      best = lag;
    }
  }
  return (base + best) / sampleRate;
}

/**
 * Pausa (D128): which pass plays at `t` and where in its buffer. The pass scheduled last (`voice`) once it has started,
 * else the one before it, still playing up to the jump (`prev`); a pass not started yet at all is at its offset.
 */
export function passAt<V extends VoiceClock>(voice: V, prev: V | null, t: number): { pass: V; offsetSec: number } {
  const pass = voice.at <= t || !prev ? voice : prev;
  return { pass, offsetSec: pass.offsetSec + Math.max(0, t - pass.at) };
}

/**
 * Where and how a pass Pausa saved at `offsetSec` resumes (D135): from where it was, fading in over `fadeSec`, or
 * faster when the jump comes sooner (the fade ends before the jump's crossfade starts, `marginSec` ahead); only when
 * that leaves less than `minFadeSec`, from where its loop repeats, over the whole fade.
 */
export function resumePass(loop: CheckLoop, offsetSec: number, fadeSec: number, { marginSec = 0.05, minFadeSec = 0.1 } = {}): { offsetSec: number; fadeSec: number } {
  const room = loop.outSec - loop.xfadeSec - marginSec - offsetSec;
  if (room >= minFadeSec) return { offsetSec, fadeSec: Math.min(fadeSec, room) };
  return { offsetSec: loop.fromSec, fadeSec };
}

/**
 * A ✗'s broken tape (audio/fx/broken-tape.ts): when its onset runs, on the audio clock. It starts `breakAt` (the
 * reveal plus FLOW.check.missBreakAfterSec, or a resumed one's remaining time) and lasts `onsetSec`; one due before
 * `now` is already over, the tape broken from the start (`on`).
 */
export function breakOnset(breakAt: number, now: number, onsetSec: number): { on: true } | { on: false; from: number; to: number } {
  return breakAt <= now ? { on: true } : { on: false, from: breakAt, to: breakAt + onsetSec };
}

/**
 * The extra delay that makes the tape "groan" down `semitones` over `onsetSec`: a delay line growing at d′ plays at
 * 1 − d′, so it drops to 2^(−semitones/12) for the onset and comes back to speed after, with that much more latency
 * (the speed overall never changes, so the voice clock, the loops and Pausa's position stay right).
 */
export function groanDelaySec(semitones: number, onsetSec: number): number {
  return onsetSec * (1 - 2 ** (-semitones / 12));
}

/** The wow of a delay line swinging ±`depthSec` at `hz`: the largest pitch deviation it gives, in cents. */
export function wowCents(depthSec: number, hz: number): number {
  return 1200 * Math.log2(1 + 2 * Math.PI * hz * depthSec);
}
