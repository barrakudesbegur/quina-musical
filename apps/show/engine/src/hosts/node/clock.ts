// When the show process's sound leaves the laptop (D277, D348). node-web-audio-api has no getOutputTimestamp, so the
// clock watches its context: the wall time against currentTime every millisecond, over the last 2 s. The output asks
// for a buffer at a time (its callback): the render thread renders it at once, and currentTime jumps by the whole
// buffer (one step; several under load, docs/research/reports/node-engine.md). So wall − currentTime is a sawtooth:
// lowest just after a callback, a step higher just before the next. The callback is when the buffer's first frame,
// the context time at the step's start, is handed over; outputLatency counts from there (the binding's playback minus
// callback time: the buffer still playing, CoreAudio's latency and safety offset). The lower envelope of the sawtooth
// plus one step is that moment: late callbacks (load, a stall) only raise the samples, never lower them, and the step
// is the median callback's jump (a slow render moves currentTime a quantum at a time, over several samples: added up). (The median of the sawtooth sat half a step early: 1.3 ms with 128-frame
// buffers, 10.7 ms with 1024.) The sound leaves after that by the context's outputLatency, the output device's own
// constant (CoreAudio's stream latency, which the binding leaves out: the supervisor passes it in), and the graph's
// limiter look-ahead (the core sets `extraLatencySec`).
// A device change shifts the mapping (by about 63 ms on this Mac): on `sinkchange` the window starts over, and once it
// has a second of samples again the host is told, so the engine sends the drum's snapshot again with the new times.
import type { OutputClock } from '../../runtime/host.ts';

/** What the clock reads of its context (a fake one in the tests). */
export interface ClockSource {
  readonly currentTime: number;
  readonly outputLatency: number;
  readonly baseLatency: number;
  readonly state: AudioContextState;
}

export interface NodeClockOptions {
  /** The output device's own delay, seconds (CoreAudio's stream latency; the supervisor passes it, else 0). */
  deviceLatencySec?: number;
  /** The window the envelope and the step are taken over. */
  windowMs?: number;
  /** Wall ms on performance's timeline (tests give their own). */
  now?: () => number;
  /** performance.timeOrigin (tests give their own). */
  timeOrigin?: number;
}

const WINDOW_MS = 2000;
/** How old the estimate may get before ctxToEpochMs takes the envelope again. */
const ESTIMATE_EVERY_MS = 100;
/** Jumps in samples this close (and no sample between without one) are one callback's render. The callbacks come at
 * least a 128-frame buffer (2.67 ms) apart. */
const BURST_GAP_MS = 1.5;
/** After a device change, how much of a window must refill before the new mapping is announced. */
const SETTLED_MS = 1000;

export class NodeClock implements OutputClock {
  readonly source: ClockSource;
  /** The graph's own fixed delay (its limiter's look-ahead): the core sets it. */
  extraLatencySec = 0;
  deviceLatencySec: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly timeOrigin: number;
  /** [wall ms, wall s − context s] pairs, oldest first. */
  private samples: { atMs: number; offset: number }[] = [];
  /** The callbacks' buffers, seconds, oldest first: currentTime's jumps, a burst's added up. */
  private steps: { atMs: number; sec: number }[] = [];
  private lastContextTime: number | null = null;
  /** The jumps of the callback being rendered: the render thread moves currentTime a 128-frame quantum at a time, so
   * a slow render (under load) shows one buffer as jumps in consecutive samples. */
  private burst: { lastAtMs: number; sec: number } | null = null;
  private estimate: { atMs: number; offset: number } | null = null;
  private restartedAt: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The mapping moved (after a device change, once it settled): times sent before it are off by about that much. */
  onRemapped: (() => void) | null = null;

  constructor(source: ClockSource, { deviceLatencySec = 0, windowMs = WINDOW_MS, now = () => performance.now(), timeOrigin = performance.timeOrigin }: NodeClockOptions = {}) {
    this.source = source;
    this.deviceLatencySec = deviceLatencySec;
    this.windowMs = windowMs;
    this.now = now;
    this.timeOrigin = timeOrigin;
  }

  /** Sample every millisecond until stop(). */
  start(): void {
    this.timer ??= setInterval(() => this.sample(), 1);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One sample of the two clocks (the timer's; tests call it themselves). */
  sample(atMs = this.now()): void {
    if (this.source.state !== 'running') return;
    const contextTime = this.source.currentTime;
    this.samples.push({ atMs, offset: atMs / 1000 - contextTime });
    const jump = this.lastContextTime != null && contextTime > this.lastContextTime ? contextTime - this.lastContextTime : 0;
    this.lastContextTime = contextTime;
    if (this.burst && (jump === 0 || atMs - this.burst.lastAtMs > BURST_GAP_MS)) {
      this.steps.push({ atMs: this.burst.lastAtMs, sec: this.burst.sec });
      this.burst = null;
    }
    if (jump > 0) this.burst = this.burst ? { lastAtMs: atMs, sec: this.burst.sec + jump } : { lastAtMs: atMs, sec: jump };
    const oldest = atMs - this.windowMs;
    dropBefore(this.samples, oldest);
    dropBefore(this.steps, oldest);
    if (this.restartedAt != null && atMs - this.restartedAt >= SETTLED_MS) {
      this.restartedAt = null;
      this.estimate = null;
      this.onRemapped?.();
    }
  }

  /** The output device changed: what was measured before belongs to the old one. */
  restart(atMs = this.now()): void {
    this.samples = [];
    this.steps = [];
    this.lastContextTime = null;
    this.burst = null;
    this.estimate = null;
    this.restartedAt = atMs;
  }

  /** Wall s − context s at which a context time is handed to the output: the window's lower envelope plus one step. */
  private offset(): number {
    const atMs = this.now();
    if (this.estimate && atMs - this.estimate.atMs < ESTIMATE_EVERY_MS) return this.estimate.offset;
    let offset: number;
    if (this.samples.length === 0) offset = atMs / 1000 - this.source.currentTime;
    else {
      let lowest = Infinity;
      for (const s of this.samples) lowest = Math.min(lowest, s.offset);
      offset = lowest + this.step();
    }
    this.estimate = { atMs, offset };
    return offset;
  }

  /** The output's buffer, seconds: the median callback's jump over the window (0 before the first). */
  step(): number {
    if (this.steps.length === 0) return 0;
    const sorted = this.steps.map((s) => s.sec).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  /** From rendered to heard: the context's output latency, the device's own, and the graph's look-ahead. */
  private afterRenderSec(): number {
    return (this.source.outputLatency || 0) + this.deviceLatencySec + this.extraLatencySec;
  }

  audible(): number {
    return this.now() / 1000 - this.offset() - this.afterRenderSec();
  }

  ctxToEpochMs(t: number): number {
    return this.timeOrigin + (t + this.offset() + this.afterRenderSec()) * 1000;
  }

  latencyMs(): { outputLatencyMs: number; baseLatencyMs: number } {
    return {
      outputLatencyMs: Math.round(((this.source.outputLatency || 0) + this.deviceLatencySec) * 1000),
      baseLatencyMs: Math.round((this.source.baseLatency || 0) * 1000),
    };
  }
}

/** Drop the entries older than `oldestMs` (the list is oldest first). */
function dropBefore(list: { atMs: number }[], oldestMs: number): void {
  let drop = 0;
  while (drop < list.length && list[drop].atMs < oldestMs) drop++;
  if (drop) list.splice(0, drop);
}
