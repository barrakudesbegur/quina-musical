// A song's level, a few hundred values a second, worked out as its audio streams in, and the canvases it is drawn on.
const PER_SEC = 400;

export interface Peaks {
  /** RMS of every 1/400 s. */
  rms: Float32Array;
  /** The loudest of them, so a quiet song fills its picture too. */
  loudest: number;
}

const PEAKS = new WeakMap<AudioBuffer, Peaks>();

export function peaksOf(buffer: AudioBuffer): Peaks {
  let peaks = PEAKS.get(buffer);
  if (!peaks) {
    peaks = { rms: new Float32Array(Math.ceil(buffer.length / binOf(buffer))), loudest: 1e-6 };
    PEAKS.set(buffer, peaks);
  }
  return peaks;
}

const binOf = (buffer: AudioBuffer): number => Math.round(buffer.sampleRate / PER_SEC);

/** Song samples [from, to) came in (SongLoader's `onFill`): their peaks. */
export function fillPeaks(buffer: AudioBuffer, from: number, to: number): void {
  const peaks = peaksOf(buffer);
  const bin = binOf(buffer);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  for (let i = Math.floor(from / bin); i < Math.min(peaks.rms.length, Math.ceil(to / bin)); i++) {
    const end = Math.min(buffer.length, (i + 1) * bin);
    let sum = 0;
    let count = 0;
    for (let s = i * bin; s < end; s += 2, count++) {
      let v = 0;
      for (const channel of channels) v += channel[s];
      sum += (v / channels.length) ** 2;
    }
    const rms = Math.sqrt(sum / Math.max(1, count));
    peaks.rms[i] = rms;
    if (rms > peaks.loudest) peaks.loudest = rms;
  }
}

/** A level as a share of the picture's height. The loudest moments are single drum hits: they may be cut off, so the rest
 * has the height to show its shape. */
export const heightOf = (level: number, loudest: number): number => Math.min(1, 1.25 * (level / loudest) ** 0.8);

export interface Surface {
  g: CanvasRenderingContext2D;
  /** In device pixels. */
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
}

/** The canvas at its box's size in device pixels, empty. */
export function surfaceOf(canvas: HTMLCanvasElement): Surface | null {
  const ratio = devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  const g = canvas.getContext('2d');
  if (!g || !width || !height) return null;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  g.clearRect(0, 0, width, height);
  return { g, width, height, ratio };
}

/** A bar every 2 CSS pixels across [from, to) seconds, `level(a, b)` (0 to 1) high, round the middle of [top, bottom). */
export function drawBars(s: Surface, from: number, to: number, box: { top: number; bottom: number }, color: string, level: (a: number, b: number) => number): void {
  const step = 2 * s.ratio;
  const perPx = (to - from) / s.width;
  const tall = box.bottom - box.top;
  s.g.fillStyle = color;
  for (let px = 0; px < s.width; px += step) {
    const h = level(from + px * perPx, from + (px + step) * perPx) * tall;
    if (h > 0) s.g.fillRect(px, box.top + (tall - h) / 2, step - s.ratio * 0.6, h);
  }
}

/** The mean of `values` (one every `1/perSec` s) over [a, b); 0 outside them. */
export function meanOver(values: ArrayLike<number>, perSec: number, a: number, b: number): number {
  const first = Math.max(0, Math.floor(a * perSec));
  const end = Math.min(values.length, Math.max(first + 1, Math.floor(b * perSec)));
  let sum = 0;
  for (let i = first; i < end; i++) sum += values[i];
  return end > first && b > 0 ? sum / (end - first) : 0;
}

export function drawSongLevel(s: Surface, peaks: Peaks, from: number, to: number, box: { top: number; bottom: number }, color: string): void {
  drawBars(s, from, to, box, color, (a, b) => heightOf(meanOver(peaks.rms, PER_SEC, a, b), peaks.loudest));
}
