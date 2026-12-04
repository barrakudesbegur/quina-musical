// When an ordering cue may sound (apps/player/ordering/UX.md § 5.4, § 11.2; ANIMATIONS.md › Sound map): the game's
// cues come first, so an ordering cue never starts inside a window the game keeps for itself (a game cue sounding, a
// landing's 1.5 s either side, your-song's flash, the Check's ribbon changing) and never runs into one. It waits for
// the quiet instead of being skipped, up to its deadline (the attention cues 4 s, the others 1 s), and is dropped after it.
// Pure: sounds.ts and the screens' moments ask it; times are ms on one clock (the page's Date.now()).

/** A stretch of time the game keeps for itself. */
export interface QuietWindow {
  readonly fromMs: number;
  readonly toMs: number;
}

/** The ordering cues (sounds.ts synthesises them; the live order pill's events each have their own: UX.md § 5.3). */
export type OrderCue =
  | 'cartLand'
  | 'placed'
  | 'paid'
  | 'orderReady'
  | 'partReady'
  | 'deliveryReady'
  | 'onTheWay'
  | 'pickupBrought'
  | 'handedOver'
  | 'backToMaking'
  | 'orderGone'
  | 'orderExpired'
  | 'resumed';

export const ORDER_CUES: readonly OrderCue[] = [
  'cartLand',
  'placed',
  'paid',
  'orderReady',
  'partReady',
  'deliveryReady',
  'onTheWay',
  'pickupBrought',
  'handedOver',
  'backToMaking',
  'orderGone',
  'orderExpired',
  'resumed',
];

/**
 * How long each one may wait for the quiet before it's dropped: the sounds that ask for the player (a pickup ready,
 * whole or a part, and the bar's cancel) are the ones a player waits for.
 */
export const CUE_PATIENCE_MS: Readonly<Record<OrderCue, number>> = {
  cartLand: 1000,
  placed: 1000,
  paid: 1000,
  orderReady: 4000,
  partReady: 4000,
  deliveryReady: 1000,
  onTheWay: 1000,
  pickupBrought: 1000,
  handedOver: 1000,
  backToMaking: 1000,
  orderGone: 4000,
  orderExpired: 1000,
  resumed: 1000,
};

/** A landing's window: 1.5 s before and after its public `landAtMs` (on this page's clock). */
export const LANDING_QUIET_MS = 1500;

export function isOrderCue(name: string): name is OrderCue {
  return ORDER_CUES.some((cue) => cue === name);
}

/**
 * The earliest start, from `nowMs`, at which a cue `lengthMs` long touches none of `windows`; null when that's past
 * `deadlineMs` (the cue is dropped). A window that ends at or before the start, or starts at or after the cue's end,
 * is out of the way.
 */
export function cueStart(nowMs: number, lengthMs: number, windows: readonly QuietWindow[], deadlineMs: number): number | null {
  const length = Math.max(0, lengthMs);
  const ahead = windows.filter((w) => w.toMs > nowMs && w.toMs > w.fromMs).sort((a, b) => a.fromMs - b.fromMs);
  let start = nowMs;
  let moved = true;
  while (moved) {
    moved = false;
    for (const w of ahead) {
      if (w.fromMs < start + length && w.toMs > start) {
        start = w.toMs;
        moved = true;
      }
    }
  }
  return start > deadlineMs ? null : start;
}

/** The windows a landing keeps: 1.5 s either side of each public `landAtMs` (the Spins the page knows of). */
export function landingWindows(landAtMs: readonly number[]): QuietWindow[] {
  return landAtMs.map((at) => ({ fromMs: at - LANDING_QUIET_MS, toMs: at + LANDING_QUIET_MS }));
}
