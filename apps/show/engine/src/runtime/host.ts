// What the engine's core (runtime/engine.ts) needs from where it runs: today the Chrome show page
// (hosts/browser.ts), and the show process in Node next (M4b, D348). The core touches no browser global; everything
// that differs between the two comes through here, and today's URL parameters come as EngineOptions.
import type { EngineOutputHealth, PhaseName } from '@quina/protocol';
import type { BlendRenderer } from '../audio/blend.ts';
import type { ActivitySink } from './activity.ts';
import type { KeyValueStorage } from '../journal-store.ts';
import type { Transport } from '../net/bus.ts';

/** The clock that says when a context time is heard (clock.ts's AudioClock on the page). */
export interface OutputClock {
  /** The context time being heard now (the drum replays its motion on it). */
  audible(): number;
  /** Epoch ms at which context time `t` is (or was) heard (the timestamps every screen and phone shares, D277). */
  ctxToEpochMs(t: number): number;
  latencyMs(): { outputLatencyMs: number; baseLatencyMs: number };
  /** The graph's own fixed delay before the sound leaves (its limiter's look-ahead): the core sets it. */
  extraLatencySec: number;
}

/** Where the core's own lines go (the page's console). */
export interface EngineLog {
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
}

export interface EngineHost {
  /** The realtime context the show plays on (48 kHz; the page's 'interactive', the show process's OUTPUT_LATENCY_HINT).
   * OfflineAudioContext is a global too. */
  ctx: AudioContext;
  clock: OutputClock;
  /** The master limiter's look-ahead on this host's Web Audio (AudioGraph's GraphOptions): Chrome 0.006, Node 0.008. */
  processingLatencySec: number;
  /** The Game's local copy (the journal, which keeps the music sets' places too); null when there is none. */
  storage: KeyValueStorage | null;
  /** To the relay. */
  transport: Transport;
  /** Who renders the Blend's stretched bars (the relay's stretch.py on the page, D348). */
  blendRenderer: BlendRenderer;
  log: EngineLog;
  /** Epoch ms now. */
  nowMs: () => number;
  /** What `engine.health` says of the host itself, where it can tell (Chrome's heap and long tasks; the show process's
   * memory and output). */
  vitals?: () => HostVitals;
  /** Where the activity log's engine rows go (runtime/activity.ts; the show process's ActivityLog), or none. */
  activity?: ActivitySink | null;
}

export interface HostVitals {
  jsHeapMB: number | null;
  longTasks: number;
  rssMB?: number;
  output?: EngineOutputHealth;
}

/** Today's URL parameters, as the host reads them. */
export interface EngineOptions {
  /** Start a new Game instead of resuming one (`?fresh=1`; the old journal stays). */
  fresh: boolean;
  /** «Continua la partida» with a Game in the cloud (the show process's `--continue`): the later of this laptop's Game
   * and the cloud's copy, and never a new one: with neither to resume, the engine doesn't start (NothingToContinue). */
  continueGame?: boolean;
  /** A fixed Queue for test shows (`?queue=`): it bypasses the Shuffle. */
  queue: number[] | null;
  /** Keep the journal in `storage` (false: in memory only, `?journal=0` or a fixed Queue). */
  journal: boolean;
  /** Auto-advance on (`?auto=0` turns it off). */
  auto: boolean;
  /** The pace, seconds (`?pace=`), or null for the Game's own. */
  pace: number | null;
  /** A fixed Phase (`?phase=`), or null. */
  phase: PhaseName | null;
  /** A new Game's cards in play (`?cards=`; '' none until «Cartrons venuts»). */
  cards: string;
  /** Everything runs and is scheduled, but nothing reaches the speakers (`?mute=1`, headless tests). */
  mute: boolean;
  /** prefers-reduced-motion: calm Spins, cards back on their place at once. */
  reducedMotion: boolean;
}
