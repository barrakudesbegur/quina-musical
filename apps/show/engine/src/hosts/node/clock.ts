// When the show process's sound leaves the laptop (D277, D348). node-web-audio-api has no getOutputTimestamp, so the
// clock watches its context: the wall time against currentTime every millisecond, and the median of their difference
// over the last 2 s is when a context time is rendered (currentTime moves in 128-frame steps, sometimes 256–768 under
// load; the median ignores those catch-up bursts, docs/research/reports/node-engine.md). The sound leaves after that
// by the context's outputLatency, the output device's own constant (CoreAudio's stream latency, which the binding
// leaves out: the supervisor passes it in), and the graph's limiter look-ahead (the core sets `extraLatencySec`).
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
  /** The window the median is taken over. */
  windowMs?: number;
  /** Wall ms on performance's timeline (tests give their own). */
  now?: () => number;
  /** performance.timeOrigin (tests give their own). */
  timeOrigin?: number;
}

const WINDOW_MS = 2000;
/** How old the estimate may get before ctxToEpochMs takes the median again. */
const ESTIMATE_EVERY_MS = 100;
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
    this.samples.push({ atMs, offset: atMs / 1000 - this.source.currentTime });
    const oldest = atMs - this.windowMs;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop].atMs < oldest) drop++;
    if (drop) this.samples.splice(0, drop);
    if (this.restartedAt != null && atMs - this.restartedAt >= SETTLED_MS) {
      this.restartedAt = null;
      this.estimate = null;
      this.onRemapped?.();
    }
  }

  /** The output device changed: what was measured before belongs to the old one. */
  restart(atMs = this.now()): void {
    this.samples = [];
    this.estimate = null;
    this.restartedAt = atMs;
  }

  /** Wall s − context s at which a context time is rendered: the median over the window. */
  private offset(): number {
    const atMs = this.now();
    if (this.estimate && atMs - this.estimate.atMs < ESTIMATE_EVERY_MS) return this.estimate.offset;
    let offset: number;
    if (this.samples.length === 0) offset = atMs / 1000 - this.source.currentTime;
    else {
      const sorted = this.samples.map((s) => s.offset).sort((a, b) => a - b);
      offset = sorted[Math.floor(sorted.length / 2)];
    }
    this.estimate = { atMs, offset };
    return offset;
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
