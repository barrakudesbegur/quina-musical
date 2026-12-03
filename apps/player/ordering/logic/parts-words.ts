// The words for an order that comes in parts (comandes ADR 0010; UX.md § 4.7.1, § 5.1, § 5.2) that the home needs
// before ordering's own chunk loads: what a part is called («Llest: Estrella»), the names of its lines («Estrella i 2 més»),
// and what the ready pill and the corner say while only a part is ready or on its way. Colon forms throughout
// («Ja tens: Estrella»), so nothing has to agree with a product's gender, which comandes doesn't send. Line names
// (comandes ADR 0011), in the plural for more than one («Llest: Estrelles»), not counts: a bar order has 1–4 lines.
// Pure; the words are strings-shell.ts's.
import type { Order } from '../../../../packages/comandes/index.ts';
import { SHELL_O as O } from '../strings-shell.ts';
import { lineNameFor, lineNameOf } from './line-name.ts';
import { orderProgress, type LineProgress, type LineStage, type OrderProgress } from './line-progress.ts';
import { liveStateOf } from './orders.ts';

/**
 * A line's name (comandes ADR 0011), singular for one and plural for more: «Estrella», «Estrelles», «Bikini de pernil»;
 * a custom amount's description. The ready pill and the corner call this (and `namesOf`) for a part's names.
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

/** What the ready pill says about an order ready or on its way in part only; null when it's the whole order (or none). */
export interface PartPill {
  /** «Llest: Birra», «De camí: Birra». */
  readonly label: string;
  /** «T’ho portaran» («Arriba ara» on its way); a pickup's «La 23 · Passa a la barra». */
  readonly sub: string;
  /** «Comanda 23, una part llesta: Birra. Obre-la». */
  readonly aria: string;
}

export function partPill(order: Order): PartPill | null {
  const state = liveStateOf(order);
  if ((state !== 'ready' && state !== 'onItsWay') || order.number === undefined) return null;
  const progress = orderProgress(order);
  if (!progress.partial) return null;
  const stage: LineStage = state === 'onItsWay' ? 'onItsWay' : 'ready';
  const names = namesOf(linesAt(progress, stage));
  // The pill names the part's stage as a delivery reads it («Llest»): short over the corner. A pickup's sub says to walk.
  const label = O.partOf(stage === 'onItsWay' ? O.stageOnItsWay : O.stageReady, names);
  const sub = order.handover.kind === 'pickup' ? O.pillPartSubPickup(order.number) : stage === 'onItsWay' ? O.pillPartArrives : O.pillPartBrought;
  const word = O.cornerStates[stage === 'onItsWay' ? 'partOnItsWay' : 'partReady'];
  return { label, sub, aria: O.pillPartLabel(order.number, word, names) };
}

