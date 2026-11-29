// The Chrome show page: the engine's core (runtime/engine.ts) hosted in the browser, as the night runs until the switch
// (D348, D370). This page gives the core its AudioContext, clock, storage, the relay's WebSocket and the relay's Blend
// renderer, reads its URL parameters, and draws what the core does: the drum (from the core's DrumMotion), the
// projector stage, the operator's controls and HUD, its keys and buttons.
import { AudioClock } from '../clock.ts';
import { isRecord } from '../audio/loader.ts';
import { RelayBlendRenderer } from '../audio/blend-relay.ts';
import { DrumView, fillDrumBand } from '../../../../stage/render/drum.ts';
import { DemoRecorder } from '../demo-recorder.ts';
import { WebSocketTransport } from '../net/websocket.ts';
import type { KeyValueStorage } from '../journal-store.ts';
import { mountStage } from '../../../../stage/stage.ts';
import type { ShowState } from '@quina/protocol';
import { isPhaseName } from '@quina/protocol';
import { PACE } from '../config.ts';
import { el as $, targetOf } from '../dom.ts';
import { createEngine } from '../runtime/engine.ts';
import type { EngineCore } from '../runtime/core.ts';

/** Chrome's non-standard `performance.memory`. */
interface MemoryInfo {
  usedJSHeapSize: number;
}

/** Exposed as `window.mixer` for tests and debugging. */
type MixerDebug = Pick<EngineCore, 'show' | 'rt' | 'ctx' | 'graph' | 'loader' | 'holdMusic' | 'sets' | 'doorsPlayer' | 'throwPlayer' | 'voicePlayer' | 'drumRoll' | 'bus' | 'checkPlayer' | 'winningLoop'> & {
  /** The drum's motion (packages/rules/drum-motion.ts); `drum` draws it. */
  drumMotion: EngineCore['drum'];
  clock: AudioClock;
  drum: DrumView;
  intervalPlayer: EngineCore['sets']['breaks'];
  send: ReturnType<typeof createEngine>['send'];
};

declare global {
  interface Window {
    mixer?: MixerDebug;
    /** `?record=1`: the listening demo's recorder (demo-recorder.ts; tests/support/listen-demo.ts drives it). */
    demo?: DemoRecorder;
  }
}

const hasMemoryInfo = (p: Performance): p is Performance & { memory: MemoryInfo } =>
  'memory' in p && isRecord(p.memory) && typeof p.memory.usedJSHeapSize === 'number';
const errorText = (error: unknown) => (error instanceof Error ? error.message || String(error) : String(error));

const CONTROLS_KEY = 'mixer.controls';
const readStored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
const browserStorage = (): KeyValueStorage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
// The Game journal is kept in this browser's storage so a reload resumes the Game. A test show with a fixed Queue
// (`?queue=`) or `?journal=0` keeps it in memory only; `?fresh=1` starts a new Game (the old journal stays), once: the
// URL drops it when that Game's first entry is stored (dropFreshParam).
const persistJournal = !params.has('queue') && params.get('journal') !== '0';
const phase = params.get('phase');

let longTasks = 0;
const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
const clock = new AudioClock(ctx);
const engine = createEngine(
  {
    ctx,
    clock,
    // Chrome's DynamicsCompressor delays its output by a fixed 6 ms pre-delay (measured on test.html).
    processingLatencySec: 0.006,
    storage: browserStorage(),
    transport: new WebSocketTransport(),
    blendRenderer: new RelayBlendRenderer(ctx),
    log: console,
    nowMs: () => Date.now(),
    vitals: () => ({ jsHeapMB: hasMemoryInfo(performance) ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, longTasks }),
  },
  {
    fresh: params.get('fresh') === '1',
    queue: params.get('queue')?.split(',').map(Number).filter(Number.isInteger) ?? null,
    journal: persistJournal,
    auto: params.get('auto') !== '0',
    pace: params.has('pace') ? Number(params.get('pace')) : null,
    phase: isPhaseName(phase) ? phase : null,
    cards: params.get('cards') ?? '',
    mute: params.get('mute') === '1',
    reducedMotion,
  },
);
const { core } = engine;
const { rt, graph, loader, checkSongs, holdMusic, bus } = core;
const intervalPlayer = core.sets.breaks;
const send = engine.send;
// ?record=1: record what the page plays, with a cue per transition and show moment, for the listening demo.
const recorder = params.get('record') === '1' ? new DemoRecorder(ctx, graph.output) : null;
if (recorder) window.demo = recorder;

// The projector stage (stage/, the UI session's): scenes drawn around the drum. Read-only on the engine's bus;
// mounted before the engine starts so it sees the first state. `?stage=0` shows the bare engine page.
const stageEl = document.getElementById('stage');
const stageMounted = Boolean(stageEl && params.get('stage') !== '0');
if (stageEl && stageMounted) {
  mountStage(stageEl, { bus });
  document.body.classList.add('has-stage');
  // Over the projected stage the operator's controls are hidden unless H showed them last time (remembered),
  // the debug HUD needs ?debug=1 (it shows the next song and the Phase), and flash messages show only with
  // the controls.
  if (readStored(CONTROLS_KEY) !== 'shown') document.body.classList.add('hide-controls');
}

// The drum (the projector's, apps/stage/render/drum.ts), drawn from the engine's motion: after each change, and on every
// frame (where it lands).
const drum = new DrumView({
  ...fillDrumBand($('drum-band')),
  motion: core.drum,
  reducedMotion,
  onLand: (spin) => showNowPlaying(spin.targetId),
});
engine.onDrum(() => drum.sync());

// What only this page shows of the engine's effects.
engine.onEffect((effect) => {
  switch (effect.type) {
    case 'emit':
      recorder?.event(effect.message);
      if (effect.message.type === 'state') renderState(effect.message);
      return;
    case 'reject':
      return flash(`${effect.cmd ?? 'command'}: ${effect.reason}${effect.detail ? ` (${effect.detail})` : ''}`);
    case 'startTransition':
      recorder?.plan(effect.plan);
      showStatusLine('♪');
      return renderHud();
    case 'startSuspense':
      showStatusLine('Suspense…');
      return renderHud();
    case 'drumBack':
    case 'cancelTransition': {
      const selectId = effect.type === 'drumBack' ? effect.selectId : effect.drum.selectId;
      if (selectId == null) showStatusLine('');
      return;
    }
    case 'drumReset':
      return showStatusLine(core.show?.status === 'locked' ? 'Loading…' : 'Press Next to start');
    case 'journal':
      return dropFreshParam();
    case 'pauseOverlay':
      // With the stage mounted it shows "Tornem de seguida" itself.
      $('pause-overlay').hidden = stageMounted || !effect.on;
      return;
    case 'reloadFresh': {
      // testReset (rehearsal test runs only): a new Game. The other params stay, and so does the old journal.
      const url = new URL(location.href);
      url.searchParams.set('fresh', '1');
      location.replace(url.href);
      return;
    }
  }
});

/**
 * `?fresh=1` is one-shot: once the new Game's first entry is in this browser's journal, the URL loses it, so a reload
 * (⌘R, a crash, a testReset's tab later) resumes that Game instead of starting yet another one. Before that entry (no
 * click yet) a reload still starts a new Game.
 */
function dropFreshParam(): void {
  if (!persistJournal || !new URLSearchParams(location.search).has('fresh')) return;
  const url = new URL(location.href);
  url.searchParams.delete('fresh');
  history.replaceState(history.state, '', url.href);
}

// ------------------------------------------------------------------------------------------ loops
let lastUi = 0;
function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  const audible = clock.audible(nowMs);
  drum.render(audible);
  if (nowMs - lastUi > 250) {
    lastUi = nowMs;
    renderHud(audible);
    renderCountdown();
  }
}

function watchLongTasks(): void {
  try {
    new PerformanceObserver((list) => (longTasks += list.getEntries().length)).observe({ type: 'longtask', buffered: false });
  } catch {}
}

// ------------------------------------------------------------------------------------------ page
function showNowPlaying(id: number | null): void {
  const song = id == null ? undefined : rt.catalog.get(id);
  if (!song) return;
  const title = document.createElement('span');
  title.className = 'result-title';
  title.textContent = song.title;
  const details = document.createElement('span');
  details.className = 'result-details';
  details.textContent = song.artist;
  $('result').replaceChildren(title, details);
}

function showStatusLine(text: string): void {
  const status = document.createElement('span');
  status.className = 'result-status';
  status.textContent = text;
  $('result').replaceChildren(status);
}

let flashTimer: ReturnType<typeof setTimeout> | undefined;
function flash(text: string): void {
  if (stageMounted && document.body.classList.contains('hide-controls')) return console.info(text);
  $('flash').textContent = text;
  $('flash').hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => ($('flash').hidden = true), 1800);
}

const clockTime = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');
const signed = (sec: number) => `${sec > 0 ? '+' : sec < 0 ? '−' : '±'}${Math.abs(Math.round(sec / 60))} min`;

function renderState(state: ShowState): void {
  $('phase-badge').textContent = `${state.phase}${state.game.phaseOverride ? ' (fixed)' : ''}`;
  $('phase-badge').dataset.phase = state.phase;
  $('phase-select', HTMLSelectElement).value = state.game.phaseOverride || '';
  $('auto-advance', HTMLInputElement).checked = state.game.autoAdvance;
  $('auto-final', HTMLInputElement).checked = state.game.autoAdvanceFinal;
  $('pace', HTMLInputElement).value = String(state.pace.sec);
  $('pace-lock', HTMLInputElement).checked = state.pace.locked;
  $('btn-hold').textContent = state.status === 'hold' ? '▶ Release' : '❚❚ Hold';
  $('btn-hold').dataset.active = String(state.status === 'hold');
  $('remaining').textContent = `round ${state.round.number} · ${state.queue.position + 1}/${state.queue.length}`;
  $('schedule').textContent = `ends ${clockTime(state.schedule.roundEndMs)} (${signed(state.schedule.roundDriftSec)}) · game ${clockTime(state.schedule.gameEndMs)}${state.pace.nudge !== 1 ? ` · pace ×${state.pace.nudge}` : ''}`;
  if (state.status === 'hold') showHoldLine(state);
}

function showHoldLine(state: ShowState): void {
  if (core.drum.spin) return;
  if (!state.current && state.queue.position < 0) showStatusLine(state.holdMusic ? 'Hold ♫' : 'Hold');
}

function renderCountdown(): void {
  const s = rt.lastState;
  let text = '';
  if (s?.status === 'playing' && s.autoAtMs) text = `next in ${Math.max(0, (s.autoAtMs - Date.now()) / 1000).toFixed(0)} s`;
  else if (s?.status === 'hold' && s.hold) text = `hold ${Math.round((Date.now() - s.hold.sinceMs) / 1000)} s${s.holdMusic ? ' ♫' : ''}`;
  $('auto-countdown').textContent = text;
}

function renderHud(audible = clock.audible()): void {
  const { show } = core;
  if ($('hud').hidden || !show) return;
  const cur = rt.current;
  const t = show.transition;
  const p = t?.plan;
  const wheel = p ? core.spinStats.get(p) : undefined;
  const variant = p?.variant && 'kind' in p.variant ? p.variant.kind : null;
  const last = show.history[show.history.length - 1];
  const lat = clock.latencyMs();
  const nextId = show.queue[show.position + 1];
  const lines = [
    `status ${show.status}${show.pending ? ' (loading)' : ''}${show.hold ? ` (${show.hold.reason})` : ''} · queue ${show.position + 1}/${show.queue.length} · hold music ${holdMusic.title ?? 'off'} · interval ${intervalPlayer.title ?? 'off'}`,
    cur ? `now  #${cur.songId} ${cur.analysis.title} · ${cur.analysis.tempo.bpm} BPM · ${cur.hookId} · pos ${cur.posAt(ctx.currentTime)?.toFixed(1) ?? '—'} s` : 'now  —',
    `next #${nextId ?? '—'} ${loader.isReady(nextId) ? 'decoded' : 'decoding…'}`,
    p
      ? `plan ${p.id} ${p.recipe} ${p.recipeName}${p.exit ? ` (exit ${p.exit})` : ''}${variant ? ` (${variant})` : ''} ${p.phase} D=${p.D.toFixed(2)} s (target ${p.window.dTarget.toFixed(1)}) · bridge ${p.bridgeBars} bars · gap ${p.gapBeats} beat · landing ${p.landing}${p.layers.length ? ` + ${p.layers.join(', ')}` : ''} · tease ${p.teaseBars}${p.teaseStyle ? ` (${p.teaseStyle})` : ''}${p.blend ? ` · blend ${p.blend.bars} bars${p.blend.bass ? ' + bass' : ''} @ ${p.blend.toBpm.toFixed(1)}` : ''}${p.signature ? ` · signature ${p.signature.id} (${p.signature.deck}${p.signature.rate !== 1 ? ` ×${p.signature.rate.toFixed(3)}` : ''})` : ''} · ${p.phraseClass ?? ''}${p.relaxed ? ' (relaxed)' : ''} · hook ${p.hook.id} pickup ${p.hook.pickupSec.toFixed(2)} · lands in ${(p.T - audible).toFixed(2)} s`
      : `last ${last ? `${last.recipe}${last.exit ? `/${last.exit}` : ''} ${last.phase} → #${last.songId} ${last.hookId}` : '—'}`,
    wheel ? `drum ${wheel.method} scale ${wheel.scale.toFixed(3)} laps ${wheel.laps.toFixed(2)} · ${wheel.cards} cards · solved in ${wheel.solveMs.toFixed(1)} ms` : '',
    `phase ${show.phaseName()} from ${show.game.phaseOverride ? 'override' : show.phaseModel.plan ? `cards (${show.phaseModel.valid.length} valid, towards ${show.phaseModel.kind}, heat ${show.phaseStep(show.position + 1)?.heat?.toFixed(2) ?? '—'})` : 'no cards in play'}`,
    `pace ${show.game.pace} s${show.game.paceLocked ? ' (locked)' : ''} · nudge ×${show.nudge.toFixed(2)} · auto ${show.game.autoAdvance ? 'on' : 'off'}${show.timers.autoAt ? ` in ${(show.timers.autoAt - ctx.currentTime).toFixed(1)} s` : ''}`,
    `audio out ${lat.outputLatencyMs} ms base ${lat.baseLatencyMs} ms · display offset ${clock.displayOffsetMs} ms · decoded ${loader.decodedMB() + checkSongs.decodedMB()} MB`,
  ];
  $('hud').textContent = lines.filter(Boolean).join('\n');
}

// ------------------------------------------------------------------------------------------ inputs
// The audio unlock: the AudioContext running, and the machine told so. It never starts anything (D299, D313): the night
// starts from a console (D304). The click is only asked for when the browser keeps the audio suspended (a Chrome
// launched without `--autoplay-policy=no-user-gesture-required`); with it, the page unlocks by itself as it boots.
async function unlock(): Promise<void> {
  await ctx.resume();
  $('start-overlay').hidden = true;
  send('unlock');
}

/** Once the machine exists: unlock at once when the audio already runs, else show «Start show» until it does. */
function unlockWhenRunning(): void {
  if (ctx.state === 'running') return void unlock();
  $('start-overlay').hidden = false;
  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running' && !$('start-overlay').hidden) void unlock();
  });
}

$('start-button').addEventListener('click', unlock);
$('btn-next').addEventListener('click', () => send('next'));
$('btn-back').addEventListener('click', () => send('back'));
$('btn-hold').addEventListener('click', () => send('hold'));
$('btn-suspense').addEventListener('click', () => send('suspense'));
$('btn-panic').addEventListener('click', () => send('panic'));
$('btn-line').addEventListener('click', () => send('confirmLine'));
$('btn-round').addEventListener('click', () => send('newRound'));
$('pace').addEventListener('change', (e) => send('setPace', { pace: Number(targetOf(e, HTMLInputElement).value) }));
$('pace-down').addEventListener('click', () => send('setPace', { delta: -PACE.fineStepSec }));
$('pace-up').addEventListener('click', () => send('setPace', { delta: PACE.fineStepSec }));
$('pace-lock').addEventListener('change', (e) => send('setPace', { locked: targetOf(e, HTMLInputElement).checked }));
$('phase-select').addEventListener('change', (e) => {
  const phase = targetOf(e, HTMLSelectElement).value;
  send('setGame', { phaseOverride: isPhaseName(phase) ? phase : null });
});
$('auto-advance').addEventListener('change', (e) => send('setGame', { autoAdvance: targetOf(e, HTMLInputElement).checked }));
$('auto-final').addEventListener('change', (e) => send('setGame', { autoAdvanceFinal: targetOf(e, HTMLInputElement).checked }));
for (const preset of PACE.presets) {
  const option = document.createElement('option');
  option.value = String(preset);
  option.textContent = `${preset} s`;
  $('pace-presets').append(option);
}

document.addEventListener('keydown', (e) => {
  const { show } = core;
  if (e.target instanceof Element && e.target.matches('input, select')) return;
  if (show?.status === 'locked') {
    if (e.key === 'Enter' || e.key === ' ') unlock();
    return;
  }
  const key = e.key;
  if (key === 'ArrowRight' || key === 'n' || key === 'Enter') send('next');
  else if (key === 'ArrowLeft' || key === 'b') send('back');
  else if (key === ' ') {
    e.preventDefault();
    send('hold');
  } else if (key === 's') send('suspense');
  else if (key === 'Escape') send('panic');
  else if (key === '+' || key === '=') send('setPace', { delta: PACE.fineStepSec });
  else if (key === '-') send('setPace', { delta: -PACE.fineStepSec });
  else if (key === 'l') send('setPace', { locked: !machineOf().game.paceLocked });
  else if (/^[0-4]$/.test(key)) send('setGame', { phaseOverride: ([null, 'early', 'mid', 'late', 'final'] as const)[Number(key)] });
  else if (key === 'a') send('setGame', { autoAdvance: !machineOf().game.autoAdvance });
  else if (key === 'd') {
    if (stageMounted && params.get('debug') !== '1') return;
    $('hud').hidden = !$('hud').hidden;
    renderHud();
  } else if (key === 'h') {
    const hidden = document.body.classList.toggle('hide-controls');
    if (stageMounted) store(CONTROLS_KEY, hidden ? 'hidden' : 'shown');
  }
  else if (key === '[' || key === ']') {
    clock.setDisplayOffsetMs(clock.displayOffsetMs + (key === ']' ? 5 : -5));
    flash(`display offset ${clock.displayOffsetMs} ms`);
  }
});

function machineOf() {
  if (!core.show) throw new Error('the show has not started');
  return core.show;
}

// Exposed for tests and debugging.
window.mixer = {
  get show() { return core.show; },
  rt, ctx, drumMotion: core.drum, clock, graph, loader, drum, holdMusic, intervalPlayer, sets: core.sets, doorsPlayer: core.doorsPlayer,
  throwPlayer: core.throwPlayer, voicePlayer: core.voicePlayer, drumRoll: core.drumRoll, send, bus, checkPlayer: core.checkPlayer, winningLoop: core.winningLoop,
};
engine.start().then(({ resumed }) => {
  unlockWhenRunning();
  if (resumed) {
    const where = resumed.from === 'cloud' ? 'des del núvol' : "des d'aquest portàtil";
    showStatusLine(`Represa ${where}: Quina ${resumed.round.number}, cançó ${resumed.round.position + 1}`);
  }
  watchLongTasks();
  requestAnimationFrame(frame);
}, (error: unknown) => {
  console.error(error);
  showStatusLine(`Failed to start: ${errorText(error)}`);
});
