// The drum's motion as the projector may know it: when a Spin starts and lands, and whether a Suspense is
// open. Only timestamps: the incoming song (`to`, `drum.targetId`) never gets here. The source strips it
// from `transition.scheduled` and `suspense.started` (stage/source.ts). Pure.
import type { ShowState } from '@quina/protocol';

/** What the stage keeps from `transition.scheduled` (`landAtMs`) or `suspense.started` (`landAtMs: null`). */
export interface SpinNote {
  id: string;
  spinStartAtMs: number;
  /** Null while a Suspense is open (it lands once released). */
  landAtMs: number | null;
  /** Set for a Suspense: when it releases by itself. */
  autoReleaseAtMs: number | null;
}

export interface MotionView {
  kind: 'spin' | 'suspense';
  /** Null when only the snapshot is known (a late join): the Spin is already running. */
  startAtMs: number | null;
  landAtMs: number | null;
  sinceMs: number | null;
  autoReleaseAtMs: number | null;
}

/** What the drum is doing at a given time, as far as the stage shows it. */
export type MotionPhase = 'idle' | 'spin' | 'suspense';

/** After a snapshot, keep the note only while the snapshot still runs that same transition or Suspense. */
export function pruneSpinNote(note: SpinNote | null, state: Pick<ShowState, 'transition' | 'suspense'>): SpinNote | null {
  if (!note) return null;
  const runningId = state.transition?.id ?? state.suspense?.id ?? null;
  return runningId === note.id ? note : null;
}

/** The motion from the snapshot, refined by the note of the same id (which knows the exact start). */
export function motionView(state: Pick<ShowState, 'transition' | 'suspense'> | null, note: SpinNote | null): MotionView | null {
  const t = state?.transition ?? null;
  const s = state?.suspense ?? null;
  if (t) {
    const start = note?.id === t.id ? note.spinStartAtMs : null;
    return { kind: 'spin', startAtMs: start, landAtMs: t.landAtMs, sinceMs: null, autoReleaseAtMs: null };
  }
  if (s) {
    const start = note?.id === s.id ? note.spinStartAtMs : s.sinceMs;
    return { kind: 'suspense', startAtMs: start, landAtMs: null, sinceMs: s.sinceMs, autoReleaseAtMs: s.autoReleaseAtMs };
  }
  if (note) {
    // The event arrived before its snapshot.
    const suspense = note.landAtMs === null;
    return {
      kind: suspense ? 'suspense' : 'spin',
      startAtMs: note.spinStartAtMs,
      landAtMs: note.landAtMs,
      sinceMs: suspense ? note.spinStartAtMs : null,
      autoReleaseAtMs: note.autoReleaseAtMs,
    };
  }
  return null;
}

/** The motion at `nowMs`: a Spin runs from its start until its landing; a Suspense from its start until released. */
export function motionAt(motion: MotionView | null, nowMs: number): MotionPhase {
  if (!motion) return 'idle';
  if (motion.startAtMs !== null && nowMs < motion.startAtMs) return 'idle';
  if (motion.kind === 'suspense') return 'suspense';
  if (motion.landAtMs !== null && nowMs >= motion.landAtMs) return 'idle';
  return 'spin';
}

/**
 * Whether the drum turns at `nowMs` as the play screen's title sees it (29 Nov, F3, ANIMATIONS.md `spin`): from a Spin's
 * (or a Suspense's) start until its own landing is on screen (`newestAtMs`, the newest landed song's landing time, is
 * from its start on; a page that joined mid-Spin knows only its landing time) or the snapshot drops it (cancelled).
 * Unlike `motionAt`, a Spin whose landing time has passed but whose landing hasn't arrived yet still turns, and its
 * landing ends it even before the snapshot that drops it: the `transition.landed` event and the state come apart.
 */
export function turningAt(motion: MotionView | null, nowMs: number, newestAtMs: number | null): boolean {
  if (!motion || (motion.startAtMs !== null && nowMs < motion.startAtMs)) return false;
  // Without its start (the stage drops the Spin's note at its `transition.landed`, and the snapshot that still has the
  // Spin can come after it), a landing just before its landing time is its own: the engine stamps the two times apart,
  // a few µs off, and the landing before was a whole Spin earlier.
  const since = motion.startAtMs ?? (motion.landAtMs === null ? null : motion.landAtMs - OWN_LANDING_SLACK_MS);
  return newestAtMs === null || since === null || newestAtMs < since;
}

/** Whether a Spin (or a Suspense) is announced but hasn't started by `nowMs` (pressed during a song, it starts on the
 * music's phrase; after a Line's Celebration, a moment after the Celebration ends). */
export function spinPending(motion: MotionView | null, nowMs: number): boolean {
  return motion !== null && motion.startAtMs !== null && nowMs < motion.startAtMs;
}

/** How far before a Spin's landing time a landing still counts as its own, when its start isn't known (`turningAt`). */
const OWN_LANDING_SLACK_MS = 1000;

/**
 * The Suspense "?" breathing period at `nowMs`: `slowMs` when it opens, speeding up linearly to `fastMs` at
 * the auto-release (ANIMATIONS.md `suspense`).
 */
export function breathPeriodMs(motion: MotionView | null, nowMs: number, { slowMs, fastMs }: { slowMs: number; fastMs: number }): number {
  const since = motion?.sinceMs ?? motion?.startAtMs ?? null;
  const until = motion?.autoReleaseAtMs ?? null;
  if (since === null || until === null || until <= since) return slowMs;
  const t = Math.min(1, Math.max(0, (nowMs - since) / (until - since)));
  return Math.round(slowMs + (fastMs - slowMs) * t);
}
