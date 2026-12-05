// The Order page of an order that comes in parts (comandes ADR 0010; UX.md § 4.7.1; research split-orders.md § 2):
// while its lines aren't all at the same stage, the page groups them (what to collect or what's on its way, what's
// ready, what's being made, and what the player already has, muted at the bottom with a ✓ and its time), and the
// status says the newest thing in a headline with what's still to come under it. The steps keep following the order's
// status, which is the rest's (comandes: placed until all that's left is ready), labelled «La resta» with what's still
// missing beside them once something is with the player («Falta 1 Bikini», «Falten 3 productes»), so the page never
// says «Rebuda» alone while the beer is on the table. An order that moves as one block has no PartsView: its page is the same as before parts. Pure.
import type { Order } from '../../../../packages/comandes/index.ts';
import { formatClock } from '../../../../packages/rules/time.ts';
import { O } from '../strings.ts';
import { countedLineName, kindsOf, lineNameFor, lineNameOf } from './line-name.ts';
import { madePartReady, orderProgress, type LineProgress, type LineStage, type OrderProgress } from './line-progress.ts';
import { orderLines, type LineView } from './order-view.ts';
import { broughtNote, broughtOf, linesAt, namesOf, stageWord } from './parts-words.ts';

/** The rest still being made this long after the first part reached the player: «Si triga massa…». */
export const LATE_PART_MS = 8 * 60_000;

/** The sections top to bottom: what the player has to do something about first, what they have last. */
export const SECTION_ORDER: readonly LineStage[] = Object.freeze(['onItsWay', 'ready', 'making', 'withYou']);

export interface PartLineView extends LineView {
  readonly stage: LineStage;
  /** When it reached the player, as the app writes the clock («9:41 pm»); only for «Ja ho tens». */
  readonly at: string | null;
}

export interface PartSection {
  readonly stage: LineStage;
  /** «Passa a recollir» / «De camí», «Llest», «En preparació», «Ja ho tens». */
  readonly title: string;
  /** Its units («2 × Birra» is 2). */
  readonly units: number;
  readonly lines: readonly PartLineView[];
}

export interface PartsStatus {
  /** The newest thing: «Llest: Birra», «De camí: Birra», «Ja tens: Birra». */
  readonly headline: string;
  /** What's still to come: «T’ho portaran. En preparació: Bikini.» */
  readonly sub: string;
}

export interface PartsView {
  /** The headline and its sub-line, or null for an order handed over (in parts): its status line is the usual one. */
  readonly status: PartsStatus | null;
  /**
   * «La resta» over the steps and what's still missing beside it («Falta 1 Bikini», «Falten 2 × Birra», «Falten 3
   * productes»): something is with the player, something still to come.
   */
  readonly missing: string | null;
  readonly sections: readonly PartSection[];
  /** Taken off the order: struck through, under the sections. */
  readonly removed: readonly LineView[];
  /** The card line «Afegeix el cartró» shows under (the first card the player has), or null. */
  readonly addCardLineId: string | null;
}

/** Handed over in more than one go: lines with their own marks at different moments. */
function handedInParts(order: Order): boolean {
  const times = new Set(order.lines.flatMap((line) => (line.kind !== 'unknown' && line.removed === undefined && line.handedOver !== undefined ? [line.handedOver.at] : [])));
  return times.size > 1;
}

/**
 * Whether the page groups the lines. Lines at different stages, except when the only difference is a line ready from
 * the start (a card: its station prepares nothing) beside the rest being made: that order reads «Rebuda» as before
 * parts, as the corner does (logic/line-progress.ts madePartReady). An order handed over in parts keeps its ✓ and times.
 */
export function showsParts(order: Order, progress: OrderProgress = orderProgress(order)): boolean {
  if (order.status === 'handedOver') return handedInParts(order);
  if (!progress.partial) return false;
  return progress.withPlayer || progress.counts.onItsWay.lines > 0 || madePartReady(order);
}

const unitsOf = (lines: readonly LineProgress[]): number => lines.reduce((sum, line) => sum + line.quantity, 0);

function sectionTitle(stage: LineStage, handover: Order['handover']): string {
  return stage === 'withYou' ? O.sectionWithYou : stageWord(stage, handover);
}

function clockOf(at: string | null): string | null {
  if (at === null) return null;
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? formatClock(ms) : null;
}

/** The earliest a part reached the player (for «Si triga massa…»), or null. */
function firstHandedAt(lines: readonly LineProgress[]): number | null {
  let first: number | null = null;
  for (const line of lines) {
    const ms = line.since === null ? Number.NaN : Date.parse(line.since);
    if (Number.isFinite(ms) && (first === null || ms < first)) first = ms;
  }
  return first;
}

/**
 * What the player is still missing, in units (the user, 3 Dec: "Instead of "ja tens x de y", i preffer to focus on the
 * missing"): one kind of thing, one unit, «Falta 1 Bikini»; one kind, more units, «Falten 2 Estrelles» (or «Falten 2 ×
 * Birra» while names have no plural: logic/line-name.ts); several kinds, «Falten 3 productes». Null when nothing is.
 */
export function missingText(lines: readonly LineProgress[]): string | null {
  const kinds = kindsOf(lines.map((line) => ({ name: lineNameOf(line.line), quantity: line.quantity })));
  const [only] = kinds;
  if (only === undefined) return null;
  if (kinds.length > 1) return O.partsMissingMany(kinds.reduce((sum, kind) => sum + kind.units, 0));
  return only.units === 1 ? O.partsMissingOne(lineNameFor(1, only.name)) : O.partsMissing(countedLineName(only.units, only.name));
}

/** The headline and the sub-line for each mix of stages (UX.md § 4.7.1's tables). */
export function partsStatus(order: Order, progress: OrderProgress, nowMs: number): PartsStatus {
  const withYou = linesAt(progress, 'withYou');
  const onItsWay = linesAt(progress, 'onItsWay');
  const ready = linesAt(progress, 'ready');
  const making = linesAt(progress, 'making');
  const pickup = order.handover.kind === 'pickup';
  const first = firstHandedAt(withYou);
  // Late only while nothing else is coming: with a part on its way or to collect, that's what the player does now.
  const late = making.length > 0 && onItsWay.length === 0 && ready.length === 0 && first !== null && nowMs - first >= LATE_PART_MS;
  /** What's still being made, or that the rest is already the player's. */
  const rest = (): string[] => {
    if (making.length > 0) return late ? [O.partStillMaking(namesOf(making)), O.partLate] : [O.partMaking(namesOf(making))];
    return withYou.length > 0 ? [O.partRestWithYou] : [];
  };
  const sentence = (parts: readonly string[]): string => parts.join(' ');
  // A pickup a member brings instead (D497): comandes's words for it say where, in place of the delivery's own.
  const brought = broughtOf(order);
  const broughtLine = brought === null ? null : `${broughtNote(brought)}.`;

  if (onItsWay.length > 0) {
    const to = order.handover.kind === 'delivery' ? order.handover.destination : null;
    const arrives = broughtLine ?? (to?.kind === 'table' ? O.partArrivesTable(to.tableLabel) : O.partArrives);
    return {
      headline: O.partOf(O.stageOnItsWay, namesOf(onItsWay)),
      sub: sentence([arrives, ...rest()]),
    };
  }
  if (ready.length > 0) {
    if (pickup) {
      const say = order.number === undefined ? O.partSayNumberNone : O.partSayNumber(order.number);
      return { headline: O.partOf(O.stagePickup, namesOf(ready)), sub: sentence([say, ...rest()]) };
    }
    return { headline: O.partOf(O.stageReady, namesOf(ready)), sub: sentence([broughtLine ?? O.partBrought, ...rest()]) };
  }
  // Something with the player, the rest still being made (or, handed over straight from «En preparació», nothing between).
  const later = pickup ? O.partWeTellYou : (broughtLine ?? O.partBroughtLater);
  return { headline: O.partOf(O.stageWithYou, namesOf(withYou)), sub: sentence([...rest(), ...(late ? [] : [later])]) };
}

/**
 * The Order page's parts, or null when it shows the order as one block (`showsParts`). `cardEntryIds`: «Cartró
 * normal» and «Cartró especial», whose line gets «Afegeix el cartró» once it's the player's.
 */
export function partsView(order: Order, nowMs: number, cardEntryIds: readonly string[]): PartsView | null {
  const progress = orderProgress(order);
  if (!showsParts(order, progress)) return null;
  const views = new Map(orderLines(order).map((view) => [view.id, view]));
  const sections = SECTION_ORDER.flatMap((stage): PartSection[] => {
    const lines = linesAt(progress, stage);
    if (lines.length === 0) return [];
    const rows = lines.flatMap((line): PartLineView[] => {
      const view = views.get(line.lineId);
      return view === undefined ? [] : [{ ...view, stage, at: stage === 'withYou' ? clockOf(line.since) : null }];
    });
    return [{ stage, title: sectionTitle(stage, order.handover), units: unitsOf(lines), lines: rows }];
  });
  const open = order.status === 'placed' || order.status === 'ready';
  const toCome = SECTION_ORDER.filter((stage) => stage !== 'withYou').flatMap((stage) => linesAt(progress, stage));
  const missing = open && progress.inParts ? missingText(toCome) : null;
  const card = linesAt(progress, 'withYou').find((line) => line.line.kind === 'menuEntry' && cardEntryIds.includes(line.line.menuEntryId));
  return {
    status: open ? partsStatus(order, progress, nowMs) : null,
    missing,
    sections,
    removed: [...views.values()].filter((view) => view.removed),
    addCardLineId: card?.lineId ?? null,
  };
}

