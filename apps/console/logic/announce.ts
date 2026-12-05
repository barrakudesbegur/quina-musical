// «Anunci» (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode. so basically we
// have parlem without chime and parlem with chime"): one tap sends `announce`, and the engine turns Parlem on and rings
// the chime. The button sits narrow before Parlem wherever Parlem shows in the thumb cluster (logic/cluster-layout.ts).
// It is momentary (never pressed): Parlem beside it shows pressed. Pure.
//   - it acts where Parlem's tap acts (the scene rules' `announce`: Parlem's scenes, and Pausa, whose Parlem is on);
//   - D234's lock on Parlem's button, and another console's open pad keeping the round's Parlem on (Q33), lock it as they
//     lock Parlem, with the same holder;
//   - while the chime rings (the state's `chime`) it is lit and its bell swings for the chime's length; a tap meanwhile
//     sends nothing (the engine would ignore it too).
import type { ShowState } from '@quina/protocol';

/** The swing's length until the laptop knows the chime's (the user's chime is 6.0 s). */
export const DEFAULT_CHIME_MS = 6000;

export interface AnnounceInput {
  /** The scene rules let `announce` through now (the console's `can`). */
  canAnnounce: boolean;
  /** Parlem's button is locked here, by this console's name for the holder (D234's hold elsewhere, or Q33's open pad). */
  lockedBy: string | null;
  chime: ShowState['chime'];
}

export interface AnnounceView {
  /** A tap would send `announce` (lit or not). */
  enabled: boolean;
  /** Locked as Parlem is, by whom. */
  lockedBy: string | null;
  /** The chime rings: lit, the bell swinging, taps ignored. */
  ringing: boolean;
  /** How long the swing lasts (the chime's length). */
  swingMs: number;
}

export function announceView({ canAnnounce, lockedBy, chime }: AnnounceInput): AnnounceView {
  return {
    enabled: canAnnounce && lockedBy === null,
    lockedBy,
    ringing: chime != null,
    swingMs: chime?.durationMs ?? DEFAULT_CHIME_MS,
  };
}

/** Whether a tap sends `announce` now: enabled, and not while the chime still rings. */
export const announceSends = (view: AnnounceView): boolean => view.enabled && !view.ringing;
