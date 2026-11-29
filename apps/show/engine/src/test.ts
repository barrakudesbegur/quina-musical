// Landing tests (B11), the DJ techniques' renders (docs/dj-techniques.md) and the flash-and-click calibration, in Chrome.
// The renders and their pass rules are landing-renders.ts's (the Node audio tests run them too); this page adds P1
// subtraction on a real song's stems (from the relay; skipped without them) and shows the results.
import { AudioGraph } from './audio/graph.ts';
import { Deck } from './audio/deck.ts';
import { AudioClock } from './clock.ts';
import { metronomeClick } from './audio/synth/clicks.ts';
import { checkStemsMeta } from './analysis.ts';
import { el as $ } from './dom.ts';
import { SR, fakeAnalysis, judge, laneRateCheck, measureLimiterLatency, preverbCheck, renderSet, runCase, type CheckResult, type Mode, type RenderResult } from './landing-renders.ts';
import type { StemName } from './plan/recipes.ts';

/** This page runs in Chrome: its limiter's look-ahead (hosts/browser.ts). */
const CHROME_GRAPH = { processingLatencySec: 0.006 };

/** What `window.testResults` holds after a run (read by the browser automation). */
interface TestResults {
  rows: RenderResult[];
  checks: CheckResult[];
  latencyMs: number;
  failures: number;
  summary: string;
}

declare global {
  interface Window {
    testResults?: TestResults;
    runLandingTests?: () => Promise<TestResults>;
  }
}

/** P1 through the real graph, on a real song from the relay: mix with every part removed is silent; mix − drums is exact. */
async function laneCheck(songId = 1): Promise<CheckResult> {
  const name = 'P1 stem-lane subtraction (real stems)';
  try {
    const metaResponse = await fetch(`/data/stems/${songId}.json`, { cache: 'no-store' });
    const meta = metaResponse.ok ? checkStemsMeta(await metaResponse.json()) : null;
    const mixResponse = await fetch(`/audio/${songId}.flac`);
    if (!meta || !mixResponse.ok) return { name, pass: true, skipped: true, detail: `no stems or audio for song ${songId} on this relay` };
    const window = meta.windows[0];
    const seconds = 4;
    const ctx = new OfflineAudioContext(2, SR * seconds, SR);
    const mix = await ctx.decodeAudioData(await mixResponse.arrayBuffer());
    const stems: Partial<Record<StemName, AudioBuffer>> = {};
    for (const part of ['drums', 'bass', 'vocals'] as const) {
      const r = await fetch(`/stems/${songId}/${part}.${window.startSample}.flac`);
      if (!r.ok) return { name, pass: true, skipped: true, detail: `no ${part} stem` };
      stems[part] = await ctx.decodeAudioData(await r.arrayBuffer());
    }
    const render = async (parts: readonly ('drums' | 'bass' | 'vocals' | 'other')[], song: AudioBuffer = mix) => {
      const off = new OfflineAudioContext(2, SR * seconds, SR);
      const graph = new AudioGraph(off, CHROME_GRAPH);
      graph.limiter.threshold.value = 0;
      graph.limiter.ratio.value = 1;
      const deck = new Deck(graph, { songId, buffer: song, analysis: fakeAnalysis({ songId, bpm: 120, seconds: 10, hookBar: 1 }) });
      deck.lanes = { buffers: stems, startSec: window.startSample / SR, scale: 1 / meta.stemGain };
      // An arbitrary, non-frame start, as a plan gives.
      deck.start(0.0123456, 52.3711 - 0.4123);
      for (const part of parts) deck.playLane({ part, at: 1.0003, until: 3.5, direct: [[1.0003, -1]] });
      return off.startRendering();
    };
    const drums = stems.drums;
    if (!drums) throw new Error('no drums');
    // The truth for mix − drums: the song with its drums subtracted sample by sample, played by a plain deck
    // through the same graph (so the same filters), started the same way.
    const truth = new AudioBuffer({ numberOfChannels: mix.numberOfChannels, length: mix.length, sampleRate: SR });
    for (let c = 0; c < mix.numberOfChannels; c++) {
      const out = truth.getChannelData(c);
      out.set(mix.getChannelData(c));
      const d = drums.getChannelData(Math.min(c, drums.numberOfChannels - 1));
      for (let k = 0; k < d.length && window.startSample + k < out.length; k++) out[window.startSample + k] -= d[k] / meta.stemGain;
    }
    const plain = await render([]);
    const noDrums = await render(['drums']);
    const nothing = await render(['drums', 'bass', 'vocals', 'other']);
    const reference = await render([], truth);
    const span = [Math.round(1.1 * SR), Math.round(3.4 * SR)];
    const rms = (f: (c: number, k: number) => number) => {
      let sum = 0;
      for (let c = 0; c < 2; c++) for (let k = span[0]; k < span[1]; k++) sum += f(c, k) ** 2;
      return Math.sqrt(sum / (2 * (span[1] - span[0])));
    };
    const mixRms = rms((c, k) => plain.getChannelData(c)[k]);
    const leftDb = 20 * Math.log10(Math.max(rms((c, k) => nothing.getChannelData(c)[k]), 1e-12) / mixRms);
    const drumsDb = 20 * Math.log10(Math.max(rms((c, k) => noDrums.getChannelData(c)[k] - reference.getChannelData(c)[k]), 1e-12) / mixRms);
    const pass = leftDb < -60 && drumsDb < -60;
    return { name, pass, skipped: false, detail: `song ${songId}: every part removed ${leftDb.toFixed(1)} dB, drums removed ${drumsDb.toFixed(1)} dB (against the mix)` };
  } catch (error) {
    return { name, pass: false, skipped: false, detail: String(error) };
  }
}

async function runAll(): Promise<TestResults> {
  $('summary').textContent = 'Rendering…';
  // `?only=checks` runs just the primitive checks (P1, P3); `?only=<text>` the cases whose label contains it.
  const only = new URLSearchParams(location.search).get('only');
  const cases = only === 'checks' ? [] : renderSet().filter((c) => !only || c.label.includes(only));
  // The limiter (DynamicsCompressor) adds a fixed pre-delay; measure it once with a bare impulse.
  const latencyMs = await measureLimiterLatency(CHROME_GRAPH);
  const rows: RenderResult[] = [];
  const mixesDone = new Set<string>();
  for (const c of cases) {
    $('summary').textContent = `Rendering ${c.label} (${rows.length} renders done)…`;
    rows.push(await runCase(c, 'landing', CHROME_GRAPH));
    // One mix and one silence render per case label and tempo pair.
    const key = `${c.label} ${c.bpmA}→${c.bpmB}`;
    if (mixesDone.has(key)) continue;
    mixesDone.add(key);
    rows.push(await runCase(c, 'mix', CHROME_GRAPH));
    rows.push(await runCase(c, 'silence', CHROME_GRAPH));
  }
  for (const r of rows) r.pass = judge(r, latencyMs);
  const checks = [await laneCheck(), await laneRateCheck(CHROME_GRAPH), await preverbCheck()];
  const failures = rows.filter((r) => !r.pass).length + checks.filter((c) => !c.pass).length;
  const table = $('results');
  table.innerHTML = '<tr><th>Case</th><th>Mode</th><th>Recipe</th><th>Exit</th><th>Variant</th><th>Landing</th><th>Phase</th><th>BPM</th><th>Pickup</th><th>D s</th><th>Click − T (ms, after pre-delay)</th><th>A residual</th><th>Peak dBFS</th><th></th></tr>';
  for (const r of rows) {
    const tr = document.createElement('tr');
    const click = r.mode === 'landing' ? (r.clickErrorMs - latencyMs).toFixed(2) : '';
    tr.innerHTML = `<td>${r.label}</td><td>${r.mode}</td><td>${r.recipe}</td><td>${r.exit ?? ''}</td><td>${r.variant}</td><td>${r.landing}</td><td>${r.phase}</td><td>${r.bpm}</td><td>${r.pickupBeats}</td><td>${r.D}</td><td>${click}</td><td>${r.mode === 'mix' ? '' : r.residual.toFixed(5)}</td><td>${r.peakDb.toFixed(1)}</td><td class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'pass' : r.asForced ? 'FAIL' : 'FAIL (fell back)'}</td>`;
    table.append(tr);
  }
  for (const c of checks) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="13">${c.name}: ${c.detail}</td><td class="${c.pass ? 'pass' : 'fail'}">${c.skipped ? 'skipped' : c.pass ? 'pass' : 'FAIL'}</td>`;
    table.append(tr);
  }
  const by = (mode: Mode) => rows.filter((r) => r.mode === mode);
  const passed = (mode: Mode) => by(mode).filter((r) => r.pass).length;
  const worstPeak = Math.max(...by('mix').map((r) => r.peakDb));
  const summary = `${passed('landing')}/${by('landing').length} landings · ${passed('silence')}/${by('silence').length} silent after exit · ${passed('mix')}/${by('mix').length} mixes (worst peak ${worstPeak.toFixed(1)} dBFS) · limiter pre-delay ${latencyMs.toFixed(2)} ms · ${checks.map((c) => `${c.name}: ${c.skipped ? 'skipped' : c.pass ? 'pass' : 'FAIL'}`).join(' · ')}`;
  $('summary').textContent = summary;
  const results: TestResults = { rows, checks, latencyMs, failures, summary };
  window.testResults = results;
  return results;
}

$('run').addEventListener('click', runAll);
window.runLandingTests = runAll;
if (new URLSearchParams(location.search).get('run') === '1') {
  // A case that throws still ends the run, so the automation never waits for nothing.
  runAll().catch((error: unknown) => {
    const summary = `run failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`;
    $('summary').textContent = summary;
    window.testResults = { rows: [], checks: [], latencyMs: 0, failures: 1, summary };
  });
}

// ---------------------------------------------------------------------------- flash-and-click
let live: { ctx: AudioContext; clock: AudioClock } | null = null;
function startFlash(): void {
  if (live) return;
  const ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' });
  const clock = new AudioClock(ctx);
  const clicks: number[] = [];
  let next = ctx.currentTime + 0.5;
  live = { ctx, clock };
  $('offset').textContent = `display offset ${clock.displayOffsetMs} ms · output latency ${Math.round((ctx.outputLatency || 0) * 1000)} ms`;
  setInterval(() => {
    while (next < ctx.currentTime + 0.3) {
      metronomeClick(ctx, ctx.destination, next, { accent: true, level: 2 });
      clicks.push(next);
      next += 1.5;
    }
  }, 25);
  const loop = () => {
    const audible = clock.audible();
    const on = clicks.some((t) => audible >= t && audible < t + 1 / 60);
    $('flash-area').classList.toggle('on', on);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
$('flash-start').addEventListener('click', startFlash);
for (const [id, delta] of [['offset-down', -5], ['offset-up', 5]] as const) {
  $(id).addEventListener('click', () => {
    if (!live) return;
    live.clock.setDisplayOffsetMs(live.clock.displayOffsetMs + delta);
    $('offset').textContent = `display offset ${live.clock.displayOffsetMs} ms`;
  });
}
