// Web Audio in the show process (D348): node-web-audio-api's AudioContext on this laptop's output, and the output
// device it plays on. The engine's modules use Web Audio as globals (OfflineAudioContext in preverb.ts and holdmusic.ts,
// AudioBuffer), so the binding's classes become globals here, as its polyfill does, but without its `window = {}`:
// nothing in the show may look like a page.
// The output (`Output`): a device id, the system default, or none ('none': nothing reaches a speaker, and the clock
// still runs, so a silent show still plays its night). A chosen device that disappears (unplugged, its interface off)
// moves the show to 'none' at once, its clock running on (E7), and back to that same id when it is listed again.
import * as webaudio from 'node-web-audio-api';
import { AudioStallDetector } from '../../audio/stall.ts';
import { AUDIO_WATCHDOG } from '../../config.ts';

/** What the show plays on: a device id (enumerateDevices), the system default, or no device at all. */
export type SinkChoice = { kind: 'device'; id: string } | { kind: 'default' } | { kind: 'none' };

/** The binding's sink value: a device id, '' for the system default, or { type: 'none' }. */
type SinkId = string | { type: 'none' };

/** The parts of node-web-audio-api's AudioContext the DOM typings don't have yet. */
export interface NodeAudioContext extends AudioContext {
  readonly sinkId: SinkId;
  setSinkId(sinkId: SinkId): Promise<void>;
  readonly playbackStats: { readonly underrunEvents: number; readonly underrunDuration: number; readonly totalDuration: number };
  readonly renderCapacity: {
    start(options: { updateInterval: number }): void;
    stop(): void;
    onupdate: ((event: { averageLoad: number; peakLoad: number; underrunRatio: number }) => void) | null;
  };
}

/** An output device as enumerateDevices lists it. */
export interface OutputDevice {
  id: string;
  label: string;
}

let installed = false;

/** The binding's classes as globals (AudioContext, OfflineAudioContext, AudioBuffer…) and navigator.mediaDevices. */
export function installWebAudioGlobals(): void {
  if (installed) return;
  installed = true;
  const globals = globalThis as Record<string, unknown>;
  for (const [name, value] of Object.entries(webaudio)) if (name !== 'mediaDevices') globals[name] = value;
  Object.defineProperty(globalThis.navigator, 'mediaDevices', { value: webaudio.mediaDevices, configurable: true });
}

const sinkIdOf = (choice: SinkChoice): SinkId => (choice.kind === 'device' ? choice.id : choice.kind === 'default' ? '' : { type: 'none' });

/** `--sink`'s value: a device id, `none`, or `default` (also the empty string). */
export function parseSink(value: string): SinkChoice {
  if (value === 'none') return { kind: 'none' };
  if (value === '' || value === 'default') return { kind: 'default' };
  return { kind: 'device', id: value };
}

/**
 * The output's buffer (latencyHint): 'playback', 1024 frames (21.3 ms) a callback instead of 'interactive''s 128
 * (2.67 ms), so the render thread can stall for most of a buffer without an underrun: reading pages macOS had paged
 * out, under memory pressure (the soak of 29 Nov). Nothing in the show reacts to input, so only the sound's own delay
 * grows (outputLatency, which the clock adds); everything is scheduled ahead on the context's clock.
 */
export const OUTPUT_LATENCY_HINT = 'playback';

/** The show's realtime context: 48 kHz, OUTPUT_LATENCY_HINT, on `sink`. */
export function createShowContext(sink: SinkChoice): NodeAudioContext {
  installWebAudioGlobals();
  return new webaudio.AudioContext({ sampleRate: 48000, latencyHint: OUTPUT_LATENCY_HINT, sinkId: sinkIdOf(sink) } as AudioContextOptions) as unknown as NodeAudioContext;
}

/**
 * What to create the context on for `wanted`: a device that isn't listed (unplugged before the start) can't be opened
 * (NotFoundError), so the show starts on 'none' and its Output moves onto the device once it is listed (E7).
 */
export function startSink(wanted: SinkChoice, listed: readonly OutputDevice[]): SinkChoice {
  return wanted.kind === 'device' && !listed.some((d) => d.id === wanted.id) ? { kind: 'none' } : wanted;
}

/** The output devices listed now. */
export async function outputDevices(): Promise<OutputDevice[]> {
  const all = await webaudio.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'audiooutput').map((d) => ({ id: d.deviceId, label: d.label }));
}

/** What the output says of itself, for engine.health and the app. */
export interface OutputStatus {
  /** What was asked for. */
  wanted: SinkChoice;
  /** What plays now: the wanted one, or 'none' while a wanted device is missing. */
  playing: SinkChoice;
  /** The wanted device is missing: the show plays on 'none' until it is back. */
  lost: boolean;
  /** The output's underruns since the start (playbackStats): how many, how long in all, and when the count last rose
   * (epoch ms, seen within AUDIO_WATCHDOG.sampleMs; null before the first). */
  underrunEvents: number;
  underrunSec: number;
  lastUnderrunAtMs: number | null;
  /** The render thread's load over the last second, 0–1 (renderCapacity). */
  renderLoad: number;
  /** The render thread's highest load in one block since the last status(), 0–1 and more (over 1, a block took longer
   * than its share of real time: an underrun unless the buffer had room). */
  renderPeak: number;
}

export interface OutputOptions {
  /** How often the device list is read (a device that went or came back). */
  pollMs?: number;
  /** The device list (tests give their own). */
  list?: () => Promise<OutputDevice[]>;
  log?: (line: string) => void;
  /** What the context was created on, when not the wanted output: 'none' while a wanted device isn't listed yet
   * (`startSink`), so the show starts and moves onto it once it is. */
  playing?: SinkChoice;
}

/**
 * The output device: what was asked for, what plays, the device list, and the render thread's health. It follows a
 * device that goes (to 'none', E7) and comes back (to it again), and a clock that stands still while the context says
 * it runs (the device stopped pulling audio without leaving the list): that moves the show to 'none' too, so its night
 * goes on, and back after a while.
 */
export class Output {
  readonly ctx: NodeAudioContext;
  private wanted: SinkChoice;
  private playing: SinkChoice;
  private devices: OutputDevice[] = [];
  private readonly list: () => Promise<OutputDevice[]>;
  private readonly log: (line: string) => void;
  private readonly stall = new AudioStallDetector(AUDIO_WATCHDOG);
  private stalledAt: number | null = null;
  private renderLoad = 0;
  /** The highest peak since the last status(), and the latest second's (where the next window starts). */
  private renderPeak = 0;
  private lastPeak = 0;
  private underruns = 0;
  private lastUnderrunAtMs: number | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private switching: Promise<void> = Promise.resolve();
  /** The device list changed (the app's Sortida). */
  onDevices: ((devices: OutputDevice[]) => void) | null = null;
  /** What plays changed (a device lost or back, setOutput): the clock re-estimates, the drum is sent again. */
  onChange: ((status: OutputStatus) => void) | null = null;

  constructor(ctx: NodeAudioContext, wanted: SinkChoice, { pollMs = 2000, list = outputDevices, log = (line) => console.log(line), playing = wanted }: OutputOptions = {}) {
    this.ctx = ctx;
    this.wanted = wanted;
    this.playing = playing;
    this.list = list;
    this.log = log;
    this.timers.push(setInterval(() => void this.poll(), pollMs));
    this.timers.push(setInterval(() => this.watchClock(), AUDIO_WATCHDOG.sampleMs));
    // Each update is one second's; a status every 5 s (engine.health) keeps the highest of them, so a peak isn't lost.
    ctx.renderCapacity.onupdate = (e) => {
      this.renderLoad = e.averageLoad;
      this.lastPeak = e.peakLoad;
      this.renderPeak = Math.max(this.renderPeak, e.peakLoad);
    };
    ctx.renderCapacity.start({ updateInterval: 1 });
    void this.poll();
  }

  /** What plays and how the output is doing; its renderPeak is the highest since the previous status(). */
  status(): OutputStatus {
    const stats = this.ctx.playbackStats;
    const renderPeak = this.renderPeak;
    this.renderPeak = this.lastPeak;
    return {
      wanted: this.wanted,
      playing: this.playing,
      lost: this.wanted.kind === 'device' && this.playing.kind === 'none',
      underrunEvents: stats.underrunEvents,
      underrunSec: stats.underrunDuration,
      lastUnderrunAtMs: this.lastUnderrunAtMs,
      renderLoad: this.renderLoad,
      renderPeak,
    };
  }

  /** The devices listed at the last look. */
  listed(): readonly OutputDevice[] {
    return this.devices;
  }

  /** Play on `choice` from now on (the app's Sortida). A device not listed: NotFoundError, nothing changes. */
  async set(choice: SinkChoice): Promise<void> {
    if (choice.kind === 'device' && !this.devices.some((d) => d.id === choice.id)) {
      this.devices = await this.list();
      if (!this.devices.some((d) => d.id === choice.id)) throw new Error(`NotFoundError: no output device ${choice.id}`);
    }
    this.wanted = choice;
    await this.playOn(choice);
  }

  /**
   * «Torna a engegar el so» (E8): the output closed and opened again on what is wanted (through 'none', where the clock
   * runs on its own), for a device that stopped pulling audio. A wanted device that isn't listed stays on 'none'.
   */
  async restart(): Promise<void> {
    this.stalledAt = null;
    await this.playOn({ kind: 'none' });
    const wanted = this.wanted;
    if (wanted.kind === 'device' && !this.devices.some((d) => d.id === wanted.id)) return;
    await this.playOn(wanted);
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.ctx.renderCapacity.stop();
  }

  private async playOn(choice: SinkChoice): Promise<void> {
    const run = async () => {
      if (sameSink(this.playing, choice) && sameSink(sinkFromId(this.ctx.sinkId), choice)) return;
      await this.ctx.setSinkId(sinkIdOf(choice));
      this.playing = choice;
      this.onChange?.(this.status());
    };
    this.switching = this.switching.then(run, run);
    return this.switching;
  }

  /** A wanted device gone: 'none' (the clock runs on); listed again and the clock fine: back on it. */
  private async poll(): Promise<void> {
    let devices: OutputDevice[];
    try {
      devices = await this.list();
    } catch (error) {
      this.log(`audio output: the device list failed: ${String(error)}`);
      return;
    }
    const changed = JSON.stringify(devices) !== JSON.stringify(this.devices);
    this.devices = devices;
    if (changed) this.onDevices?.(devices);
    const wanted = this.wanted;
    if (wanted.kind !== 'device') return;
    const present = devices.some((d) => d.id === wanted.id);
    if (!present && this.playing.kind !== 'none') {
      this.log(`audio output: ${wanted.id} is gone: playing on no device, the clock running, until it is back (E7)`);
      await this.playOn({ kind: 'none' }).catch((error) => this.log(`audio output: setSinkId(none) failed: ${String(error)}`));
    } else if (present && this.playing.kind === 'none' && this.stalledAt == null) {
      this.log(`audio output: ${wanted.id} is back: playing on it again`);
      await this.playOn(wanted).catch((error) => this.log(`audio output: setSinkId(${wanted.id}) failed: ${String(error)}`));
    }
  }

  /**
   * The clock standing still while the context runs (a device that stopped pulling audio, still listed): to 'none',
   * where the clock runs on its own; back on the wanted output once it has run well for the detector's window.
   */
  private watchClock(): void {
    this.watchUnderruns();
    const since = this.stall.sample(performance.now(), this.ctx.currentTime, this.ctx.state === 'running');
    if (since != null && this.stalledAt == null && this.playing.kind !== 'none') {
      this.stalledAt = since;
      this.log(`audio output: the clock stood still on ${describe(this.playing)}: playing on no device until it runs again`);
      void this.playOn({ kind: 'none' }).catch((error) => this.log(`audio output: setSinkId(none) failed: ${String(error)}`));
    } else if (since == null && this.stalledAt != null) {
      this.stalledAt = null;
      if (this.wanted.kind !== 'device' || this.devices.some((d) => d.id === (this.wanted as { id: string }).id)) {
        this.log(`audio output: the clock runs again: back on ${describe(this.wanted)}`);
        void this.playOn(this.wanted).catch((error) => this.log(`audio output: back on ${describe(this.wanted)} failed: ${String(error)}`));
      }
    }
  }

  /** A new underrun: when, for engine.health, and a line in the log to match it with the journal. */
  private watchUnderruns(): void {
    const { underrunEvents, underrunDuration } = this.ctx.playbackStats;
    if (underrunEvents <= this.underruns) return;
    this.lastUnderrunAtMs = Date.now();
    this.log(`audio output: ${underrunEvents - this.underruns} new underrun(s), ${underrunEvents} in all (${(underrunDuration * 1000).toFixed(1)} ms), render peak ${this.renderPeak.toFixed(2)}`);
    this.underruns = underrunEvents;
  }
}

const sinkFromId = (id: SinkId): SinkChoice => (typeof id === 'object' ? { kind: 'none' } : id === '' ? { kind: 'default' } : { kind: 'device', id });
const sameSink = (a: SinkChoice, b: SinkChoice): boolean => a.kind === b.kind && (a.kind !== 'device' || (b.kind === 'device' && a.id === b.id));
export const describe = (choice: SinkChoice): string => (choice.kind === 'device' ? `device ${choice.id}` : choice.kind === 'default' ? 'the system default' : 'no device');
