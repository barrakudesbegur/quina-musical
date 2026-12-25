// What the machine's effects do to the drum's motion (packages/rules/drum-motion.ts), and the `drum` snapshot every
// change sends (D348). Pure: the core runs drumEffect after each effect's sound (runtime/engine.ts), and the tests drive
// the very same calls from the machine's effects.
import { makeEvent, type DrumSnapshot } from '@quina/protocol';
import type { DrumMotion, DrumMotionCard } from '../../../../../packages/rules/drum-motion.ts';
import type { Solution } from '../wheel/solver.ts';
import type { Effect, EffectOf } from '../show/show.ts';
import { SUSPENSE } from '../config.ts';

/** What drumEffect needs from the engine: the audible time now, the cards for song ids, a secure seed. */
export interface DrumInputs<C extends DrumMotionCard> {
  audible: () => number;
  cards: (ids: readonly number[]) => C[];
  seed: () => number;
}

/**
 * The drum's part of an effect, after its sound: whether the drum changed, and a Spin's solution (the HUD shows how it
 * solved). Effects that don't touch the drum change nothing.
 */
export function drumEffect<C extends DrumMotionCard>(drum: DrumMotion<C>, effect: Effect, { audible, cards, seed }: DrumInputs<C>): { changed: boolean; spin: Solution | null } {
  switch (effect.type) {
    case 'drumReset':
      resetDrum(drum, cards(effect.ids), effect.selectId);
      return { changed: true, spin: null };
    case 'startTransition':
      return { changed: true, spin: spinDrum(drum, effect, audible) };
    case 'startSuspense':
      coastDrum(drum, effect, seed());
      return { changed: true, spin: null };
    case 'suspenseHover':
      hoverDrum(drum, effect, audible());
      return { changed: true, spin: null };
    case 'cancelTransition':
      cancelDrum(drum, effect, cards(effect.drum.ids), audible());
      return { changed: true, spin: null };
    case 'drumBack':
      backDrum(drum, effect, cards(effect.ids), audible());
      return { changed: true, spin: null };
    case 'stopAll':
      // Panic: the drum freezes where it is.
      drum.freeze(audible());
      return { changed: true, spin: null };
    default:
      return { changed: false, spin: null };
  }
}

/** drumReset: a new round's drum (or a restored Game's), in the engine's order; the last landing stays under the pointer. */
function resetDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, cards: readonly C[], selectId: number | undefined): void {
  drum.spin = null;
  // A restored Game's last landing stays under the pointer; otherwise any card may be.
  // The engine's order (drumOrder from the round's public drumSeed, D237), so the phones lay out the same drum.
  drum.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === selectId)));
}

/**
 * startTransition: a released Suspense brakes from its coast onto the card exactly at T (null returned); otherwise the
 * last counted card leaves and a solved Spin, from the public spinSeed (D237) with the engine's fake-out (F61), lands on
 * the target at T.
 */
function spinDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, { plan, drum: wheel }: EffectOf<'startTransition'>, audible: () => number): Solution | null {
  if (wheel.brake) {
    drum.brakeTo({ audible: audible(), targetId: wheel.targetId, landAt: plan.T });
    if (drum.trio && wheel.trio) drum.trio = { ...drum.trio, jumps: wheel.trio.looks.map((l) => ({ to: l.who, at: l.at })), endAt: wheel.trio.gapAt, landAt: plan.T };
    return null;
  }
  drum.settle();
  if (wheel.removeId != null) drum.removeCard(wheel.removeId);
  return drum.startSpin({ targetId: wheel.targetId, startCtx: plan.spinStart, landAt: plan.T, durationSec: plan.D, minLaps: wheel.minLaps, seed: wheel.seed, fakeOut: wheel.fakeOut });
}

/** startSuspense: the last counted card leaves and the drum coasts for as long as the Suspense may stay open. `seed`
 * is drawn securely by the core: where the drum waits gives nothing away. */
function coastDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, { open, drum: wheel }: EffectOf<'startSuspense'>, seed: number): void {
  drum.settle();
  if (wheel.removeId != null) drum.removeCard(wheel.removeId);
  drum.coast({
    startCtx: open.spinStart,
    durationSec: SUSPENSE.autoReleaseSec + 15,
    spinUpSec: SUSPENSE.coastSpinUpSec,
    amp1: SUSPENSE.wanderCards[0],
    period1: SUSPENSE.wanderBars[0] * open.bar,
    amp2: SUSPENSE.wanderCards[1],
    period2: SUSPENSE.wanderBars[1] * open.bar,
    seed,
  });
  const { trio } = open;
  if (trio) {
    drum.trio = {
      songIds: trio.three.map((s) => s.songId) as [number, number, number],
      openAt: open.spinStart, jumps: trio.looks.map((l) => ({ to: l.who, at: l.at })), endAt: null, landAt: null,
    };
  }
}

/** suspenseHover: over a Suspense's loop the drum swings to the song being teased. */
function hoverDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, { cardId, at, until }: EffectOf<'suspenseHover'>, audible: number): void {
  drum.hoverTo({ audible, targetId: cardId, arriveAt: at, until });
}

/** cancelTransition: the drum brakes, then glides onto the card that comes back (drum-back, D249). */
function cancelDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, { drum: wheel }: EffectOf<'cancelTransition'>, cards: readonly C[], audible: number): void {
  drum.cancelSpin({ audible, cards, targetId: wheel.insertId, select: wheel.selectId != null });
}

/** drumBack: Back turns the drum onto the landing before the undone one (drum-back, D249). */
function backDrum<C extends DrumMotionCard>(drum: DrumMotion<C>, effect: EffectOf<'drumBack'>, cards: readonly C[], audible: number): void {
  drum.turnBack({ audible, cards, targetId: effect.insertId, select: effect.selectId != null });
}

/** The whole drum as the `drum` event carries it: times are sound-out epoch ms (`toEpochMs` of a context time). */
export function drumSnapshot(drum: DrumMotion, toEpochMs: (ctxSec: number) => number, atMs: number): DrumSnapshot {
  const { spin, trio } = drum;
  return makeEvent({
    type: 'drum',
    cards: drum.cards.map((card) => card.id),
    rest: drum.restPosition,
    selectedId: drum.selectedId,
    motion: spin ? { solve: spin.call, kind: spin.kind, targetId: spin.targetId, startMs: toEpochMs(spin.startCtx), landMs: toEpochMs(spin.landAt) } : null,
    ...(trio && spin ? {
      trio: {
        songIds: trio.songIds, openMs: toEpochMs(trio.openAt), jumps: trio.jumps.map((j) => ({ to: j.to, atMs: toEpochMs(j.at) })),
        endMs: trio.endAt === null ? null : toEpochMs(trio.endAt), landMs: trio.landAt === null ? null : toEpochMs(trio.landAt),
      },
    } : {}),
    atMs,
  });
}
