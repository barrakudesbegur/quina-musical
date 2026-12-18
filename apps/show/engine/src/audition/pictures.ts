// The audition pages' canvases: a song's waveform peaks, a canvas sized to its box, and the quick review's two pictures
// (the whole song with its candidates; the bars around the landing, counted in fours from the hook).
import { barLines, type Landing } from './review.ts';
import type { HookCandidate } from './override.ts';
import type { AuditionAnalysis } from './song-data.ts';

const PEAKS_PER_SEC = 400;

/** The lowest and highest sample of every 1/400 s of a song, and its level there (RMS). */
export interface Peaks {
  mins: Float32Array;
  maxs: Float32Array;
  rms: Float32Array;
  /** The loudest level, so a quiet song fills its picture too. */
  loudest: number;
}

export function computePeaks(buffer: AudioBuffer): Peaks {
  const peaks = noPeaks(buffer);
  binPeaks(peaks, buffer, 0, peaks.mins.length);
  return peaks;
}

/** A song's peaks before any of it is in: silence. */
function noPeaks(buffer: AudioBuffer): Peaks {
  const count = Math.ceil(buffer.length / Math.round(buffer.sampleRate / PEAKS_PER_SEC));
  return { mins: new Float32Array(count), maxs: new Float32Array(count), rms: new Float32Array(count), loudest: 1e-6 };
}

/** The peaks of bins [first, last) from the buffer as it is now. */
function binPeaks(peaks: Peaks, buffer: AudioBuffer, first: number, last: number): void {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const bin = Math.round(buffer.sampleRate / PEAKS_PER_SEC);
  const { mins, maxs, rms } = peaks;
  for (let i = first; i < last; i++) {
    let lo = 1;
    let hi = -1;
    let sum = 0;
    const end = Math.min(buffer.length, (i + 1) * bin);
    for (let s = i * bin; s < end; s += 2) {
      let v = 0;
      for (const ch of channels) v += ch[s];
      v /= channels.length;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      sum += v * v;
    }
    mins[i] = lo;
    maxs[i] = hi;
    rms[i] = Math.sqrt(sum / (bin / 2));
    if (rms[i] > peaks.loudest) peaks.loudest = rms[i];
  }
}

/** Each buffer's peaks, worked out once: a streamed song's are brought up to date as its spans come in. */
const PEAKS = new WeakMap<AudioBuffer, Peaks>();
export function peaksOf(buffer: AudioBuffer): Peaks {
  let peaks = PEAKS.get(buffer);
  if (!peaks) {
    peaks = computePeaks(buffer);
    PEAKS.set(buffer, peaks);
  }
  return peaks;
}

/**
 * A span of a streamed song came in (song samples, SongLoader `onFill`): its peaks there. A streamed song's peaks are
 * only ever worked out span by span, as it comes in, never all at once.
 */
export function refreshPeaks(buffer: AudioBuffer, from: number, to: number): void {
  let peaks = PEAKS.get(buffer);
  if (!peaks) {
    peaks = noPeaks(buffer);
    PEAKS.set(buffer, peaks);
  }
  const bin = Math.round(buffer.sampleRate / PEAKS_PER_SEC);
  binPeaks(peaks, buffer, Math.floor(from / bin), Math.min(peaks.mins.length, Math.ceil(to / bin)));
}

export interface Surface {
  g: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
}

/** The canvas at its box's size in device pixels, its transform reset. */
export function sizeCanvas(canvas: HTMLCanvasElement): Surface {
  const ratio = devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2D canvas context');
  g.setTransform(1, 0, 0, 1, 0, 0);
  return { g, width, height, ratio };
}

/** Draw the waveform of [from, to) song seconds across the surface, round its middle line. */
export function drawWave({ g, width, height }: Surface, peaks: Peaks, from: number, to: number, color: string): void {
  const mid = height / 2;
  g.fillStyle = color;
  const step = ((to - from) / width) * PEAKS_PER_SEC;
  for (let px = 0; px < width; px++) {
    const first = Math.floor(from * PEAKS_PER_SEC + px * step);
    const end = Math.max(first + 1, Math.floor(from * PEAKS_PER_SEC + (px + 1) * step));
    if (end <= 0 || first >= peaks.mins.length) continue;
    let lo = 1;
    let hi = -1;
    for (let i = Math.max(0, first); i < Math.min(end, peaks.mins.length); i++) {
      if (peaks.mins[i] < lo) lo = peaks.mins[i];
      if (peaks.maxs[i] > hi) hi = peaks.maxs[i];
    }
    const top = mid - hi * mid * 0.92;
    g.fillRect(px, top, 1, Math.max(1, mid - lo * mid * 0.92 - top));
  }
}

/**
 * The song's level over [from, to), as bars `step` CSS pixels wide: a loud master's peaks fill the picture from end to end,
 * and its level is what shows the choruses, the breaks and the beats.
 */
export function drawLevel({ g, width, height, ratio }: Surface, peaks: Peaks, from: number, to: number, step: number, color: string): void {
  g.fillStyle = color;
  const w = step * ratio;
  const perPx = ((to - from) / width) * PEAKS_PER_SEC;
  for (let px = 0; px < width; px += w) {
    const first = Math.max(0, Math.floor(from * PEAKS_PER_SEC + px * perPx));
    const end = Math.min(peaks.rms.length, Math.max(first + 1, Math.floor(from * PEAKS_PER_SEC + (px + w) * perPx)));
    let sum = 0;
    for (let i = first; i < end; i++) sum += peaks.rms[i];
    if (end <= first || from * PEAKS_PER_SEC + px * perPx < 0) continue;
    const h = (sum / (end - first) / peaks.loudest) ** 0.8 * height * 1.15;
    g.fillRect(px, (height - h) / 2, w - ratio / 2, h);
  }
}

/** The pictures' colours, from the page's tokens. */
export interface Colors {
  wave: string;
  quiet: string;
  bar: string;
  beat: string;
  hook: string;
  onHook: string;
  other: string;
  text: string;
  playhead: string;
  phrase: string;
  pickup: string;
  font: string;
}

export function colorsOf(el: HTMLElement): Colors {
  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(name).trim();
  return {
    wave: token('--color-cyan'), quiet: token('--color-periwinkle'), bar: token('--color-divider'), beat: token('--color-panel'), hook: token('--color-accent'),
    onHook: token('--color-ink'), other: token('--color-mist'), text: token('--color-text'), playhead: token('--color-white'), phrase: token('--color-surface'),
    pickup: token('--color-orange'), font: token('--font-body') || 'sans-serif',
  };
}

/** A label on a small filled tag, its left edge (or its middle, or its right edge) at `x`. */
export function tag({ g, ratio, width }: Surface, text: string, x: number, y: number, fill: string, ink: string, font: string, align: 'left' | 'centre' | 'right' = 'left'): void {
  g.font = `900 ${12 * ratio}px ${font}`;
  const w = g.measureText(text).width + 10 * ratio;
  const left = Math.max(0, Math.min(width - w, align === 'centre' ? x - w / 2 : align === 'right' ? x - w : x));
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(left, y, w, 18 * ratio, 5 * ratio);
  g.fill();
  g.fillStyle = ink;
  g.textBaseline = 'middle';
  g.fillText(text, left + 5 * ratio, y + 9.5 * ratio);
}

export interface SongPicture {
  analysis: AuditionAnalysis;
  peaks: Peaks;
  candidates: readonly HookCandidate[];
  /** The candidate being heard, and where it lands now. */
  current: number;
  landing: Landing;
  position: number;
  /** Where the hook is drawn: the landing, or on its way there (glide.ts). */
  hookSec: number;
}

/** The whole song: its waveform, every candidate by its number, the landing and the playhead. */
export function drawSong(canvas: HTMLCanvasElement, { analysis, peaks, candidates, current, position, hookSec }: SongPicture, c: Colors): void {
  const s = sizeCanvas(canvas);
  const { g, width, height, ratio } = s;
  const duration = analysis.source.durationSec;
  const x = (t: number) => (t / duration) * width;
  g.clearRect(0, 0, width, height);
  drawLevel(s, peaks, 0, duration, 2, c.quiet);
  for (const [i, candidate] of candidates.entries()) {
    if (i === current) continue;
    g.fillStyle = c.other;
    g.fillRect(x(candidate.downbeatSec) - ratio / 2, 0, ratio, height);
    tag(s, String(i + 1), x(candidate.downbeatSec), height - 18 * ratio, c.other, c.onHook, c.font, 'centre');
  }
  const at = x(hookSec);
  g.fillStyle = c.hook;
  g.fillRect(at - 1.5 * ratio, 0, 3 * ratio, height);
  if (candidates.length) tag(s, String(current + 1), at, height - 18 * ratio, c.hook, c.onHook, c.font, 'centre');
  g.fillStyle = c.playhead;
  g.fillRect(x(position) - ratio, 0, 2 * ratio, height);
}

const BARS_BEFORE = 4;
const BARS_AFTER = 8;

/** The span the close picture shows: 4 bars before the landing and 8 after, or round the playhead when it is elsewhere. */
export function closeSpan(landing: number, barSec: number, position: number, duration: number): { from: number; to: number } {
  const length = (BARS_BEFORE + BARS_AFTER) * barSec;
  const from = landing - BARS_BEFORE * barSec;
  if (position >= from && position <= from + length) return { from, to: from + length };
  // Elsewhere: whole pages from there, so the picture stands still while it plays.
  const page = from + Math.floor((Math.min(position, duration) - from) / length) * length;
  return { from: page, to: page + length };
}

/** What the bars' picture shows: its span, and the hook and its bars as they are drawn now (moving, or dragged). */
export interface BarsView {
  from: number;
  to: number;
  /** The song's bar lines are drawn this much later than the landing has them: they slide into place when a beat nudge
   *  moves them (glide.ts), and stand still while the wave is dragged. */
  gridDelta: number;
  /** The hook's words on its tag: «Hook», «Hook +1 beat». */
  hookLabel: string;
  /** While the wave is dragged: where it would land if dropped now, and its words. */
  ghost: { sec: number; label: string } | null;
}

/**
 * The bars around the landing: the phrases shaded in fours from it, the beats, the waveform, the hook, the playhead.
 * The hook is drawn at `hookSec` (the picture's own, as it glides or is dragged), the wave at its song seconds.
 */
export function drawBars(canvas: HTMLCanvasElement, { analysis, peaks, landing, position, hookSec }: SongPicture, view: BarsView, pickupSec: number, c: Colors): void {
  const { from, to, gridDelta } = view;
  const s = sizeCanvas(canvas);
  const { g, width, height, ratio } = s;
  const x = (t: number) => ((t - from) / (to - from)) * width;
  g.clearRect(0, 0, width, height);
  const bars = barLines(analysis, landing, from - (to - from) - Math.abs(gridDelta), to + (to - from) + Math.abs(gridDelta)).map((b) => ({ ...b, sec: b.sec + gridDelta }));
  // Every other phrase of 4 bars is shaded.
  for (const [i, b] of bars.entries()) {
    const next = bars[i + 1]?.sec ?? to;
    if (Math.floor(b.fromHook / 4) % 2 === 0) {
      g.fillStyle = c.phrase;
      g.fillRect(x(b.sec), 0, x(next) - x(b.sec), height);
    }
  }
  g.fillStyle = c.bar;
  for (const beat of analysis.beats) if (beat >= from && beat <= to) g.fillRect(x(beat), height - 8 * ratio, ratio, 8 * ratio);
  const at = hookSec;
  if (pickupSec > 0) {
    g.fillStyle = c.pickup;
    g.fillRect(x(at - pickupSec), height - 12 * ratio, x(at) - x(at - pickupSec), 12 * ratio);
  }
  drawLevel(s, peaks, from, to, 2, c.wave);
  for (const b of bars) {
    if (b.sec < from || b.sec > to || b.fromHook === 0) continue;
    g.fillStyle = c.bar;
    g.fillRect(x(b.sec) - (b.phrase ? ratio : ratio / 2), 0, b.phrase ? 2 * ratio : ratio, height);
    if (b.phrase) {
      tag(s, `${b.fromHook > 0 ? '+' : '−'}${Math.abs(b.fromHook)} bars`, x(b.sec), 0, c.bar, c.text, c.font);
    }
  }
  if (view.ghost && view.ghost.sec >= from && view.ghost.sec <= to) {
    // Where a drop now lands: a dashed line and its words, under the hook's tag.
    const gx = x(view.ghost.sec);
    g.strokeStyle = c.hook;
    g.lineWidth = 2 * ratio;
    g.setLineDash([5 * ratio, 4 * ratio]);
    g.beginPath();
    g.moveTo(gx, 22 * ratio);
    g.lineTo(gx, height);
    g.stroke();
    g.setLineDash([]);
    // Its words on the side away from the hook line, so neither hides the other.
    const right = gx < x(hookSec);
    tag(s, view.ghost.label, gx + (right ? -4 : 4) * ratio, 22 * ratio, c.other, c.onHook, c.font, right ? 'right' : 'left');
  }
  if (at >= from && at <= to) {
    g.fillStyle = c.hook;
    g.fillRect(x(at) - 1.5 * ratio, 0, 3 * ratio, height);
    tag(s, view.hookLabel, x(at), 0, c.hook, c.onHook, c.font);
  }
  g.fillStyle = c.playhead;
  g.fillRect(x(position) - ratio, 0, 2 * ratio, height);
}
