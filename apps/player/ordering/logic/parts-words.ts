// The words for an order that comes in parts (comandes ADR 0010; UX.md § 4.7.1, § 5.2) that the home needs before
// ordering's own chunk loads: what a part is called («Llest: Estrella»), the names of its lines («Estrella i 2 més»), and
// the stage words the live order pill (logic/pill.ts) and the Order page share. Colon forms throughout («Ja tens:
// Estrella»), so nothing has to agree with a product's gender, which comandes doesn't send. Line names (comandes ADR
// 0011), in the plural for more than one («Llest: Estrelles»), not counts: a bar order has 1–4 lines. Pure; the words
// are strings-shell.ts's.
import { broughtAfterWaiting } from '../../../../packages/comandes/order-stage.ts';
import type { Order } from '../../../../packages/comandes/index.ts';
import { SHELL_O as O } from '../strings-shell.ts';
import { lineNameFor, lineNameOf } from './line-name.ts';
import type { LineProgress, LineStage, OrderProgress } from './line-progress.ts';

/**
 * A line's name (comandes ADR 0011), singular for one and plural for more: «Estrella», «Estrelles», «Bikini de pernil»;
 * a custom amount's description. The live order pill, the drawers' banner and the Order page call this (and `namesOf`).
 */
export function partName(progress: Pick<LineProgress, 'line' | 'quantity'>): string {
  return lineNameFor(progress.quantity, lineNameOf(progress.line));
}

/**
 * The names of some lines, each once, in the order's order: «Estrella», «Estrella i Bikini de pernil», «Estrella i 2
 * més». The menu's own spelling is kept (never lower-cased: «Red Bull» stays a name).
 */
export function namesOf(lines: readonly Pick<LineProgress, 'line' | 'quantity'>[]): string {
  const names = [...new Set(lines.map(partName))];
  const [first = '', second = ''] = names;
  if (names.length <= 1) return first;
  return names.length === 2 ? O.namesTwo(first, second) : O.namesMore(first, names.length - 1);
}

/** A pickup a member brings instead (D497): where to, and whether it had waited ready (comandes's rule). */
export interface Brought {
  readonly to: { readonly kind: 'table'; readonly label: string } | { readonly kind: 'place'; readonly place: string } | null;
  readonly missed: boolean;
}

/**
 * An open order that was a pickup a member now brings (comandes ADR 0014: a delivery with `fromPickup`), or null. A
 * closed one has nothing more to say about it (comandes's customer app does the same).
 */
export function broughtOf(order: Order): Brought | null {
  if (order.handover.kind !== 'delivery' || order.handover.fromPickup === undefined) return null;
  if (order.status !== 'placed' && order.status !== 'ready') return null;
  const { destination } = order.handover;
  const to = destination.kind === 'table' ? { kind: 'table' as const, label: destination.tableLabel } : destination.kind === 'place' ? { kind: 'place' as const, place: destination.place } : null;
  return { to, missed: broughtAfterWaiting(order) };
}

/** «Te la portem a la taula B3», «No t’hem vist: te la portem a la taula B3», «Te la portem: vora la porta». */
export function broughtNote({ to, missed }: Brought): string {
  if (to === null) return missed ? `${O.broughtWhereMissed}. ${O.broughtTitle}` : O.broughtTitle;
  if (to.kind === 'table') return missed ? O.missedTable(to.label) : O.broughtTable(to.label);
  return missed ? O.missedPlace(to.place) : O.broughtPlace(to.place);
}

/** The pill's alert's sub-line under «Te la portem»: «A la taula B3», «No t’hem vist: a la taula B3», a place. */
export function broughtWhere({ to, missed }: Brought): string | null {
  if (to === null) return missed ? O.broughtWhereMissed : null;
  return to.kind === 'table' ? O.broughtWhereTable(to.label, missed) : O.broughtWherePlace(to.place, missed);
}

/** What a stage is called before its names: «Passa a recollir» is a pickup's ready, «Llest» a delivery's. */
export function stageWord(stage: LineStage, handover: Order['handover']): string {
  switch (stage) {
    case 'withYou':
      return O.stageWithYou;
    case 'onItsWay':
      return O.stageOnItsWay;
    case 'ready':
      return handover.kind === 'pickup' ? O.stagePickup : O.stageReady;
    case 'making':
      return O.stageMaking;
    default:
      return stage satisfies never;
  }
}

/** The lines at a stage. */
export const linesAt = (progress: OrderProgress, stage: LineStage): readonly LineProgress[] => progress.groups.find((group) => group.stage === stage)?.lines ?? [];
