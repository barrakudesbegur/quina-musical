// The «Comandes» panel's logic (D401, D403, D404): the link's form (which comandes: «Proves» or «Producció», the URLs
// link.ts keeps; «Local» and its URL only on a cloud that takes the local mock), which of its fields don't pass (the cloud's own
// check, apps/cloud/src/ordering/link.ts), and what the panel shows of the cloud's status: where the Game stands for card
// sales, each card entry's price, availability and last sync, and the problems. Pure, tested in
// apps/show/tests/ui/admin/ordering.test.ts.
import { CARD_ENTRY_TYPES, type CardEntryType, type GamePlan } from '@quina/protocol';
import { OrderingLinkSchema, type Choices, type OrderingLink, type OrderingProblem, type OrderingStatus } from '../../cloud/src/ordering/api.ts';
import { COMANDES_API_BASES, COMANDES_CLIENT_KEYS, apiBaseProblem, environmentOf } from '../../cloud/src/ordering/link.ts';
import { SECRET_KINDS, SECRET_NAMES, type ComandesEnvironment } from '../../cloud/src/ordering/secrets.ts';
import type { SaleMoment, SaleWindow } from '../../cloud/src/ordering/sale-windows.ts';
import { formatClock } from '../../../packages/rules/time.ts';
import { roundAt, roundTitle } from '../../../packages/ui/plan.ts';
import { cardTypeLabel, type PrintedCardType } from '../../../packages/ui/data/card-types.ts';
import { C } from './strings.ts';

/**
 * Which comandes the link points at: one of its environments (COMANDES_API_BASES), or `local`, a URL typed by hand,
 * which only a cloud that takes the local mock accepts (`devHosts`: `wrangler dev`, the e2e stack, `npm run
 * comandes:mock`).
 */
export type ApiTarget = ComandesEnvironment | 'local';

/** The choice's options, in screen order: «Proves», «Producció» (a new link's), «Local» only where the cloud takes it. */
export function apiTargets(devHosts: boolean): readonly ApiTarget[] {
  return devHosts ? ['staging', 'production', 'local'] : ['staging', 'production'];
}

/** The form's text fields, in screen order (`localApiBase` shows only for «Local»). */
export const LINK_FIELDS = ['localApiBase', 'clientKey', 'eventId', 'normal', 'especial'] as const;
export type LinkField = (typeof LINK_FIELDS)[number];

export interface LinkForm {
  enabled: boolean;
  target: ApiTarget;
  /** The URL for `local`; unused otherwise. */
  localApiBase: string;
  clientKey: string;
  eventId: string;
  normal: string;
  especial: string;
}

/** How often the panel reads the cloud's status again while the page is visible (each read is one Worker request). */
export const ORDERING_POLL_MS = 15_000;

/**
 * The form for a link: its environment by its apiBase's host (a URL on this machine is `local`), or a new one (on, at
 * «Producció») when the Game has none. A saved link keeps its own. Production by default (D502, the user, 4 Dec: "why
 * woulnt it use production while we're in production?"); «Proves» stays a choice, and the client key is checked
 * against the environment picked (30 Nov: production's URL with staging's key was refused with 401).
 */
export function formOf(link: OrderingLink | null): LinkForm {
  if (!link) return { enabled: true, target: 'production', localApiBase: '', clientKey: '', eventId: '', normal: '', especial: '' };
  const environment = environmentOf(link.apiBase, false);
  return {
    enabled: link.enabled,
    target: environment ?? 'local',
    localApiBase: environment === null ? link.apiBase : '',
    clientKey: link.clientKey,
    eventId: link.eventId,
    normal: link.cardEntries.normal,
    especial: link.cardEntries.especial,
  };
}

/** The API base the form saves: the environment's own URL, or the local one as typed. */
export function apiBaseOf(form: LinkForm): string {
  return form.target === 'local' ? form.localApiBase : COMANDES_API_BASES[form.target];
}

/** PUT /api/ordering/link's body. */
export function bodyOf(form: LinkForm): Record<string, unknown> {
  // comandes's environments have quina's client key built in (link.ts); only «Local» types the mock's.
  const clientKey = form.target === 'local' ? form.clientKey : COMANDES_CLIENT_KEYS[form.target];
  return { enabled: form.enabled, apiBase: apiBaseOf(form), clientKey, eventId: form.eventId, cardEntries: { normal: form.normal, especial: form.especial } };
}

/**
 * The fields the cloud would refuse, by the same check (empty: it would take it). `devHosts`: the cloud also takes
 * comandes on http at localhost (its status says so; only `wrangler dev` and the tests). Only «Local»'s URL can be
 * wrong: the environments' URLs are the ones the cloud takes.
 */
export function fieldIssues(form: LinkForm, devHosts: boolean): ReadonlySet<LinkField> {
  const parsed = OrderingLinkSchema.safeParse(bodyOf(form));
  if (parsed.success) return apiBaseProblem(parsed.data.apiBase, devHosts) === null ? new Set() : new Set(['localApiBase']);
  const out = new Set<LinkField>();
  for (const issue of parsed.error.issues) {
    const [first, second] = issue.path;
    const field = first === 'cardEntries' ? second : first === 'apiBase' ? 'localApiBase' : first;
    const known = LINK_FIELDS.find((f) => f === field);
    if (known !== undefined) out.add(known);
  }
  return out;
}

/** The form says what the Game's link already says (trimmed, as the cloud keeps it). */
export function formSaved(form: LinkForm, link: OrderingLink | null): boolean {
  if (!link) return false;
  const parsed = OrderingLinkSchema.safeParse(bodyOf(form));
  return parsed.success && JSON.stringify(parsed.data) === JSON.stringify(link);
}

/** A price as the projector writes it (apps/stage priceLabel): «15 €», «10,50 €». */
export function euros(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest !== 0 ? `${String(whole)},${String(rest).padStart(2, '0')} €` : `${String(whole)} €`;
}

/** A round by its number, named as every screen names it («Quina 4», «Quina del Desgraciat»). */
const roundName = (plan: GamePlan | null, number: number) => roundTitle(roundAt(plan, number), plan);

/** Where the Game stands for card sales: «En joc: Quina 3», «Entre quines · ve la Quina 4», «La nit s'ha acabat». */
export function momentText(moment: SaleMoment, plan: GamePlan | null): string {
  switch (moment.kind) {
    case 'playing':
      return C.now.playing(roundTitle({ number: moment.round, kind: moment.roundKind }, plan));
    case 'between':
      return plan && !plan.rounds.some((r) => r.number >= moment.comingRound) ? C.now.noneLeft : C.now.between(roundName(plan, moment.comingRound));
    case 'over':
      return C.now.over;
    default:
      return moment satisfies never;
  }
}

export type Tone = 'ok' | 'warn' | 'error' | 'calm';

/** One card entry as the panel shows it. */
export interface EntryView {
  cardType: CardEntryType;
  /** «Cartró normal» (card-types.json). */
  name: string;
  entryId: string | null;
  price: string;
  /** «per a la Quina 4», or null. */
  priceFor: string | null;
  onSale: boolean;
  state: string;
  reason: string | null;
  sync: string;
  syncTone: Tone;
  /** The retry's time, or that it needs a person; null otherwise. */
  syncNext: string | null;
}

/** Each card entry: its window now, and its last sync. */
export function entryViews(status: OrderingStatus, plan: GamePlan | null, types: readonly PrintedCardType[]): EntryView[] {
  return CARD_ENTRY_TYPES.map((cardType) => {
    const sale: SaleWindow | undefined = status.windows?.windows.find((w) => w.cardType === cardType);
    const entry = status.entries.find((e) => e.cardType === cardType);
    const onSale = sale?.availability.kind === 'available';
    return {
      cardType,
      name: cardTypeLabel(cardType, types).name,
      entryId: entry?.entryId ?? null,
      price: sale && sale.priceCents !== null ? euros(sale.priceCents) : C.entry.noPrice,
      priceFor: sale && sale.priceRound !== null ? C.entry.priceFor(roundName(plan, sale.priceRound)) : null,
      onSale,
      state: sale ? (onSale ? C.entry.onSale : stateOff(sale.availability)) : C.entry.noPrice,
      reason: sale?.availability.kind === 'unavailable' ? sale.availability.reason : null,
      ...syncOf(status, entry),
    };
  });
}

/** Off sale: to the players' phones only (the staff still sell it, D496), or to everyone. */
function stateOff(availability: SaleWindow['availability']): string {
  return availability.kind === 'unavailable' && availability.audience === 'customers' ? C.entry.offPhones : C.entry.offSale;
}

function syncOf(status: OrderingStatus, entry: OrderingStatus['entries'][number] | undefined): Pick<EntryView, 'sync' | 'syncTone' | 'syncNext'> {
  if (status.link?.enabled !== true) return { sync: C.entry.off, syncTone: 'calm', syncNext: null };
  const last = entry?.last ?? null;
  if (last && !last.ok) {
    const next = last.transient && status.retry ? C.entry.retryAt(formatClock(status.retry.atMs)) : last.transient ? null : C.entry.needsPerson;
    return { sync: C.entry.failed(formatClock(last.atMs), last.error ?? ''), syncTone: 'error', syncNext: next };
  }
  if (entry?.pending === true || !last) return { sync: C.entry.pending, syncTone: 'warn', syncNext: null };
  return { sync: C.entry.sent(formatClock(last.atMs)), syncTone: 'ok', syncNext: null };
}

/** The status's problems, as sentences. */
export function problemTexts(problems: readonly OrderingProblem[], types: readonly PrintedCardType[]): string[] {
  return problems.map((p) => {
    switch (p.code) {
      case 'noPlan':
        return C.problems.noPlan;
      case 'noSecretKey':
        return C.problems.noSecretKey(SECRET_NAMES[p.environment].secretKey);
      case 'cardTypes':
        return C.problems.cardTypes;
      case 'noPrice':
        return C.problems.noPrice(cardTypeLabel(p.cardType, types).name);
      default:
        return p satisfies never;
    }
  });
}

/** The link's comandes environment as the panel shows it: «Proves» or «Producció», and each of its secrets (never a value). */
export interface EnvironmentView {
  name: string;
  secrets: { name: string; use: string; set: boolean; state: string }[];
}

/** The saved link's environment, or null (no link yet). */
export function environmentView(status: OrderingStatus): EnvironmentView | null {
  const { environment } = status;
  if (!environment) return null;
  return {
    name: C.environment.names[environment.name],
    secrets: SECRET_KINDS.map((kind) => {
      const set = environment.secrets[kind];
      return { name: SECRET_NAMES[environment.name][kind], use: C.environment.uses[kind], set, state: set ? C.environment.set : C.environment.missing };
    }),
  };
}

/** Which comandes event the link names, as comandes says (to tell «Assaig» from the Quina's), or null without a link. */
export function eventText(status: OrderingStatus): { text: string; ok: boolean } | null {
  const event = status.event;
  if (!event) return null;
  if (!event.ok) return { text: C.event.failed(event.error), ok: false };
  if (event.status !== 'open') return { text: event.status === 'draft' ? C.event.draft(event.name) : C.event.closed(event.name), ok: false };
  return event.paused ? { text: C.event.paused(event.name), ok: false } : { text: C.event.ok(event.name), ok: true };
}

export interface EventOption {
  id: string;
  label: string;
}

/** An event as the picker names it: «Quina Musical · 27 de des. 2026 · Esborrany». */
export function eventOptions(choices: Choices | null): EventOption[] {
  if (choices?.events.ok !== true) return [];
  const day = new Intl.DateTimeFormat('ca', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
  const year = new Intl.DateTimeFormat('ca', { year: 'numeric', timeZone: 'Europe/Madrid' });
  const date = (iso: string): string => `${day.format(new Date(iso))} ${year.format(new Date(iso))}`;
  return choices.events.events.map((e) => ({
    id: e.id,
    label: [e.name, e.startsAt === null ? null : date(e.startsAt), C.picker.statuses[e.status] ?? e.status].filter((part) => part !== null).join(' · '),
  }));
}

export interface EntryOption {
  id: string;
  label: string;
  category: string;
  illustration: string | null;
}

/** The menu entries a card can be, «Cartró normal · 15 €», in menu order. */
export function entryOptions(choices: Choices | null): EntryOption[] {
  if (choices?.menu?.ok !== true) return [];
  return choices.menu.entries.map((e) => ({ id: e.id, label: e.priceCents === null ? e.name : `${e.name} · ${euros(e.priceCents)}`, category: e.category, illustration: e.illustration }));
}

const CARD_NAMES: Record<CardEntryType, RegExp> = { normal: /cartr[oó]\s+normal/iu, especial: /cartr[oó]\s+especial/iu };

/** Each card's entry: the chosen one while it's on the menu, else the one named «Cartró normal» / «Cartró especial», else none. */
export function cardEntriesFor(options: readonly EntryOption[], current: Record<CardEntryType, string>): Record<CardEntryType, string> {
  const pick = (type: CardEntryType): string =>
    options.some((o) => o.id === current[type]) ? current[type] : (options.find((o) => CARD_NAMES[type].test(o.label))?.id ?? '');
  return { normal: pick('normal'), especial: pick('especial') };
}
