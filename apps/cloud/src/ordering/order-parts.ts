// Which push an order's change sends, for an order that may arrive in parts (comandes ADR 0010, 3 Dec: a member hands
// over exactly what they carry, and the order stays `placed` or `ready` until the last part). Pure: hooks-route.ts reads
// the order and the cloud's memory of it, and sends what `decide` says.
//
// One notification per order on the phone (its `tag`). **It rings only when the player has to do something or look
// up; otherwise it updates quietly, and only a notification the phone was shown.** (research: split-orders.md § 2.5)
// - A pickup's part a station made is ready → rings «La 23: passa a recollir» («Cervesa. Bikini: t'avisarem.»); the
//   rest ready → the whole order's «La 23 és llesta!» rings.
// - A delivery's part ready but not taken → nothing (the member brings it). A part taken → rings «La 23: de camí»
//   («Cervesa. Bikini: després.»); the rest taken → the whole order's «La 23 és de camí» rings. Only what a member
//   carries is on its way (comandes ADR 0012: each line's own `taken`, read through lineStage), never the order's copy:
//   a bikini that got ready after the member left with the drinks stays «ready».
// - A part handed over with more to come → a quiet update «La 23: ja en tens una part» («Bikini: t'avisarem.»), only
//   when the phone was shown a notification of this order.
// - Something the phone was told is ready or on its way made not ready again → «La 23 encara no és llesta» rings when
//   nothing else is ready (as the whole order's «preparing» always did), else the notice that's still true, quietly.
// - The last part handed over → no push at all. A push must show a notification (the subscriptions are
//   userVisibleOnly: Chrome shows its own notice for one that shows nothing, Safari revokes the subscription after a
//   few), so it can't close the order's notification; and since WebKit ignores `tag`, a «ja ho tens tot» would add one
//   more notification on an iPhone while the player holds the tray. The whole order's handover never pushed either.
// - Cancelled → rings once.
// - Put on hold by a member (comandes ADR 0018, 18 Dec: `order.held`, after it was placed) → rings once «La 23: ara passem
//   a cobrar-te» (a pickup: «paga-la a la barra»), «Quan estigui pagada, la preparem.»; never why. One the event's rule
//   held as it was placed (no member on its hold) says so on the phone's page as it's ordered: no push. Held again after
//   it was let through, it rings again.
// - A pickup a member brings instead (D497, comandes ADR 0014: `order.handover_changed`) → rings once «La 23: te la
//   portem» («A la taula B3.», «No t'hem vist: a la taula B3.» when something had waited ready a minute: comandes's
//   `broughtAfterWaiting`). What the member took as they switched it (`POST …/bring` with `take`, the same time) is said
//   by it: no «de camí» follows (comandes's own planner does the same). A part taken later rings as any delivery's.
// A ring is due when the push announces a line (ready, on its way) the phone wasn't told of yet; the cloud keeps what it
// told (`PushMemory.announced`), so a webhook retried, delivered late or twice never rings twice.
//
// The push is decided on the order as comandes has it when the webhook arrives (read with the secret key), not on the
// webhook's `change`: one command can send several webhooks (a part handed over and its payment), and a retried one can
// arrive after newer ones, so the order now and what the phone was told decide, as comandes's webhooks.md asks. The
// `change` (its event log type and the lines it moved) is what the cloud knows when the order can't be read: a pickup's
// part ready (`order.ticket_ready`), the lines a member took (`order.taken`), and the lines made not ready again, by id,
// so a ring told from it is never told again once the order is read. webhooks.ts's changeRoute says which changes need
// no decision at all.
//
// Products are named by their line names (comandes ADR 0011), counted: «2 Estrelles», «Bikini de pernil»; lines of one
// name in one part count together.
//
// The lines' stages follow apps/player/ordering/logic/line-progress.ts (the cloud can't import the player's code; this
// is the same rule, kept minimal: menu entries only, as customers order nothing else): handed over by its own mark or
// the order's status; ready by its own `readyAt`, its ready ticket or a `ready` order; on its way when ready and the
// delivery is taken; a line ready from the order's placing (a station that prepares nothing, «Cartrons») isn't a part
// a station made, and comes with the rest. Change both together.
import * as z from 'zod';
import {
  broughtAfterWaiting,
  countedLineName,
  lineStage,
  orderLineName,
  withTakenLines,
  type Handover,
  type LineName,
  type Order,
  type OrderChange,
  type OrderStatus,
  type OrderSummary,
  type OrderWebhookType,
} from '../../../../packages/comandes/index.ts';
import type { OrderPushBrought, OrderPushBroughtTo, OrderPushHandover, OrderPushParts, OrderPushStatus } from '../../../../packages/protocol/order-push.ts';

/** Where a line is, as the player's page says it (line-progress.ts's LineStage). */
export type PartStage = 'withYou' | 'onItsWay' | 'ready' | 'making';

export interface PartLine {
  id: string;
  /** What one of it is called, and its plural (comandes ADR 0011: the line's `lineName`, else its product's name). */
  name: LineName;
  quantity: number;
  stage: PartStage;
  /** Ready because a station made it (after the order was placed), not ready from the start («Cartrons»). */
  made: boolean;
  /** On its way: when the member took it (comandes's `taken.at`), else null. */
  takenAt: string | null;
}

/** A pickup a member brings instead (D497): when it was switched, where to, and whether it had waited ready. */
export interface BroughtPicture {
  at: string;
  words: OrderPushBrought;
}

/** What the cloud knows of an order at one change: from comandes's order (with lines), or the webhook's summary alone. */
export interface OrderPicture {
  /** comandes's event log seq of the change it shows. */
  seq: number;
  status: OrderStatus | 'unknown';
  handover: OrderPushHandover;
  number: number | null;
  /** A member is bringing some of the delivery («De camí»): a line on its way, or the summary's `takenAt`. */
  taken: boolean;
  /** The lines, or null when only the webhook's summary was read. */
  lines: readonly PartLine[] | null;
  /** With the summary only: the webhook's `change` (null from a comandes before it, and with the lines). */
  change: OrderChange | null;
  /** A pickup a member brings instead, else null. */
  brought: BroughtPicture | null;
  /** When the latest part still to come was taken (the summary's `takenAt`, or the lines'), else null. */
  takenAt: string | null;
  /** On hold: nobody prepares it until it's paid (the order's `hold`, the summary's `held`). */
  held: boolean;
  /** A member held it (the order's `hold.memberId`; with the summary alone, its change `order.held`). */
  memberHold: boolean;
}

/** What the cloud told an order's phones, kept with the order (push-store.ts). */
export interface PushMemory {
  /** The seq of the latest picture decided on: an older one decides nothing. */
  seq: number;
  /** A push of this order went out (a quiet update only replaces a notification the phone has). */
  shown: boolean;
  /** The last push's key (its status and words): the same notice is never sent twice. */
  last: string | null;
  /**
   * What the pushes announced and still holds: `r:<lineId>` ready, `t:<lineId>` on its way, `r:*` the whole order
   * ready, `t:*` the whole on its way, `t:part` a part on its way (unnamed, from a summary), `b:*` brought (D497), `h:*`
   * on hold by a member (comandes ADR 0018).
   */
  announced: readonly string[];
}

export const PushMemorySchema = z.strictObject({
  seq: z.int(),
  shown: z.boolean(),
  last: z.string().nullable(),
  announced: z.array(z.string()).readonly(),
}) satisfies z.ZodType<PushMemory>;

/** A push to send: its status, whether it rings, the parts' names, and a brought pickup's words. */
export interface PartPush {
  status: OrderPushStatus;
  ring: boolean;
  parts?: OrderPushParts;
  brought?: OrderPushBrought;
}

/** What one picture decides: the push, if any, and the memory to keep (null: the picture is older than the memory). */
export interface Decision {
  push: PartPush | null;
  memory: PushMemory | null;
}

/** How the summary's handover reads for a push: a kind this cloud doesn't know reads as a pickup («Passa a la barra»). */
export function pushHandover(kind: OrderSummary['handover']['kind']): OrderPushHandover {
  return kind === 'unknown' ? 'pickup' : kind;
}

/**
 * The webhook's summary as a picture, with no lines, and the webhook's `change` (absent from a comandes before it).
 * order.taken always means taken, even without `takenAt`.
 */
export function pictureOfSummary(type: OrderWebhookType, order: OrderSummary, seq: number, change: OrderChange | null = null): OrderPicture {
  return {
    seq,
    status: order.status,
    handover: pushHandover(order.handover.kind),
    number: order.number ?? null,
    taken: order.takenAt !== undefined || type === 'order.taken' || change?.type === 'order.taken',
    lines: null,
    change,
    // The summary has no lines' times: «No t'hem vist» can't be told, so it never blames the player.
    brought: broughtOf(order.handover, false),
    takenAt: order.takenAt ?? null,
    held: order.held === true,
    memberHold: order.held === true && change?.type === 'order.held',
  };
}

/** A brought pickup's picture from its handover (null for anything else). */
function broughtOf(handover: Handover, missed: boolean): BroughtPicture | null {
  if (handover.kind !== 'delivery' || handover.fromPickup === undefined) return null;
  const { destination } = handover;
  const to: OrderPushBroughtTo | null =
    destination.kind === 'table' ? { kind: 'table', label: destination.tableLabel } : destination.kind === 'place' ? { kind: 'place', place: destination.place } : null;
  return { at: handover.fromPickup.at, words: { to, missed } };
}

/**
 * comandes's order as a picture: each menu line's stage (removed lines and other kinds left out). On its way is a
 * line's own `taken` (lineStage, ADR 0012); an order from a comandes before lines carried it has the order's mark put
 * on the lines that were to bring then (withTakenLines), as comandes reads its own.
 */
export function pictureOfOrder(order: Order): OrderPicture {
  const handover = pushHandover(order.handover.kind);
  const placedAt = order.placedAt ?? order.createdAt;
  const marked = { status: order.status, lines: withTakenLines(order) };
  const lines: PartLine[] = [];
  for (const line of marked.lines) {
    const stage = lineStage(marked, line);
    if (line.kind !== 'menuEntry' || stage === undefined) continue;
    const base = { id: line.id, name: orderLineName(line).lineName, quantity: line.quantity, takenAt: line.taken?.at ?? null };
    if (stage === 'handedOver') {
      lines.push({ ...base, stage: 'withYou', made: true });
      continue;
    }
    const ready = readySince(order, line);
    if (ready === undefined) {
      lines.push({ ...base, stage: 'making', made: false });
      continue;
    }
    // A time not known (an order read before lines had marks) counts as made, as the player's madePartReady does.
    const made = ready === null || ready > placedAt;
    lines.push({ ...base, stage: handover === 'delivery' && stage === 'taken' ? 'onItsWay' : 'ready', made });
  }
  const onItsWay = lines.filter((line) => line.stage === 'onItsWay');
  const takenAt = onItsWay.reduce<string | null>((latest, line) => (line.takenAt !== null && (latest === null || line.takenAt > latest) ? line.takenAt : latest), null);
  const brought = broughtOf(order.handover, broughtAfterWaiting(order));
  const held = order.hold !== undefined;
  return { seq: order.seq, status: order.status, handover, number: order.number ?? null, taken: onItsWay.length > 0, lines, change: null, brought, takenAt, held, memberHold: held && order.hold?.memberId !== undefined };
}

/** When a line became ready (null: ready, the time not known), or undefined while it's being made (line-progress.ts). */
function readySince(order: Order, line: Extract<Order['lines'][number], { kind: 'menuEntry' }>): string | null | undefined {
  if (line.readyAt !== undefined) return line.readyAt;
  const ticket = order.tickets.find((t) => t.lineIds.includes(line.id));
  if (ticket?.status === 'ready') return ticket.readyAt ?? order.readyAt ?? null;
  if (order.status === 'ready') return order.readyAt ?? null;
  return undefined;
}

/** What the order's notification should say now, before the memory is asked whether to send it. */
interface Notice {
  status: OrderPushStatus;
  parts?: OrderPushParts;
  brought?: OrderPushBrought;
  /** What it announces (PushMemory.announced's tokens). */
  announces: readonly string[];
}

/**
 * The lines' names as a push says them, counted (countedLineName): «Estrella», «2 Estrelles», «2 × Patates xips». Lines
 * of one name count together («Bikini de pernil» twice, with and without cheese, is «2 Bikinis de pernil»), in the
 * order's order.
 */
function names(lines: readonly PartLine[]): string[] {
  const counted = new Map<string, { name: LineName; quantity: number }>();
  for (const line of lines) {
    const key = JSON.stringify([line.name.one, line.name.other]);
    const known = counted.get(key);
    counted.set(key, { name: line.name, quantity: (known?.quantity ?? 0) + line.quantity });
  }
  return [...counted.values()].map(({ name, quantity }) => countedLineName(quantity, name));
}
const tokens = (prefix: 'r' | 't', lines: readonly PartLine[]): string[] => lines.map((line) => `${prefix}:${line.id}`);
const idTokens = (prefix: 'r' | 't', ids: readonly string[]): string[] => ids.map((id) => `${prefix}:${id}`);
/** A line's token (`r:<lineId>`, `t:<lineId>`), not the whole order's (`r:*`, `t:*`, `b:*`, `h:*`) nor the unnamed part's (`t:part`). */
const isLineToken = (token: string): boolean => !token.endsWith(':*') && token !== 't:part';
const tokenLine = (token: string): string => token.slice(2);

/** Changes after which a line is no longer ready nor on its way (its `r:`/`t:` tokens no longer hold). */
const UNREADY_CHANGES: ReadonlySet<OrderChange['type']> = new Set(['order.ticket_unready', 'order.unready']);
const GONE_CHANGES: ReadonlySet<OrderChange['type']> = new Set(['order.ticket_unready', 'order.unready', 'order.lines_handed_over', 'order.handed_over', 'order.line_removed']);

function noticeOf(p: OrderPicture): Notice | null {
  if (p.status === 'cancelled') return { status: 'cancelled', announces: [] };
  if (p.status !== 'placed' && p.status !== 'ready') return null;
  // On hold by a member: what the phone was told is cut short; nothing else is news until it's paid or let through.
  if (p.held) return p.memberHold && p.status === 'placed' ? { status: 'held', announces: ['h:*'] } : null;
  // A brought pickup says so until a member takes something after the switch (`b:*`, once): what was taken with the
  // switch, or got ready since (the member brings it), is in its words already.
  if (p.brought !== null && !(p.takenAt !== null && p.takenAt > p.brought.at)) return { status: 'brought', brought: p.brought.words, announces: ['b:*'] };
  if (p.lines === null) return summaryNotice(p);
  const at = (stage: PartStage) => p.lines?.filter((line) => line.stage === stage) ?? [];
  const [withYou, onItsWay, ready, making] = [at('withYou'), at('onItsWay'), at('ready'), at('making')];
  if (p.handover === 'delivery') {
    const rest = [...ready, ...making];
    if (onItsWay.length > 0 && rest.length === 0) return { status: 'onItsWay', announces: [...tokens('t', onItsWay), 't:*'] };
    if (onItsWay.length > 0) return { status: 'partOnItsWay', parts: { now: names(onItsWay), later: names(rest) }, announces: tokens('t', onItsWay) };
    if (ready.length > 0 && making.length === 0 && withYou.length === 0) return { status: 'ready', announces: [...tokens('r', ready), 'r:*'] };
    // A part ready and not taken: the member brings it, and the notification says what it said.
    if (withYou.length > 0 && rest.length > 0) return { status: 'partWithYou', parts: { now: [], later: names(rest) }, announces: [] };
    return null;
  }
  const made = ready.filter((line) => line.made);
  if (ready.length > 0 && making.length === 0 && (p.status === 'ready' || made.length > 0)) return { status: 'ready', announces: [...tokens('r', ready), 'r:*'] };
  if (made.length > 0) return { status: 'partReady', parts: { now: names(ready), later: names(making) }, announces: tokens('r', made) };
  if (withYou.length > 0 && ready.length + making.length > 0) return { status: 'partWithYou', parts: { now: [], later: names([...ready, ...making]) }, announces: [] };
  return null;
}

/**
 * With the summary only: the whole order's moves, and a delivery taken while only a part is ready (unnamed). The
 * webhook's `change` adds what the summary can't say: a pickup's part ready (`order.ticket_ready`), and which lines
 * moved, so what is told by line here is never told again once the order is read.
 */
function summaryNotice(p: OrderPicture): Notice | null {
  const change = p.change;
  const moved = (type: OrderChange['type']): readonly string[] => (change?.type === type ? change.lineIds : []);
  if (p.handover === 'delivery' && p.taken) {
    const taken = idTokens('t', moved('order.taken'));
    if (p.status === 'ready') return { status: 'onItsWay', announces: [...taken, 't:*'] };
    return { status: 'partOnItsWay', announces: taken.length > 0 ? taken : ['t:part'] };
  }
  if (p.status === 'ready') return { status: 'ready', announces: [...idTokens('r', moved('order.ready')), 'r:*'] };
  const partReady = moved('order.ticket_ready');
  if (p.handover !== 'delivery' && p.status === 'placed' && partReady.length > 0) return { status: 'partReady', announces: idTokens('r', partReady) };
  return null;
}

/** Which of the announced tokens still hold in this picture (a part handed over or made not ready drops its own). */
function stillTrue(p: OrderPicture, announced: readonly string[]): string[] {
  if (p.status !== 'placed' && p.status !== 'ready') return [];
  const whole = (token: string): boolean | null => {
    if (token === 'r:*') return p.status === 'ready' && !(p.handover === 'delivery' && p.taken);
    if (token === 't:*') return p.lines === null ? p.status === 'ready' && p.handover === 'delivery' && p.taken : allOnItsWay(p.lines);
    if (token === 't:part') return p.handover === 'delivery' && p.taken;
    if (token === 'b:*') return p.brought !== null;
    if (token === 'h:*') return p.held;
    return null;
  };
  return announced.filter((token) => {
    const w = whole(token);
    if (w !== null) return w;
    const [prefix, id] = [token.slice(0, 1), tokenLine(token)];
    // A line's token: the summary can't say, so it holds, unless its change moved that line off it; the lines say exactly.
    if (p.lines === null) {
      const change = p.change;
      if (change?.lineIds.includes(id) !== true) return true;
      return !(GONE_CHANGES.has(change.type) || (prefix === 'r' && change.type === 'order.taken'));
    }
    const line = p.lines.find((l) => l.id === id);
    return line?.stage === (prefix === 't' ? 'onItsWay' : 'ready');
  });
}

/** Every line still to come is on its way (the whole delivery taken, the lines say). */
function allOnItsWay(lines: readonly PartLine[]): boolean {
  const toCome = lines.filter((line) => line.stage !== 'withYou');
  return toCome.length > 0 && toCome.every((line) => line.stage === 'onItsWay');
}

/** Whether something the phone was told is ready or on its way is being made again. */
function madeNotReady(p: OrderPicture, announced: readonly string[]): boolean {
  if (p.status !== 'placed' && p.status !== 'ready') return false;
  if (p.lines === null) {
    const whole = p.status === 'placed' && !p.taken && (announced.includes('r:*') || announced.includes('t:*'));
    const change = p.change;
    if (change === null || !UNREADY_CHANGES.has(change.type)) return whole;
    // The change names the lines made not ready: «preparing» when the phone was told of them and of nothing else.
    const undone = (token: string) => isLineToken(token) && change.lineIds.includes(tokenLine(token));
    return whole || (announced.some(undone) && !announced.some((token) => isLineToken(token) && !undone(token)));
  }
  const making = new Set(p.lines.filter((line) => line.stage === 'making').map((line) => line.id));
  return announced.some((token) => {
    // An unnamed part, and a hold (nothing of it was ever said to be ready), are no «ready» to take back.
    if (token === 't:part' || token === 'h:*') return false;
    return token.endsWith(':*') ? making.size > 0 && p.status === 'placed' : making.has(token.slice(2));
  });
}

/** A notice's key: its status and words. */
function keyOf(notice: Pick<Notice, 'status' | 'parts'>): string {
  return JSON.stringify([notice.status, notice.parts?.now ?? [], notice.parts?.later ?? []]);
}

/**
 * The push this picture sends, given what the phones were told (null: nothing yet), and the memory to keep. `worth` says
 * whether a push of that status is still worth sending (its TTL from the change's time): one past it isn't sent, nor
 * remembered as told.
 */
export function decide(prev: PushMemory | null, p: OrderPicture, worth: (status: OrderPushStatus) => boolean): Decision {
  if (prev !== null && p.seq <= prev.seq) return { push: null, memory: null };
  const before: PushMemory = prev ?? { seq: -1, shown: false, last: null, announced: [] };
  const kept = stillTrue(p, before.announced);
  const notice = noticeOf(p);
  let push: PartPush | null = null;
  let announces: readonly string[] = [];
  if (notice === null) {
    if (madeNotReady(p, before.announced)) push = { status: 'preparing', ring: true };
  } else if (notice.status === 'cancelled') {
    if (before.last !== keyOf(notice)) push = { status: 'cancelled', ring: true };
  } else {
    // A notice that names lines (from the lines read, or the change's line ids) rings for a line's own token; one from
    // the summary alone, for the whole order's or the unnamed part's. A token is covered by itself, by the whole order's
    // (`r:*` covers every line ready while it holds), and an unnamed part on its way by any named one: a picture read
    // from the summary after one read from the lines (or the other way round) never rings for what was told already.
    const named = notice.announces.some(isLineToken);
    const counts = (token: string) => isLineToken(token) === named;
    const told = new Set(before.announced);
    const covered = (token: string) =>
      told.has(token) ||
      (token.startsWith('r:') && told.has('r:*')) ||
      (token.startsWith('t:') && told.has('t:*')) ||
      (token === 't:part' && before.announced.some((t) => t.startsWith('t:')));
    const fresh = notice.announces.filter((token) => counts(token) && !covered(token));
    const ring = fresh.length > 0;
    // A quiet update only from the lines: the summary alone knows less than what the phone was told.
    const update = p.lines !== null && before.shown && before.last !== keyOf(notice);
    if (ring || update) {
      push = {
        status: notice.status,
        ring,
        ...(notice.parts === undefined ? {} : { parts: notice.parts }),
        ...(notice.brought === undefined ? {} : { brought: notice.brought }),
      };
      announces = notice.announces;
    }
  }
  if (push !== null && !worth(push.status)) {
    push = null;
    announces = [];
  }
  const memory: PushMemory = {
    seq: p.seq,
    shown: before.shown || push !== null,
    last: push === null ? before.last : keyOf(push),
    announced: [...new Set([...kept, ...announces])],
  };
  return { push, memory };
}
