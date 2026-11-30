// The volume sliders in the menu (D139, D157–D159): every key in VOLUME_KEYS but `holdMusic` (no sound since D366), 0 to VOLUME_MAX (150 %), each with its
// default marked on the track. The engine owns the values (`game.volumes`, every key) and applies each `setVolume` at
// once; it journals them once the sliders have been still for a second. A drag sends at most one `setVolume` every
// VOLUME_SEND_EVERY_MS, the latest value (LatestEvery), and the last one when the finger lifts. The throws and the
// corn-seed storm share one slider, `throws` (D159). Pure (LatestEvery takes its timers and clock).
import { VOLUME_DEFAULTS, VOLUME_MAX, type VolumeKey } from '@quina/protocol';

export type VolumeGroup = 'general' | 'songs' | 'music' | 'moments' | 'effects';

/** The sliders in the menu's order, grouped by what they cover. Every key once (tests/ui/console/volumes.test.ts). */
export const VOLUME_GROUPS: readonly { group: VolumeGroup; keys: readonly VolumeKey[] }[] = [
  { group: 'general', keys: ['master'] },
  { group: 'songs', keys: ['songs', 'songsParlem', 'check'] },
  { group: 'music', keys: ['doors', 'intros', 'breaks', 'pausa', 'end', 'voices'] },
  { group: 'moments', keys: ['throws', 'win', 'fail', 'finalLap'] },
  { group: 'effects', keys: ['djFx', 'padFx', 'ticks'] },
];

export interface VolumeRow {
  key: VolumeKey;
  /** What the slider shows: the finger's value while it drags, else the engine's. */
  percent: number;
  defaultPercent: number;
  max: number;
  /** The slider is at its default. */
  atDefault: boolean;
  /** Where the default's mark sits along the track, 0..1. */
  defaultAt: number;
}

/** One slider: the engine's value (its default until the Game has one), or the finger's while it drags. */
export function volumeRow(key: VolumeKey, volumes: Partial<Record<VolumeKey, number>> | undefined, draft: number | null = null): VolumeRow {
  const max = VOLUME_MAX[key];
  const defaultPercent = VOLUME_DEFAULTS[key];
  const stored = volumes?.[key];
  const percent = draft ?? (typeof stored === 'number' && Number.isFinite(stored) ? clamp(stored, max) : defaultPercent);
  return { key, percent, defaultPercent, max, atDefault: Math.round(percent) === defaultPercent, defaultAt: max > 0 ? defaultPercent / max : 0 };
}

/** A slider's raw value as the percent to send: a whole number from 0 to the key's max, or null when it isn't a number. */
export function sliderPercent(key: VolumeKey, raw: string | number): number | null {
  const n = typeof raw === 'number' ? raw : raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.round(clamp(n, VOLUME_MAX[key]));
}

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));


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
