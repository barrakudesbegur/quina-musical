// What a Chrome trace says about a phone's smoothness and battery (phone.ts). Milliseconds are per second of the scene.

export interface TraceEvent {
  name: string;
  ph: string;
  /** Microseconds, as `dur`. */
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  id2?: { local?: string };
  args: { name?: string; frame_reporter?: { state: string; affects_smoothness: boolean } };
}

export interface Summary {
  /** Frames put on the screen each second: what keeps the GPU awake. At rest, fewer is better. */
  redraws: number;
  /** The share of the screen's frames that came late while something moved, in %: what stutters whatever moves. */
  latePct: number;
  /** The same for what the page's own thread moves (the drum's turn, a drag): the frames it missed while it was at work. */
  mainLatePct: number;
  /** The time between two frames while something moves (ms): the middle one, the slowest twentieth, the worst. */
  p50: number;
  p95: number;
  worst: number;
  /** The main thread's work, and its longest task (ms). */
  mainMs: number;
  longest: number;
  /** Times a second the page's style, layout and paint are worked out again. */
  styles: number;
  layouts: number;
  paints: number;
  /** Drawing tiles again, putting the layers together, and the GPU process's work: on this computer, only to compare. */
  rasterMs: number;
  layersMs: number;
  gpuMs: number;
  /** Timers and animation frames the page's scripts asked for, a second. */
  timers: number;
  rafs: number;
}

const FRAME_MS = 1000 / 60;
const round = (n: number, to = 1) => Math.round(n * to) / to;
const at = (sorted: readonly number[], share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;

export function summarize(events: readonly TraceEvent[]): Summary {
  const threads = new Map<string, string>();
  for (const e of events) if (e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name ?? '');
  // The page's own renderer: the one that draws most.
  const drawn = new Map<number, number>();
  for (const e of events) if (e.name === 'BeginFrame' && threads.get(`${e.pid}:${e.tid}`) === 'Compositor') drawn.set(e.pid, (drawn.get(e.pid) ?? 0) + 1);
  const page = [...drawn].sort((a, b) => b[1] - a[1])[0]?.[0] ?? events.find((e) => threads.get(`${e.pid}:${e.tid}`) === 'CrRendererMain')?.pid;

  const timed = events.filter((e) => e.ts > 0 && e.ph !== 'M');
  let start = Infinity;
  let end = 0;
  for (const e of timed) {
    if (e.ts < start) start = e.ts;
    if (e.ts > end) end = e.ts;
  }
  const seconds = Math.max(0.001, (end - start) / 1e6);
  const count: Record<string, number> = {};
  let main = 0;
  let longest = 0;
  let raster = 0;
  let layers = 0;
  let gpu = 0;
  const mainFrames: number[] = [];
  for (const e of timed) {
    const thread = threads.get(`${e.pid}:${e.tid}`) ?? '';
    const ms = (e.dur ?? 0) / 1000;
    if (e.pid === page && thread === 'CrRendererMain') {
      count[e.name] = (count[e.name] ?? 0) + 1;
      if (e.name === 'RunTask') {
        main += ms;
        if (ms > longest) longest = ms;
      }
    } else if (e.name === 'RunTask' && e.pid === page && thread === 'Compositor') layers += ms;
    else if (e.name === 'RasterTask' && e.pid === page) raster += ms;
    else if (e.name === 'RunTask' && (thread === 'CrGpuMain' || thread === 'VizCompositorThread')) gpu += ms;
    if (e.name === 'ProxyMain::BeginMainFrame' && e.pid === page && e.ph === 'X') mainFrames.push(e.ts / 1000);
    if (e.name === 'DirectRenderer::DrawFrame' && e.ph === 'X') count.redraw = (count.redraw ?? 0) + 1;
  }

  // Frames: the compositor's own report of each one. Late: dropped while something moved.
  const open = new Map<string, TraceEvent>();
  const shown: number[] = [];
  let moving = 0;
  let late = 0;
  for (const e of timed.filter((e) => e.name === 'PipelineReporter' && e.pid === page).sort((a, b) => a.ts - b.ts)) {
    const id = e.id2?.local ?? '';
    if (e.ph === 'b') {
      open.set(id, e);
      continue;
    }
    const report = open.get(id)?.args.frame_reporter;
    open.delete(id);
    if (!report || report.state === 'STATE_NO_UPDATE_DESIRED') continue;
    moving++;
    if (report.state === 'STATE_DROPPED' && report.affects_smoothness) late++;
    if (report.state !== 'STATE_DROPPED') shown.push(e.ts / 1000);
  }
  // A gap of over a quarter of a second is a page at rest, never a late frame.
  const gaps = shown.slice(1).map((at, i) => at - shown[i]!).filter((ms) => ms > 1 && ms < 250).sort((a, b) => a - b);

  // The main thread's frames come one after another only while it moves something: a gap of a tenth of a second is a rest.
  mainFrames.sort((a, b) => a - b);
  let ran = 0;
  let missed = 0;
  for (let i = 1; i < mainFrames.length; i++) {
    const gap = mainFrames[i]! - mainFrames[i - 1]!;
    if (gap > 95) continue;
    ran++;
    missed += Math.max(0, Math.round(gap / FRAME_MS) - 1);
  }

  const per = (name: string) => round((count[name] ?? 0) / seconds, 10);
  return {
    redraws: round((count.redraw ?? 0) / seconds),
    latePct: round((100 * late) / Math.max(1, moving), 10),
    mainLatePct: round((100 * missed) / Math.max(1, ran + missed), 10),
    p50: round(at(gaps, 0.5), 10),
    p95: round(at(gaps, 0.95), 10),
    worst: round(gaps.at(-1) ?? 0, 10),
    mainMs: round(main / seconds),
    longest: round(longest),
    styles: per('UpdateLayoutTree'),
    layouts: per('Layout'),
    paints: per('Paint'),
    rasterMs: round(raster / seconds, 10),
    layersMs: round(layers / seconds),
    gpuMs: round(gpu / seconds),
    timers: per('TimerFire'),
    rafs: per('FireAnimationFrame'),
  };
}
