// The playground's picture of a try: A's part above and B's below on one clock, with the press of Next and the landing.
import { peaksOf, drawLevel, sizeCanvas, tag, type Colors, type Peaks } from '../audition/pictures.ts';
import type { Playing } from './lab.ts';

export function drawTry(canvas: HTMLCanvasElement, { playing, a, b, now }: { playing: Playing; a: Peaks; b: Peaks; now: number }, c: Colors): void {
  const s = sizeCanvas(canvas);
  const { g, width, height, ratio } = s;
  const { plan, startedAt, aFrom, endsAt } = playing;
  const x = (t: number) => ((t - startedAt) / (endsAt - startedAt)) * width;
  const lane = (height - 22 * ratio) / 2;
  g.clearRect(0, 0, width, height);
  g.fillStyle = c.phrase;
  g.fillRect(x(plan.spinStart), 0, x(plan.T) - x(plan.spinStart), height);
  /** A song's level from `from` to `to`, its second `sec` at `from`. */
  const part = (peaks: Peaks, top: number, from: number, to: number, sec: number, color: string) => {
    const left = x(from);
    const w = Math.round(x(to) - left);
    if (w <= 0) return;
    g.save();
    g.translate(left, top);
    drawLevel({ g, width: w, height: lane, ratio }, peaks, sec, sec + (to - from), 2, color);
    g.restore();
  };
  if (!playing.solo) part(a, 0, startedAt, Math.min(plan.a?.stopAt ?? plan.T, endsAt), aFrom, c.quiet);
  if (playing.solo) part(peaksOf(playing.buffer), height - lane, 0, endsAt, 0, c.wave);
  else part(b, height - lane, plan.b.startCtx, endsAt, plan.b.offset, c.wave);
  const mid = lane + 2 * ratio;
  g.fillStyle = c.other;
  g.fillRect(x(plan.spinStart), 0, ratio, height);
  tag(s, playing.solo ? 'B only' : 'Drum', x(plan.spinStart), mid, c.other, c.onHook, c.font, 'centre');
  g.fillStyle = c.hook;
  g.fillRect(x(plan.T) - 1.5 * ratio, 0, 3 * ratio, height);
  tag(s, now < plan.T ? `B lands in ${Math.max(0, plan.T - now).toFixed(0)} s` : 'B lands', x(plan.T), mid, c.hook, c.onHook, c.font, 'centre');
  if (now >= startedAt && now <= endsAt) {
    g.fillStyle = c.playhead;
    g.fillRect(x(now) - ratio, 0, 2 * ratio, height);
  }
}
