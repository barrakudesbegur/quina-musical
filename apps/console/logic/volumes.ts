// The volume sliders in the menu (D139, D157–D159): every key in VOLUME_KEYS but `holdMusic` (no sound since D366), in decibels, each with its
// default marked on the track. The engine owns the values (`game.volumes`, every key) and applies each `setVolume` at
// once; it journals them once the sliders have been still for a second. A drag sends at most one `setVolume` every
// VOLUME_SEND_EVERY_MS, the latest value (LatestEvery), and the last one when the finger lifts. The throws and the
// corn-seed storm share one slider, `throws` (D159). Pure (LatestEvery takes its timers and clock).
import { FADER_MAX_DB, volumeDb, volumePercent, VOLUME_DEFAULTS, VOLUME_MAX, type VolumeKey } from '@quina/protocol';

export type VolumeGroup = 'general' | 'songs' | 'music' | 'moments' | 'effects';

/** The sliders in the menu's order, grouped by what they cover. Every key once (tests/ui/console/volumes.test.ts). */
export const VOLUME_GROUPS: readonly { group: VolumeGroup; keys: readonly VolumeKey[] }[] = [
  { group: 'general', keys: ['master'] },
  { group: 'songs', keys: ['songs', 'songsParlem', 'check'] },
  { group: 'music', keys: ['doors', 'intros', 'breaks', 'pausa', 'end', 'chime'] },
  { group: 'moments', keys: ['throws', 'win', 'fail', 'finalLap'] },
  { group: 'effects', keys: ['djFx', 'padFx', 'ticks'] },
];

// One step below the lowest finite setting means off. Never serialize −Infinity.
export const MUTE = -81;
export const faderDb = (percent: number): number =>
  percent <= 0 ? MUTE : Math.min(FADER_MAX_DB, Math.max(MUTE + 1, Math.round(volumeDb(percent))));

// Every 6 dB down uses three quarters of the preceding travel. With +6 dB at the
// right edge, unity is at 75%, −6 at 56% and −20 at 29%. Zero travel is always mute.
export const FADER_SCALE = {
  position: (db: number) => db <= MUTE ? 0 : 0.75 ** (-db / 6),
  value: (position: number) => position <= 0 ? MUTE : Math.max(MUTE, -6 * Math.log(position) / Math.log(0.75)),
};

export function volumeRow(key: VolumeKey, volumes: Partial<Record<VolumeKey, number>> | undefined, draft: number | null = null, ratio = 1) {
  const max = faderDb(VOLUME_MAX[key] * Math.min(1, ratio));
  const defaultDb = Math.min(max, faderDb(VOLUME_DEFAULTS[key]));
  const stored = volumes?.[key];
  const db = draft ?? (typeof stored === 'number' && Number.isFinite(stored) ? Math.min(faderDb(stored), max) : defaultDb);
  return { db, defaultDb, max };
}

export function sliderPercent(key: VolumeKey, db: number, ratio = 1): number | null {
  if (!Number.isFinite(db) || ratio <= 0) return null;
  return db <= MUTE ? 0 : Math.min(VOLUME_MAX[key], volumePercent(Math.min(db, FADER_MAX_DB)) / ratio);
}

/**
 * A dragged slider sends at most one `setVolume` this often. Every step of 1 % used to go at once: dragged, 60 to 120 a
 * second, each a message to the relay and, from a console on the cloud, a billed one (the cloud's cap for a console is
 * 2,000 messages in 10 s). Ten a second still moves the sound with the finger.
 */
export const VOLUME_SEND_EVERY_MS = 100;

export interface SendTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const browserTimers: SendTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Latest wins, at most one every `everyMs`: the first value goes at once; one pushed sooner than `everyMs` after the
 * last sent waits for the rest of it, and only the newest of those goes. `flush` (the finger lifts, − or +, the slider
 * goes away) sends the waiting value at once, so the last value always arrives.
 */
export class LatestEvery<T> {
  private readonly send: (value: T) => void;
  private readonly everyMs: number;
  private readonly timers: SendTimers;
  private readonly now: () => number;
  private sentAtMs = Number.NEGATIVE_INFINITY;
  private waiting: { value: T } | null = null;
  private timer: unknown = null;

  constructor(send: (value: T) => void, { everyMs = VOLUME_SEND_EVERY_MS, timers = browserTimers, now = Date.now }: { everyMs?: number; timers?: SendTimers; now?: () => number } = {}) {
    this.send = send;
    this.everyMs = everyMs;
    this.timers = timers;
    this.now = now;
  }

  push(value: T): void {
    this.waiting = { value };
    if (this.timer !== null) return;
    const waitMs = this.sentAtMs + this.everyMs - this.now();
    if (waitMs <= 0) return this.sendWaiting();
    this.timer = this.timers.set(() => {
      this.timer = null;
      this.sendWaiting();
    }, waitMs);
  }

  flush(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
    this.sendWaiting();
  }

  private sendWaiting(): void {
    const waiting = this.waiting;
    if (!waiting) return;
    this.waiting = null;
    this.sentAtMs = this.now();
    this.send(waiting.value);
  }
}
