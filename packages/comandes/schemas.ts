/**
 * comandes's /v1 wire shapes, mirrored from its contract (packages/contract at the commit in contract/source.json;
 * contract/openapi.json is that commit's file) as zod/mini schemas, for the player's bundle. Names follow the
 * contract's components. contract.test.ts holds them to openapi.json: the same fields, the same required ones, the
 * same enum values, and the contract's own examples parse.
 *
 * How responses are read, because /v1 only ever adds things:
 * - **Unknown fields** are accepted and dropped (`z.object` strips them).
 * - **Fields without a value** are left out by comandes ("no nulls"), so they read as absent (`field?: T`).
 * - **An enum comandes may extend** (a status, a payment state, a reason…) reads a value this client doesn't know
 *   as `'unknown'`, and a union member of an unknown kind (an availability, a handover, a payment, a stream event…)
 *   as `{ kind: 'unknown' }` (or `type`, `method`, `code`): a phone shows it neutrally instead of failing. A known
 *   value in a broken shape (`limited` without `remaining`) still fails: that's a broken contract, not a new value.
 *
 * Request bodies (an order, a menu entry's PATCH) are the customer's and the integration's subsets of the contract's
 * inputs, strict: only known values, within the contract's limits, so the mock validates them with the same schemas.
 */
import * as z from 'zod/mini';
import { CUSTOMER_PROOF_PATTERN } from './customer-proof.ts';

// ---------------------------------------------------------------------------------------------------------------
// Reading helpers

/** An enum comandes may extend: a known value as itself, any other string as `'unknown'`. */
function openEnum<const T extends readonly [string, ...string[]]>(values: T) {
  return z.union([z.enum(values), z.pipe(z.string(), z.transform((): 'unknown' => 'unknown'))]);
}

const isUnknown = (known: readonly string[]) => (value: string) => !known.includes(value);

/** The member of a union on `kind` for a kind not in `known`: read as `{ kind: 'unknown' }`. */
function unknownKind(known: readonly string[]) {
  return z.pipe(
    z.object({ kind: z.string().check(z.refine(isUnknown(known))) }),
    z.transform((): { readonly kind: 'unknown' } => ({ kind: 'unknown' })),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Primitives (contract › primitives.ts). Ids are opaque: read as non-empty strings.

const Id = z.string().check(z.minLength(1));
const Text = z.string();
const Url = z.url({ protocol: /^https?$/u });
/** Money: integer euro cents, VAT included; can be negative (an option's price change). */
const Cents = z.int();
const NonNegativeCents = z.int().check(z.gte(0));
const PositiveCents = z.int().check(z.gte(1));
/** A VAT rate as a percentage, e.g. `10`. */
const VatRate = z.number().check(z.gte(0), z.lte(100));
/** A moment, in ISO 8601 UTC. */
const Timestamp = z.iso.datetime();
/** The event log's sequence number: streams send it as the SSE `id`, webhooks in the body. */
const Seq = z.int().check(z.gte(1));
/** Goes up by one on every change; sent back as `If-Match`. */
const Version = z.int().check(z.gte(1));
const Count = z.int().check(z.gte(0));
const Positive = z.int().check(z.gte(1));
/** Short free text a person types: trimmed, not empty. */
const text = (max: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(max));

/** A table id: 5 lowercase Crockford base32 characters, no i, l, o or u (D406), e.g. `k7m2q`. */
export const TABLE_ID_PATTERN = /^[0-9a-hjkmnp-tv-z]{5}$/u;
/** Whether a string (the last part of the `/26/t/<tableId>` link) is a table id. */
export function isTableId(value: string): boolean {
  return TABLE_ID_PATTERN.test(value);
}
const TableId = z.string().check(z.regex(TABLE_ID_PATTERN));

// ---------------------------------------------------------------------------------------------------------------
// Credentials

/** An app's publishable key, sent as `Comandes-Client` on every request. Not secret. */
export type ClientKey = `cpk_${string}`;
/** A customer token: the capability to see and act on one customer's orders at one event. */
export type CustomerToken = `ct_${string}`;
/** A server's secret key (quina's cloud), limited by its API client's scopes. */
export type SecretKey = `csk_${string}`;

/** A token's shape: its prefix and 32 Crockford base32 characters (@comandes/domain › ids.ts). */
export const TOKEN_PATTERN = /^[a-z]{2,3}_[0-9a-hjkmnp-tv-z]{32}$/u;
const CustomerTokenSchema = z.templateLiteral(['ct_', z.string()]).check(z.regex(TOKEN_PATTERN));

export function isCustomerToken(value: string): value is CustomerToken {
  return CustomerTokenSchema.safeParse(value).success;
}

// ---------------------------------------------------------------------------------------------------------------
// Limits (@comandes/domain › pricing.ts, venue.ts; the contract's inputs)

export const LIMITS = {
  linesPerOrder: 50,
  lineQuantity: 99,
  optionsPerLine: 30,
  note: 140,
  customerName: 40,
  place: 80,
  unavailableReason: 40,
  tableLabel: 24,
  /** A menu entry's price label (ADR 0013), after trimming: `MAX_PRICE_LABEL_LENGTH` in @comandes/domain › menu.ts. */
  priceLabel: 40,
} as const;

/** The longest a price label may be, after trimming (comandes's `MAX_PRICE_LABEL_LENGTH`). */
export const MAX_PRICE_LABEL_LENGTH = LIMITS.priceLabel;

// ---------------------------------------------------------------------------------------------------------------
// Enums (@comandes/domain › enums.ts)

export const EVENT_STATUSES = ['draft', 'open', 'closed'] as const;
export const ORDER_STATUSES = ['awaitingPayment', 'placed', 'ready', 'handedOver', 'cancelled', 'expired'] as const;
export const OPEN_ORDER_STATUSES = ['awaitingPayment', 'placed', 'ready'] as const;
export const ORDER_CHANNELS = ['customer', 'member'] as const;
export const HANDOVER_KINDS = ['pickup', 'delivery', 'onTheSpot'] as const;
export const DESTINATION_KINDS = ['table', 'place'] as const;
export const PAYMENT_CHOICES = ['payNow', 'atHandover'] as const;
export const LINE_KINDS = ['menuEntry', 'customAmount'] as const;
/** Who a line given away went to: `prize` and `invitation` are the earlier reasons, still read. */
export const GIVE_AWAY_REASONS = ['member', 'prize', 'invitation', 'other', 'collaborator', 'customer'] as const;
export const LINE_REMOVAL_REASONS = ['idCheckFailed', 'cancelled', 'other'] as const;
export const TICKET_STATUSES = ['preparing', 'ready'] as const;
export const CANCELLATION_KINDS = ['cancelled', 'rejected', 'allLinesRemoved'] as const;
export const CANCELLED_BY = ['customer', 'member', 'system'] as const;
export const PAYMENT_METHODS = ['customerPhone', 'tapToPay', 'externalTerminal', 'cash'] as const;
export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'cancelled'] as const;
export const TAP_TO_PAY_SOURCES = ['memberApp', 'stripeTerminalApp'] as const;
export const REFUND_STATUSES = ['pending', 'succeeded', 'failed'] as const;
export const REFUND_REASONS = [
  'idCheckFailed',
  'orderCancelled',
  'lineRemoved',
  'givenAway',
  'overpaid',
  'mistake',
  'complaint',
  'other',
] as const;
export const REFUND_ROUTES = ['stripe', 'paycomet', 'redsys', 'cashBox', 'externalTerminal'] as const;
/**
 * Who takes a payment on the customer's phone: `stripe` (Stripe.js on the app's own page, `OnlinePayment`), or a bank's
 * page reached through `PaymentRedirect.url`: `paycomet` (ADR 0015) or `redsys` (Banc Sabadell, ADR 0017; card and Bizum
 * there, and Bizum from the app's own page with `RedsysPublic.bizumRequest`).
 */
export const PAYMENT_PROVIDERS = ['stripe', 'paycomet', 'redsys'] as const;
/** What a Bizum request to pay sends the customer to a bank's page for (`BizumRequest` `redirect`). */
export const BIZUM_REDIRECT_REASONS = ['noRequestToPay', 'backup', 'unavailable'] as const;
export const BIZUM_REQUEST_OUTCOMES = ['sent', 'redirect', 'notBizum'] as const;
/** A card kept at Redsys's (`SavedCard.brand`, pay-by-reference): the brands Redsys names. */
export const CARD_BRANDS = ['visa', 'mastercard', 'amex', 'diners', 'jcb', 'unionpay'] as const;
/** What became of a payment with the card kept (`SavedCardPayment`). */
export const SAVED_CARD_PAYMENT_OUTCOMES = ['paid', 'confirm', 'pending', 'refused'] as const;
/** `paymentProviderChanged`: pay with this one instead (always `stripe` today). */
export const PROVIDER_CHANGED_PROVIDERS = ['stripe', 'paycomet'] as const;
/** `switched`: a manager changed the event's provider (read the event again); `unavailable`: the bank's page can't start now. */
export const PROVIDER_CHANGED_REASONS = ['switched', 'unavailable'] as const;
/** What an order owes. Whether money went back is `refunded`, separately. */
export const PAYMENT_STATES = ['nothingDue', 'unpaid', 'partlyPaid', 'paid'] as const;
export const AVAILABILITY_KINDS = ['available', 'soldOut', 'limited', 'unavailable'] as const;
export const SOLD_OUT_CAUSES = ['stock', 'manual'] as const;
/** Whom an `unavailable` entry is off sale to (comandes 18b3e12): `customers` only; absent, everyone. */
export const AVAILABILITY_AUDIENCES = ['customers'] as const;
export const ILLUSTRATION_MEDIA_TYPES = ['image/svg+xml', 'image/png', 'image/webp'] as const;
export const READY_BOARD_CHANGES = ['preparing', 'ready', 'gone'] as const;
/** A category's colour family, matching comandes's theme tokens `--cat-*`. */
export const CATEGORY_TONES = ['drink', 'beer', 'mix', 'food', 'card'] as const;
export const SELECTION_ISSUES = [
  'unknownVariant',
  'unknownOption',
  'duplicateOption',
  'tooFewOptions',
  'tooManyOptions',
  'notesNotAllowed',
  'noteTooLong',
  'badQuantity',
  'negativePrice',
  'customAmountNotAllowed',
  'descriptionRequired',
  'giveAwayNotAllowed',
  'giveAwayNoteRequired',
  'giveAwayCollaboratorRequired',
  'giveAwayCollaboratorUnknown',
  'giveAwayRecipientMismatch',
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number] | 'unknown';
export type OrderStatus = (typeof ORDER_STATUSES)[number] | 'unknown';
export type PaymentState = (typeof PAYMENT_STATES)[number] | 'unknown';
export type PaymentChoice = (typeof PAYMENT_CHOICES)[number];
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export type SelectionIssue = (typeof SELECTION_ISSUES)[number];

// ---------------------------------------------------------------------------------------------------------------
// The event (contract › resources/event.ts)

export const CustomerOrderingSchema = z.object({
  /** While paused, new customer orders get `orderingPaused`; member orders still work. */
  paused: z.boolean(),
  /** What to show while paused, e.g. «La barra està plena, torna-ho a provar en uns minuts». */
  message: z.exactOptional(Text),
});
export type CustomerOrdering = z.infer<typeof CustomerOrderingSchema>;

/** The limits on paying at handover. Orders paid now don't count. Offer paying at handover only within them. */
export const UnpaidOrderLimitsSchema = z.object({
  maxOpenOrders: Count,
  maxTotalCents: NonNegativeCents,
});
export type UnpaidOrderLimits = z.infer<typeof UnpaidOrderLimitsSchema>;

/** comandes's ADR 0018 (b7981dc). */
export const PAY_FIRST_MODES = ['never', 'above', 'always'] as const;
/**
 * Which orders to pay at handover are collected before they're prepared (they start on hold, `Order.hold`): never, those
 * that take what the customer owes past `aboveCents` (`above`; kept with the other modes), or every one (`always`):
 * pay-first.ts `startsOnHold`. A mode this client doesn't know reads as `unknown`: say nothing before ordering; the
 * order's `hold` says it.
 */
export const PayFirstSchema = z.object({ mode: openEnum(PAY_FIRST_MODES), aboveCents: PositiveCents });
export type PayFirst = z.infer<typeof PayFirstSchema>;

/** comandes 21f4993. */
export const ASK_CASH_AMOUNT = ['always', 'afterOrdering', 'never'] as const;
/**
 * Where a customer paying cash at the handover is asked which notes and coins they'll hand over («Amb què pagaràs?»):
 * `always` (before ordering, as they pick «Efectiu», and on the order's page until it's paid), `afterOrdering` (only on
 * the order's page) or `never`. A hint: the API takes `cashCents` whatever it says. A value this client doesn't know
 * reads as `unknown` (the player treats it as `always`).
 */
export const AskCashAmountSchema = openEnum(ASK_CASH_AMOUNT);
export type AskCashAmount = z.infer<typeof AskCashAmountSchema>;

/** Who sells, at every event (the organization): shown before paying, as consumer law asks. */
export const OrganizationSchema = z.object({
  name: Text,
  /** The NIF. */
  taxId: Text,
  address: Text,
  email: Text,
  phone: z.exactOptional(Text),
  privacyUrl: z.exactOptional(Url),
  legalUrl: z.exactOptional(Url),
});
export type Organization = z.infer<typeof OrganizationSchema>;

/** Texts the customer apps must show, in Catalan. */
export const EventNoticesSchema = z.object({
  /** The 18+ notice, on entries with alcohol and on the event home. */
  ageRestriction: Text,
  /** At checkout: there is no right of withdrawal. */
  noWithdrawal: Text,
  /** On order confirmations (comandes's ADR 0008). */
  notAnInvoice: Text,
});

export const StripePublicSchema = z.object({
  /** Load Stripe.js with this key. A test-mode environment hands out the test key. */
  publishableKey: z.string().check(z.regex(/^pk_(?:live|test)_\w+$/u)),
  livemode: z.boolean(),
  /** The capture method of every online PaymentIntent: pass it to Elements' `captureMethod` in the deferred-intent
   *  flow, or `confirmPayment` refuses the intent. */
  captureMethod: z.literal('automatic_async'),
  /** Pass to Elements as `paymentMethodConfiguration`; the PaymentIntent uses the same configuration (card, Apple Pay
   *  and Google Pay only). */
  paymentMethodConfiguration: z.string().check(z.regex(/^pmc_[A-Za-z0-9]+$/u)),
});

/**
 * Present while the event's customers pay on PAYCOMET's page (ADR 0015): «Pagar ara» places the order with
 * `paymentProvider: 'paycomet'` and sends the customer to `redirect.url`.
 */
export const PaycometPublicSchema = z.object({
  /** False on a test terminal: no real money moves. */
  livemode: z.boolean(),
});
export type PaycometPublic = z.infer<typeof PaycometPublicSchema>;

/**
 * Present while the event's customers pay on Redsys (Banc Sabadell, ADR 0017): «Pagar ara» places the order with
 * `paymentProvider: 'redsys'`, then either sends the customer to `redirect.url` (card, and Bizum, on Redsys's page) or,
 * with `bizumRequest`, asks for Bizum from the app's own page (`requestBizumPayment`).
 */
export const RedsysPublicSchema = z.object({
  /** False on a test terminal: no real money moves. */
  livemode: z.boolean(),
  /**
   * Whether customers can pay with Bizum from the app's own page (Redsys's «request to pay»). Optional in the contract;
   * absent reads as `false` (Bizum only on Redsys's page).
   */
  bizumRequest: z._default(z.boolean(), false),
  /**
   * Whether customers can keep their card at Redsys's for later payments (pay-by-reference, comandes 18 Dec): offer
   * «Recorda-la per a la propera» (`saveCard`) and paying with the card kept (`paySavedCard`) only then. Optional in
   * the contract. If absent, the player does not offer saved cards.
   */
  savedCards: z._default(z.boolean(), false),
  /**
   * Whether customers can type their card on the app's own page, in Redsys's frame (inSite, comandes ADR 0021):
   * `createCardForm`, then `payCardForm`. Absent (a comandes not yet on it, or switched off) reads as `false`: the card
   * is typed on Redsys's page.
   */
  cardForm: z._default(z.boolean(), false),
});
export type RedsysPublic = z.infer<typeof RedsysPublicSchema>;

/** `GET /events/{eventId}`: an event's public info, for customer apps. */
export const PublicEventSchema = z.object({
  id: Id,
  slug: Text,
  name: Text,
  status: openEnum(EVENT_STATUSES),
  startsAt: z.exactOptional(Timestamp),
  endsAt: z.exactOptional(Timestamp),
  timeZone: z.literal('Europe/Madrid'),
  currency: z.literal('eur'),
  defaultVatRate: VatRate,
  customerOrdering: CustomerOrderingSchema,
  /** Since 17 Dec 2026 only a high ceiling: customers may order anything to pay at handover. */
  unpaidOrderLimits: UnpaidOrderLimitsSchema,
  /** Whether an order to pay at handover waits to be paid before it's prepared. Absent: never (an older comandes). */
  payFirst: z.exactOptional(PayFirstSchema),
  askCashAmount: z.exactOptional(AskCashAmountSchema),
  /** Always there on an open event. */
  seller: z.exactOptional(OrganizationSchema),
  notices: EventNoticesSchema,
  /**
   * Present while Stripe is set up: pay with Stripe.js when `paycomet` and `redsys` are absent, and as the fallback after
   * `paymentProviderChanged`. With none of the three, offer only paying at handover.
   */
  stripe: z.exactOptional(StripePublicSchema),
  /** Present while customers pay on PAYCOMET's page. Comes and goes with `event.updated`: read it at each «Pagar ara». */
  paycomet: z.exactOptional(PaycometPublicSchema),
  /** Present while customers pay on Redsys; never with `paycomet`. Comes and goes with `event.updated`. */
  redsys: z.exactOptional(RedsysPublicSchema),
  /** comandes's own Web Push (its customer app); quina's player gets its pushes from quina's cloud. */
  webPush: z.exactOptional(z.object({ vapidPublicKey: Text })),
  /** The event log position when this was read. */
  seq: z.exactOptional(Seq),
});
export type PublicEvent = z.infer<typeof PublicEventSchema>;

// ---------------------------------------------------------------------------------------------------------------
// The menu (contract › resources/menu.ts)

/** A drawing: a sticker with a white rim, the same file in light and dark themes. */
export const IllustrationSchema = z.object({ url: Url, mediaType: openEnum(ILLUSTRATION_MEDIA_TYPES) });
export type Illustration = z.infer<typeof IllustrationSchema>;

/**
 * Whether an entry can be ordered now. `soldOut` shows as «Esgotat»; `unavailable` means not on sale right now (a
 * card type during its own round, D403) and never shows as «Esgotat»; `unknown` is a kind this client doesn't know,
 * which isn't offered. An `unavailable` with `audience: 'customers'` is off sale to customers only (members still
 * sell it, D496): a phone, being a customer, reads it as unavailable all the same.
 */
export const AvailabilitySchema = z.union([
  z.object({ kind: z.literal('available') }),
  z.object({ kind: z.literal('soldOut'), cause: openEnum(SOLD_OUT_CAUSES) }),
  z.object({ kind: z.literal('limited'), remaining: Positive }),
  z.object({
    kind: z.literal('unavailable'),
    reason: z.exactOptional(Text),
    audience: z.exactOptional(openEnum(AVAILABILITY_AUDIENCES)),
  }),
  unknownKind(AVAILABILITY_KINDS),
]);
export type Availability = z.infer<typeof AvailabilitySchema>;

/**
 * A variant's or an option's stock item (comandes d31d68b): one physical thing counted for the event, such as the
 * Nestea cans, sold as Refresc · Nestea and as a Combinat's mixer, both taking from one count. Each one ordered takes
 * `quantity` units. The phone reads `soldOut` and `remaining` beside it; the link only says which counts are shared.
 */
export const StockLinkSchema = z.object({ stockItemId: Id, quantity: Positive });
export type StockLink = z.infer<typeof StockLinkSchema>;

/**
 * What one of a pick is called on orders, in singular and plural (comandes ADR 0011): «Estrella» / «Estrelles». The
 * keys are CLDR's plural categories (Catalan counts of 1 to 99 use only these two). `other` equal to `one`: no plural
 * of its own («2 × Patates xips»). line-name.ts resolves and writes it.
 */
export const LineNameSchema = z.object({ one: Text, other: Text });
export type LineName = z.infer<typeof LineNameSchema>;

/** One priced form of the product. A product with a single variant doesn't show it. */
export const MenuVariantSchema = z.object({
  id: Id,
  name: Text,
  priceCents: NonNegativeCents,
  illustration: z.exactOptional(IllustrationSchema),
  /** What a pick it names is called on orders (absent: a more general level names it). */
  lineName: z.exactOptional(LineNameSchema),
  stockLink: z.exactOptional(StockLinkSchema),
  /** Its stock item ran out («Esgotat»): ordering it fails with `soldOut`. Absent: on sale. */
  soldOut: z.exactOptional(z.boolean()),
  /** How many more can be ordered, sent only once 5 or fewer are left («Queden N»). */
  remaining: z.exactOptional(Count),
  /**
   * `false`: members only (comandes e7d768c, ADR 0019); customers never read it, and quina's cloud only reads the card
   * entries. Absent: customers see it.
   */
  customerVisible: z.exactOptional(z.boolean()),
});
export type MenuVariant = z.infer<typeof MenuVariantSchema>;

export const MenuOptionSchema = z.object({
  id: Id,
  name: Text,
  /** Added to the variant's price when picked; can be negative. */
  priceDeltaCents: Cents,
  /** Sold out by hand, or its stock item ran out: «Esgotat» either way. */
  soldOut: z.boolean(),
  /** Why, when sold out: `manual` (by hand) or `stock` (a cancelled order can bring it back). */
  soldOutCause: z.exactOptional(openEnum(SOLD_OUT_CAUSES)),
  illustration: z.exactOptional(IllustrationSchema),
  /** What a pick with it is called on orders («Estrella» for Birra · Estrella). */
  lineName: z.exactOptional(LineNameSchema),
  stockLink: z.exactOptional(StockLinkSchema),
  /**
   * `false`: members only (comandes e7d768c, ADR 0019); customers never read it, and quina's cloud only reads the card
   * entries. Absent: customers see it.
   */
  customerVisible: z.exactOptional(z.boolean()),
  /** How many more can be ordered, sent only once 5 or fewer are left («Queden N»). */
  remaining: z.exactOptional(Count),
});
export type MenuOption = z.infer<typeof MenuOptionSchema>;

/** A choice offered with the product, such as «Amb què?», with a minimum and (absent: no limit) a maximum. */
export const MenuOptionGroupSchema = z.object({
  id: Id,
  name: Text,
  min: Count,
  max: z.exactOptional(Positive),
  options: z.array(MenuOptionSchema),
});
export type MenuOptionGroup = z.infer<typeof MenuOptionGroupSchema>;

/** An illustration for a specific pick, e.g. Combinat · Ginebra + Tònica, and its line name («Gintònic» / «Gintònics»). */
export const MenuCombinationSchema = z.object({
  id: Id,
  variantId: z.exactOptional(Id),
  optionIds: z.array(Id),
  illustration: IllustrationSchema,
  /** What the pick is called on orders; its `one` labels the suggestion. */
  lineName: z.exactOptional(LineNameSchema),
});
export type MenuCombination = z.infer<typeof MenuCombinationSchema>;

/**
 * A whole pick offered in one tap («Gintònic»): every option in it on sale, every group's min and max met. `variantId`
 * only for an entry with several variants. Advisory: orders never refer to it, only to what it picks.
 */
export const MenuSuggestionSchema = z.object({
  variantId: z.exactOptional(Id),
  optionIds: z.array(Id),
  label: Text,
  /** What `resolveIllustration` shows for this pick (absent: the placeholder). */
  illustration: z.exactOptional(IllustrationSchema),
});
export type MenuSuggestion = z.infer<typeof MenuSuggestionSchema>;

/** A product as offered on this event's menu, with its prices here. */
export const MenuEntrySchema = z.object({
  id: Id,
  productId: Id,
  categoryId: Id,
  stationId: Id,
  name: Text,
  description: z.exactOptional(Text),
  /** Show the 18+ notice; a member asks for ID at handover. */
  alcohol: z.boolean(),
  vatRate: VatRate,
  allowNotes: z.boolean(),
  customerVisible: z.boolean(),
  sortOrder: z.int(),
  availability: AvailabilitySchema,
  variants: z.array(MenuVariantSchema).check(z.minLength(1)),
  optionGroups: z.array(MenuOptionGroupSchema),
  combinations: z.array(MenuCombinationSchema),
  /** Up to 4 quick picks, best first (the night's most ordered, then the catalog's combinations). */
  suggestions: z.exactOptional(z.array(MenuSuggestionSchema)),
  illustration: z.exactOptional(IllustrationSchema),
  /** What one of it is called when nothing more specific names the pick. Absent: the product's name, no plural. */
  lineName: z.exactOptional(LineNameSchema),
  /**
   * Why it costs this now (ADR 0013): «Des de la Quina 3», set with the prices (quina's cloud, for the cards). Shown as
   * is next to the name. Absent: no label.
   */
  priceLabel: z.exactOptional(Text),
  /** The product's own colour family, else its category's. quina doesn't colour by tone: read, not used. */
  tone: z.exactOptional(openEnum(CATEGORY_TONES)),
  updatedAt: Timestamp,
});
export type MenuEntry = z.infer<typeof MenuEntrySchema>;

export const CategorySchema = z.object({
  id: Id,
  name: Text,
  sortOrder: z.int(),
  tone: z.exactOptional(openEnum(CATEGORY_TONES)),
  /** A token icon (comandes's design/icons): a stroke drawn in `currentColor`. */
  icon: z.exactOptional(IllustrationSchema),
});
export type Category = z.infer<typeof CategorySchema>;

/** `GET /events/{eventId}/menu`: categories and entries, both in their display order. */
export const MenuSchema = z.object({
  categories: z.array(CategorySchema),
  entries: z.array(MenuEntrySchema),
  seq: z.exactOptional(Seq),
});
export type Menu = z.infer<typeof MenuSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Tables (contract › resources/venue.ts)

export const TableSummarySchema = z.object({
  id: Id,
  /** Short and unique within the event: a number, a word or an emoji. Labels change; ids never do. */
  label: Text,
  areaId: z.exactOptional(Id),
});
export type TableSummary = z.infer<typeof TableSummarySchema>;

export const AreaSummarySchema = z.object({ id: Id, label: Text });
export type AreaSummary = z.infer<typeof AreaSummarySchema>;

/** A table's shape on the venue map; a shape this client doesn't know reads as `'unknown'` (drawn as a rectangle). */
export const TABLE_SHAPES = ['round', 'rect'] as const;

/** A coordinate on the venue map, in map units: from its top-left corner (0, 0), x to the right and y down. */
const MapCoordinate = z.number();
/** A size on the venue map, in map units. */
const MapSize = z.number().check(z.gt(0));

/** Where a table is drawn: `x`, `y` is its centre, and it turns about its centre by `rotation` (degrees, clockwise). */
export const TableGeometrySchema = z.object({
  id: Id,
  shape: openEnum(TABLE_SHAPES),
  x: MapCoordinate,
  y: MapCoordinate,
  width: MapSize,
  height: MapSize,
  rotation: z.number(),
});
export type TableGeometry = z.infer<typeof TableGeometrySchema>;

/**
 * A named point that helps people find their way (the bar, the stage, the prizes); never a destination. Without a size
 * `x`, `y` is the point it marks; with `width` and `height` (both or neither) it is a band, and `x`, `y` its centre.
 * `icon` is free text: `landmarkIcon` (venue.ts) says which icon it shows.
 */
export const LandmarkSchema = z.object({
  id: Id,
  label: Text,
  x: MapCoordinate,
  y: MapCoordinate,
  icon: z.exactOptional(Text),
  width: z.exactOptional(MapSize),
  height: z.exactOptional(MapSize),
});
export type Landmark = z.infer<typeof LandmarkSchema>;

/** A named part of the venue map («Carpa»): a rectangle from its top-left corner `x`, `y`. Never turned. */
export const AreaSchema = z.object({ id: Id, label: Text, x: MapCoordinate, y: MapCoordinate, width: MapSize, height: MapSize });
export type Area = z.infer<typeof AreaSchema>;

/**
 * The venue map's geometry, as the public table list carries it: its size, each table's shape and place (its label is
 * the list's), the landmarks and the areas' rectangles, all in map units.
 */
export const VenueMapGeometrySchema = z.object({
  width: MapSize,
  height: MapSize,
  tables: z.array(TableGeometrySchema),
  landmarks: z.array(LandmarkSchema),
  areas: z.array(AreaSchema),
});
export type VenueMapGeometry = z.infer<typeof VenueMapGeometrySchema>;

/**
 * `GET /events/{eventId}/tables`: the event's tables and areas, sorted by label, and the venue map to draw them on.
 * `version` is the venue map's (1 before any map), and `map` is where each table, landmark and area is (a venue with no
 * map has no tables on it, and the picker shows its empty state).
 */
export const TablesSchema = z.object({
  tables: z.array(TableSummarySchema),
  areas: z.array(AreaSummarySchema),
  version: Version,
  map: VenueMapGeometrySchema,
});
export type Tables = z.infer<typeof TablesSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Customers

/**
 * A customer proof (customer-proof.ts): proves to quina's cloud which customer a phone is, without its token. It never
 * expires, and it changes when comandes rotates quina's `cpr_` key.
 */
const CustomerProofSchema = z.string().check(z.regex(CUSTOMER_PROOF_PATTERN));

/**
 * A new customer. Keep the token on the phone: it's the only way back to these orders. Send `customerId` and
 * `customerProof`, never the token, to quina's own cloud.
 */
export const IssuedCustomerSchema = z.object({ customerId: Id, token: CustomerTokenSchema, customerProof: CustomerProofSchema });
export type IssuedCustomer = z.infer<typeof IssuedCustomerSchema>;

/** `GET …/customers/me`: who a token's customer is, with the proof for quina's cloud (a phone that lost it). */
export const CustomerIdentitySchema = z.object({ customerId: Id, customerProof: CustomerProofSchema });
export type CustomerIdentity = z.infer<typeof CustomerIdentitySchema>;

// ---------------------------------------------------------------------------------------------------------------
// Orders (contract › resources/order.ts, payment.ts)

export const DeliveryDestinationSchema = z.union([
  /** `tableLabel`: the table's label when the order was placed. */
  z.object({ kind: z.literal('table'), tableId: Id, tableLabel: Text }),
  /** Where the customer said they are. */
  z.object({ kind: z.literal('place'), place: Text }),
  unknownKind(DESTINATION_KINDS),
]);
export type DeliveryDestination = z.infer<typeof DeliveryDestinationSchema>;

/** The member who brought a pickup to the customer instead (`POST …/bring`, comandes ADR 0014), and when. */
export const FromPickupSchema = z.object({ memberId: Id, at: Timestamp });
export type FromPickup = z.infer<typeof FromPickupSchema>;

/**
 * How the customer gets the order: pickup at the bar once ready (with where they'll be, if they said: a member brings
 * it there if they don't come, ADR 0014), delivery by a member (`fromPickup` when it was a pickup brought instead), or
 * on the spot (members).
 */
export const HandoverSchema = z.union([
  z.object({ kind: z.literal('pickup'), destination: z.exactOptional(DeliveryDestinationSchema) }),
  z.object({
    kind: z.literal('delivery'),
    destination: DeliveryDestinationSchema,
    fromPickup: z.exactOptional(FromPickupSchema),
  }),
  z.object({ kind: z.literal('onTheSpot') }),
  unknownKind(HANDOVER_KINDS),
]);
export type Handover = z.infer<typeof HandoverSchema>;

/** The line is handed over for free (not a payment). */
export const GiveAwaySchema = z.object({
  reason: openEnum(GIVE_AWAY_REASONS),
  note: z.exactOptional(Text),
  /** With `collaborator`: one of the event's collaborators, and their name when it was given. */
  collaboratorId: z.exactOptional(Id),
  collaboratorName: z.exactOptional(Text),
  /** With `member`: whose own drink it was. */
  recipientMemberId: z.exactOptional(Id),
  /** Who gave it away. */
  memberId: Id,
  at: Timestamp,
});

/** The line was removed: it counts for nothing and gave its stock back. */
export const LineRemovalSchema = z.object({
  reason: openEnum(LINE_REMOVAL_REASONS),
  note: z.exactOptional(Text),
  memberId: Id,
  at: Timestamp,
});

export const PickedOptionSchema = z.object({
  optionId: Id,
  optionGroupId: Id,
  name: Text,
  priceDeltaCents: Cents,
});
export type PickedOption = z.infer<typeof PickedOptionSchema>;

/**
 * The line is in the customer's hands (ADR 0010: an order is handed over in parts, a member hands over exactly what
 * they carry). Lines of an order handed over whole before parts existed don't have it: a `handedOver` order's lines
 * are all handed over.
 */
export const LineHandoverSchema = z.object({
  /** Who handed it over, when known. */
  memberId: z.exactOptional(Id),
  /** On which device. */
  deviceId: z.exactOptional(Id),
  at: Timestamp,
});
export type LineHandover = z.infer<typeof LineHandoverSchema>;

/**
 * "I'm taking these" (comandes ADR 0012): a member is bringing these ready lines of a delivery (the customer's «De
 * camí»), since `at`.
 */
export const TakenSchema = z.object({ memberId: Id, at: Timestamp });
export type Taken = z.infer<typeof TakenSchema>;

const lineMarks = {
  id: Id,
  giveAway: z.exactOptional(GiveAwaySchema),
  removed: z.exactOptional(LineRemovalSchema),
  /** When its station marked it ready. A custom amount is always ready: nobody prepares it. */
  readyAt: z.exactOptional(Timestamp),
  handedOver: z.exactOptional(LineHandoverSchema),
  /**
   * The member bringing it («De camí», ADR 0012), on a ready line only: what left the bar. A line handed over keeps it
   * as who brought it, so read `lineStage` (order-stage.ts), never this alone.
   */
  taken: z.exactOptional(TakenSchema),
};

/** A menu entry as it was when the order was placed. Later menu changes never alter it. */
export const MenuEntryLineSchema = z.object({
  ...lineMarks,
  kind: z.literal('menuEntry'),
  menuEntryId: Id,
  productId: Id,
  productName: Text,
  variantId: Id,
  /** Only when the product has several variants. */
  variantName: z.exactOptional(Text),
  options: z.array(PickedOptionSchema),
  /**
   * What one of it is called, kept from placing (ADR 0011): «Estrella», «2 Estrelles» (`countedLineName`). comandes
   * gives lines placed before line names the product's name. Required in the contract, read as optional here (see
   * DIFFERENCES): a comandes from before 6aebd48 leaves it out, and `orderLineName` falls back to the product's name.
   */
  lineName: z.exactOptional(LineNameSchema),
  /** The variant and options the line name doesn't say, in the menu's order: «Fanta Taronja». Optional as `lineName`. */
  otherPicks: z.exactOptional(z.array(Text)),
  unitPriceCents: NonNegativeCents,
  /** The entry's price label when it was placed (ADR 0013): «Des de la Quina 3». */
  priceLabel: z.exactOptional(Text),
  quantity: z.int().check(z.gte(1), z.lte(LIMITS.lineQuantity)),
  totalCents: NonNegativeCents,
  vatRate: VatRate,
  alcohol: z.boolean(),
  stationId: Id,
  note: z.exactOptional(Text),
  /** The illustration it showed when ordered. */
  illustration: z.exactOptional(IllustrationSchema),
});
export type MenuEntryLine = z.infer<typeof MenuEntryLineSchema>;

/** A charge for an amount a member typed in. */
export const CustomAmountLineSchema = z.object({
  ...lineMarks,
  kind: z.literal('customAmount'),
  description: Text,
  unitPriceCents: PositiveCents,
  quantity: z.literal(1),
  totalCents: PositiveCents,
  vatRate: VatRate,
  alcohol: z.literal(false),
});

export const OrderLineSchema = z.union([MenuEntryLineSchema, CustomAmountLineSchema, unknownKind(LINE_KINDS)]);
export type OrderLine = z.infer<typeof OrderLineSchema>;

/**
 * The order's lines for one station still to hand over. A part handed over leaves it, and a ticket with nothing left
 * goes. The order is ready when all its tickets are. Each line says whether it's ready (`readyAt`).
 */
export const StationTicketSchema = z.object({
  stationId: Id,
  /** `ready` once every line it holds is ready. */
  status: openEnum(TICKET_STATUSES),
  readyAt: z.exactOptional(Timestamp),
  /** The lines this station prepares that aren't handed over yet, ready or not. */
  lineIds: z.array(Id),
});

export const CancellationSchema = z.object({
  /** `rejected`: cancelled by the bar, with a reason. */
  kind: openEnum(CANCELLATION_KINDS),
  by: openEnum(CANCELLED_BY),
  /** Shown to the customer. */
  reason: z.exactOptional(Text),
  memberId: z.exactOptional(Id),
});
export type Cancellation = z.infer<typeof CancellationSchema>;

const takenBy = z.object({ memberId: Id, deviceId: Id });

const paymentBase = {
  id: Id,
  orderId: Id,
  amountCents: PositiveCents,
  status: openEnum(PAYMENT_STATUSES),
  createdAt: Timestamp,
  succeededAt: z.exactOptional(Timestamp),
  failureReason: z.exactOptional(Text),
};

/** Money received for an order by one method. An order can have several. */
export const PaymentSchema = z.union([
  z.object({
    ...paymentBase,
    method: z.literal('customerPhone'),
    /** Who took it. Absent means `stripe`. */
    provider: z.exactOptional(openEnum(PAYMENT_PROVIDERS)),
    stripePaymentIntentId: z.exactOptional(Text),
    /** PAYCOMET's reference, to find it in PAYCOMET's panel. */
    paycometOrder: z.exactOptional(Text),
    /** Redsys's order number (`Ds_Merchant_Order`, up to 12 characters), to find it in Redsys's admin module. */
    redsysOrder: z.exactOptional(Text),
    /**
     * `true`: a Bizum request to pay sent to the customer's mobile (`requestBizumPayment`). While it's `pending` the
     * customer approves it in their bank's app; Bizum waits `BIZUM_REQUEST_TTL_MS` (4 minutes) from `createdAt`.
     */
    bizumRequest: z.exactOptional(z.boolean()),
    /**
     * `true`: Redsys was asked to charge a card for it (typed or kept) and nobody knows yet (comandes ADR 0021). Every
     * other phone payment for the order gets `conflict` meanwhile. It's settled in a minute and a half, 5 at most; the
     * stream doesn't carry one that fails, so read the order again. Absent: a comandes not yet on it, or settled.
     */
    confirming: z.exactOptional(z.boolean()),
  }),
  z.object({
    ...paymentBase,
    method: z.literal('tapToPay'),
    source: openEnum(TAP_TO_PAY_SOURCES),
    stripePaymentIntentId: Text,
    takenBy: z.exactOptional(takenBy),
  }),
  z.object({ ...paymentBase, method: z.literal('externalTerminal'), takenBy }),
  z.object({
    ...paymentBase,
    method: z.literal('cash'),
    tenderedCents: PositiveCents,
    changeCents: NonNegativeCents,
    cashBoxId: Id,
    takenBy,
  }),
  z.pipe(
    z.object({ ...paymentBase, method: z.string().check(z.refine(isUnknown(PAYMENT_METHODS))) }),
    z.transform((payment) => ({ ...payment, method: 'unknown' as const })),
  ),
]);
export type Payment = z.infer<typeof PaymentSchema>;

/** Money returned for some or all of an order, by the method it was paid with. */
export const RefundSchema = z.object({
  id: Id,
  orderId: Id,
  paymentId: Id,
  method: openEnum(PAYMENT_METHODS),
  route: openEnum(REFUND_ROUTES),
  amountCents: PositiveCents,
  status: openEnum(REFUND_STATUSES),
  lineIds: z.array(Id),
  reason: openEnum(REFUND_REASONS),
  note: z.exactOptional(Text),
  memberId: z.exactOptional(Id),
  approverId: z.exactOptional(Id),
  stripeRefundId: z.exactOptional(Text),
  cashBoxId: z.exactOptional(Id),
  createdAt: Timestamp,
  succeededAt: z.exactOptional(Timestamp),
});
export type Refund = z.infer<typeof RefundSchema>;

export const VatBreakdownRowSchema = z.object({
  vatRate: VatRate,
  grossCents: NonNegativeCents,
  baseCents: NonNegativeCents,
  vatCents: NonNegativeCents,
});

export const OrderMoneySchema = z.object({
  /** Every line still on the order, give-aways included. */
  itemsCents: NonNegativeCents,
  giveAwayCents: NonNegativeCents,
  /** What the order costs: less give-aways, removed lines and refunds. 0 once cancelled or expired. */
  dueCents: NonNegativeCents,
  /** Succeeded payments minus succeeded refunds. */
  paidCents: NonNegativeCents,
  /** What is still to pay. */
  balanceCents: NonNegativeCents,
  refundedCents: NonNegativeCents,
  /** Payments in progress. */
  pendingCents: NonNegativeCents,
  /** The VAT in what is due, per rate. */
  vat: z.array(VatBreakdownRowSchema),
});
export type OrderMoney = z.infer<typeof OrderMoneySchema>;

/** comandes's ADR 0018 (b7981dc). */
export const HANDOVER_PAYMENT_METHODS = ['card', 'cash'] as const;
/**
 * How the customer means to pay when it's handed over, so whoever brings it comes prepared: by card, or in cash
 * (`cashCents`: what they'll pay with, for the change). Optional everywhere; a method this client doesn't know reads
 * as `unknown`.
 */
export const HandoverPaymentSchema = z.union([
  z.object({ method: z.literal('card') }),
  z.object({ method: z.literal('cash'), cashCents: z.exactOptional(PositiveCents) }),
  z.pipe(
    z.object({ method: z.string().check(z.refine(isUnknown(HANDOVER_PAYMENT_METHODS))) }),
    z.transform((): { readonly method: 'unknown' } => ({ method: 'unknown' })),
  ),
]);
export type HandoverPayment = z.infer<typeof HandoverPaymentSchema>;

/**
 * A `placed` order that still owes and has something to prepare, which nobody prepares until it's paid or a member lets
 * it through. It keeps its number and its stock, and never expires by itself. `memberId`: a member held it (absent: the
 * event's `payFirst` did, as it was placed); the customer is never told who or why. The members' `collector` and
 * `remindedAt` aren't read.
 */
export const OrderHoldSchema = z.object({ at: Timestamp, memberId: z.exactOptional(Id) });
export type OrderHold = z.infer<typeof OrderHoldSchema>;

/**
 * One order, as its customer (or quina's cloud, with the secret key) reads it. Payment progress (`paymentState`,
 * `refunded`) is separate from the order's progress (`status`). The members-only `history` isn't read.
 *
 * It can be handed over in parts (comandes ADR 0010): each line says when it's ready (`readyAt`) and handed over
 * (`handedOver`), and the order stays `placed` or `ready`, keeping its number, until every line is. So `placed` can
 * have lines ready or handed over already; apps/player/ordering/logic/line-progress.ts reads where each line is.
 */
export const OrderSchema = z.object({
  id: Id,
  eventId: Id,
  /** The number to call out (1–99, then reused). Absent while awaiting payment, and on the spot. */
  number: z.exactOptional(Positive),
  status: openEnum(ORDER_STATUSES),
  channel: openEnum(ORDER_CHANNELS),
  apiClientId: z.exactOptional(Id),
  customerId: z.exactOptional(Id),
  /** The name to call out. */
  customerName: z.exactOptional(Text),
  placedBy: z.exactOptional(z.object({ memberId: Id, deviceId: Id })),
  handover: HandoverSchema,
  /** Customer orders only. */
  paymentChoice: z.exactOptional(openEnum(PAYMENT_CHOICES)),
  /** With `atHandover`: how they mean to pay, if they said so. */
  handoverPayment: z.exactOptional(HandoverPaymentSchema),
  /** Held: nobody prepares it until it's paid or let through. Goes by itself then. */
  hold: z.exactOptional(OrderHoldSchema),
  /**
   * When its last hold ended and its stations got it (comandes 4e997f2: every payment records it; only a member's undo
   * within a minute leaves none). With the order paid, «Pagada» was a step of its own (logic: `paidFirst`).
   */
  releasedAt: z.exactOptional(Timestamp),
  lines: z.array(OrderLineSchema).check(z.minLength(1)),
  tickets: z.array(StationTicketSchema),
  /** The latest line `taken` among the lines still to hand over (ADR 0012). Each line has its own: read those. */
  taken: z.exactOptional(TakenSchema),
  cancellation: z.exactOptional(CancellationSchema),
  paymentState: openEnum(PAYMENT_STATES),
  /** Whether any money went back (or is going back). */
  refunded: z.boolean(),
  money: OrderMoneySchema,
  payments: z.array(PaymentSchema),
  refunds: z.array(RefundSchema),
  createdAt: Timestamp,
  placedAt: z.exactOptional(Timestamp),
  /** When everything still to hand over became ready. */
  readyAt: z.exactOptional(Timestamp),
  /** When its last part was handed over. Each line has its own `handedOver`. */
  handedOverAt: z.exactOptional(Timestamp),
  closedAt: z.exactOptional(Timestamp),
  /** While awaiting payment: when it expires and gives its stock back. */
  expiresAt: z.exactOptional(Timestamp),
  /** Closed as handed over by the event's closing. */
  autoClosed: z.boolean(),
  updatedAt: Timestamp,
  /** The event log entry of its last change. */
  seq: Seq,
  version: Version,
});
export type Order = z.infer<typeof OrderSchema>;

/** A page of orders (`GET /events/{eventId}/orders`). `nextCursor` is absent on the last page. */
export const OrderPageSchema = z.object({
  items: z.array(OrderSchema),
  nextCursor: z.exactOptional(Text),
});
export type OrderPage = z.infer<typeof OrderPageSchema>;

/**
 * For Stripe.js: a PaymentIntent for what the order still owes, in the fixed shape of the deferred-intent flow
 * (this amount in EUR, automatic payment methods, automatic capture, no `setup_future_usage`).
 */
export const OnlinePaymentSchema = z.object({
  paymentId: Id,
  /** The PaymentIntent's client secret, for `stripe.confirmPayment`. */
  clientSecret: z.string().check(z.minLength(1)),
  amountCents: PositiveCents,
  currency: z.literal('eur'),
});
export type OnlinePayment = z.infer<typeof OnlinePaymentSchema>;

/**
 * A payment on the bank's page (PAYCOMET or Redsys) for what the order still owes: send the customer to `url` in the
 * same tab (`location.assign`). They come back to `returnUrl` with `payment=ok` or `payment=ko` and `orderId` added to
 * its query. `ok` only says they finished there: the order is paid when its payment succeeds (`paymentState` `paid` on
 * the customer's stream); show «Confirmant el pagament…» until then. With `ko`, offer another try
 * (`createPaymentRedirect`).
 */
export const PaymentRedirectSchema = z.object({
  /** `paycomet` or `redsys`. */
  provider: openEnum(PAYMENT_PROVIDERS),
  paymentId: Id,
  /** The bank's page (for Redsys, comandes's own page, which posts the signed form to Redsys's at once). */
  url: Url,
  amountCents: PositiveCents,
  currency: z.literal('eur'),
  /** After this the page may refuse to pay: ask for another (`createPaymentRedirect`). */
  expiresAt: Timestamp,
});
export type PaymentRedirect = z.infer<typeof PaymentRedirectSchema>;

/** `POST /events/{eventId}/orders` (201). */
export const OrderCreatedSchema = z.object({
  order: OrderSchema,
  /** When this order created the customer: keep its token. */
  customer: z.exactOptional(IssuedCustomerSchema),
  /** With `payNow` on Stripe: confirm it with Stripe.js. */
  payment: z.exactOptional(OnlinePaymentSchema),
  /** With `payNow` on a bank's page (`paymentProvider` `paycomet` or `redsys`): send the customer to `redirect.url`. */
  redirect: z.exactOptional(PaymentRedirectSchema),
});
export type OrderCreated = z.infer<typeof OrderCreatedSchema>;

/** What webhooks carry about an order: never the customer token, never personal data. */
export const OrderSummarySchema = z.object({
  id: Id,
  number: z.exactOptional(Positive),
  status: openEnum(ORDER_STATUSES),
  channel: openEnum(ORDER_CHANNELS),
  /** Which customer placed it, so a receiver can notify the right phone. */
  customerId: z.exactOptional(Id),
  apiClientId: z.exactOptional(Id),
  handover: HandoverSchema,
  paymentState: openEnum(PAYMENT_STATES),
  refunded: z.boolean(),
  /** What it costs (`money.dueCents`). */
  totalCents: NonNegativeCents,
  balanceCents: NonNegativeCents,
  /** `true` while it's on hold: nobody prepares it until it's paid or let through. Absent otherwise. */
  held: z.exactOptional(z.literal(true)),
  /** While a member is bringing some of it: when the latest part was taken. */
  takenAt: z.exactOptional(Timestamp),
  /** The cancellation or rejection reason, for the customer. */
  reason: z.exactOptional(Text),
  updatedAt: Timestamp,
  version: Version,
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;

// ---------------------------------------------------------------------------------------------------------------
// Request bodies: the customer's subset of OrderCreateInput, and the integration's of MenuEntryPatch

/** A line to order (customers: menu entries only; no custom amounts or give-aways). */
export const OrderLineInputSchema = z.object({
  kind: z.literal('menuEntry'),
  menuEntryId: Id,
  /** Required even when the product has a single variant. */
  variantId: Id,
  /** The options picked, in any order; `[]` for none. */
  optionIds: z.array(Id).check(z.maxLength(LIMITS.optionsPerLine)),
  quantity: z.int().check(z.gte(1), z.lte(LIMITS.lineQuantity)),
  /** Only for entries with `allowNotes`. */
  note: z.exactOptional(text(LIMITS.note)),
  /**
   * The price label the line showed (ADR 0013), `null` for none. A different label now is refused with `priceChanged`,
   * whose `lines` carry the label and price now. Left out: not checked.
   */
  expectedPriceLabel: z.exactOptional(z.nullable(text(LIMITS.priceLabel))),
});
export type OrderLineInput = z.infer<typeof OrderLineInputSchema>;

/** Where the customer is: a table id (from the table link, D406, or the venue map) or a place typed in. */
export const DestinationInputSchema = z.union([
  z.object({ kind: z.literal('table'), tableId: TableId }),
  z.object({ kind: z.literal('place'), place: text(LIMITS.place) }),
]);
export type DestinationInput = z.infer<typeof DestinationInputSchema>;

/**
 * A customer's handover: a pickup, with where they'll be (D499: the player always says; a member brings it there if
 * they don't come, ADR 0014), or a delivery there.
 */
export const HandoverInputSchema = z.union([
  z.object({ kind: z.literal('pickup'), destination: z.exactOptional(DestinationInputSchema) }),
  z.object({ kind: z.literal('delivery'), destination: DestinationInputSchema }),
]);
export type HandoverInput = z.infer<typeof HandoverInputSchema>;

/**
 * Where a bank's page sends the customer back, in quina's own app: on one of quina's API client's allowed origins (else
 * `validation`). comandes adds `payment=ok` or `payment=ko` and `orderId` to its query, keeping its own. At most 2000
 * characters.
 */
export const ReturnUrlSchema = z.url({ protocol: /^https?$/u }).check(z.maxLength(2000));

/** How they mean to pay, as a customer sends it. */
const SentHandoverPaymentSchema = z.union([
  z.object({ method: z.literal('card') }),
  z.object({ method: z.literal('cash'), cashCents: z.exactOptional(PositiveCents) }),
]);
export type SentHandoverPayment = z.infer<typeof SentHandoverPaymentSchema>;

/** `PUT …/orders/{orderId}/handover-payment`'s body; `null` takes it back. */
export const HandoverPaymentInputSchema = z.object({ handoverPayment: z.nullable(SentHandoverPaymentSchema) });
export type HandoverPaymentInput = z.infer<typeof HandoverPaymentInputSchema>;

/** `POST …/orders/{orderId}/pay-at-handover`'s body (it may be left out). */
export const PayAtHandoverInputSchema = z.object({ handoverPayment: z.exactOptional(SentHandoverPaymentSchema) });
export type PayAtHandoverInput = z.infer<typeof PayAtHandoverInputSchema>;

/** A customer order's body. comandes computes the price; a different total is refused with `priceChanged`. */
export const OrderCreateInputSchema = z.object({
  lines: z.array(OrderLineInputSchema).check(z.minLength(1), z.maxLength(LIMITS.linesPerOrder)),
  handover: HandoverInputSchema,
  /** `payNow` on the phone before it's prepared, or `atHandover` within the unpaid limits. */
  paymentChoice: z.enum(PAYMENT_CHOICES),
  customerName: z.exactOptional(text(LIMITS.customerName)),
  /** The total the phone showed. */
  expectedTotalCents: NonNegativeCents,
  /**
   * With `payNow`: who takes the payment. Left out: `stripe` (`payment` in the answer). `paycomet` while the event has
   * `paycomet`, `redsys` while it has `redsys` (`redirect` in the answer); switched off meanwhile, or the bank's page
   * can't start it: `paymentProviderChanged`, pay with Stripe instead.
   */
  paymentProvider: z.exactOptional(z.enum(PAYMENT_PROVIDERS)),
  /** With `paycomet` or `redsys`: where the customer comes back to. */
  returnUrl: z.exactOptional(ReturnUrlSchema),
  /**
   * With `payNow` on `redsys`, only when the customer ticked «Recorda-la per a la propera» (never pre-ticked) while
   * `RedsysPublic.savedCards`: Redsys keeps the card used on its page for later payments. Never for Bizum.
   */
  saveCard: z.exactOptional(z.boolean()),
  /** With `atHandover`: how they mean to pay, if they say so. */
  handoverPayment: z.exactOptional(SentHandoverPaymentSchema),
});

/** `POST …/orders/{orderId}/payment-redirect`'s body: another try on the bank's page. */
export const PaymentRedirectInputSchema = z.object({
  /** Where the bank's page sends the customer back. Left out, they land in comandes's own customer app: always send it. */
  returnUrl: z.exactOptional(ReturnUrlSchema),
  /** On Redsys, as `OrderCreateInput.saveCard`: the card used on this try is kept for later payments. */
  saveCard: z.exactOptional(z.boolean()),
});
export type PaymentRedirectInput = z.infer<typeof PaymentRedirectInputSchema>;

/**
 * The card Redsys keeps for this customer at this event (`GET …/customers/me/saved-card`): comandes keeps only Redsys's
 * reference. `brand` and `last4` may be missing (then «la Visa», «la targeta desada»); `expiry` is `YYYY-MM`.
 */
export const SavedCardSchema = z.object({
  brand: z.exactOptional(openEnum(CARD_BRANDS)),
  /** Read as sent (lenient): the player shows it only as four digits. */
  last4: z.exactOptional(Text),
  /** `YYYY-MM`, read as sent. */
  expiry: Text,
});
export type SavedCard = z.infer<typeof SavedCardSchema>;

/** A 204's answer (`forgetSavedCard`): no content, read as `null`. */
export const NoContentSchema: z.ZodMiniType<null> = z.null();

/** `GET …/customers/me/saved-card`: the card kept, or `null`. */
export const SavedCardStateSchema = z.object({ card: z.nullable(SavedCardSchema) });
export type SavedCardState = z.infer<typeof SavedCardStateSchema>;

/**
 * The customer's browser, for the bank's 3-D Secure (EMV 3DS browser data), read in the player's own browser:
 * `navigator.language`, `screen.colorDepth`, `screen.width`, `screen.height`, `new Date().getTimezoneOffset()`.
 */
export const BrowserInfoSchema = z.object({
  language: z.string().check(z.minLength(1), z.maxLength(35)),
  colorDepth: z.int().check(z.gte(1), z.lte(64)),
  screenWidth: z.int().check(z.gte(1), z.lte(100_000)),
  screenHeight: z.int().check(z.gte(1), z.lte(100_000)),
  timeZoneOffset: z.int().check(z.gte(-840), z.lte(840)),
  javaEnabled: z.exactOptional(z.boolean()),
});
export type BrowserInfo = z.infer<typeof BrowserInfoSchema>;

/** `POST …/orders/{orderId}/saved-card-payment`'s body. */
export const SavedCardPaymentInputSchema = z.object({
  browser: BrowserInfoSchema,
  /** Where the bank's page sends the customer back when the answer is `confirm`. */
  returnUrl: z.exactOptional(ReturnUrlSchema),
});
export type SavedCardPaymentInput = z.infer<typeof SavedCardPaymentInputSchema>;

/**
 * What became of a payment with the card kept (`POST …/saved-card-payment`), by `outcome`:
 * - `paid`: it went through;
 * - `confirm`: the bank wants its 3-D Secure: send the customer to `redirect.url` as for any try on the bank's page
 *   (back to `returnUrl` with `payment=ok|ko&orderId=…`);
 * - `pending`: the bank hasn't said yet: wait for the order to turn paid on the customer's stream, never charge again;
 * - `refused`: the bank refused it: offer the bank's page (`createPaymentRedirect`); `forgotten`: the card was dropped too.
 * - `unknown`: an outcome this client doesn't know.
 */
export const SavedCardPaymentSchema = z.union([
  z.object({ outcome: z.literal('paid'), paymentId: Id, amountCents: PositiveCents, currency: z.literal('eur') }),
  z.object({ outcome: z.literal('confirm'), redirect: PaymentRedirectSchema }),
  z.object({ outcome: z.literal('pending'), paymentId: Id, amountCents: PositiveCents, currency: z.literal('eur') }),
  z.object({ outcome: z.literal('refused'), forgotten: z.boolean() }),
  z.pipe(
    z.object({ outcome: z.string().check(z.refine(isUnknown(SAVED_CARD_PAYMENT_OUTCOMES))) }),
    z.transform((): { readonly outcome: 'unknown' } => ({ outcome: 'unknown' })),
  ),
]);
export type SavedCardPayment = z.infer<typeof SavedCardPaymentSchema>;

/**
 * What Redsys's card frame needs on the player's page, for one payment (`POST …/card-form`, comandes ADR 0021;
 * docs/spec/api.md › The card form there): its address, the terminal, the order number it opens with, and the `form` to
 * send back with the payment.
 */
export const CardFormSchema = z.object({
  frameUrl: Text,
  merchantCode: Text,
  terminal: Text,
  order: Text,
  form: Text,
});
export type CardForm = z.infer<typeof CardFormSchema>;

/** `POST …/orders/{orderId}/card-form-payment`'s body. */
export const CardFormPaymentInputSchema = z.object({
  /** `CardForm.form` of the frame the card was typed in. */
  form: z.string().check(z.minLength(1), z.maxLength(400)),
  /** What the frame gave for the card typed (`idOper`): good for this payment only. */
  operationId: z.string().check(z.regex(/^[0-9A-Za-z]{8,64}$/u)),
  browser: BrowserInfoSchema,
  /** Where the bank sends the customer back when the answer is `confirm`. */
  returnUrl: z.exactOptional(ReturnUrlSchema),
  /** The customer ticked «Recorda-la per a la propera». */
  saveCard: z.exactOptional(z.boolean()),
});
export type CardFormPaymentInput = z.infer<typeof CardFormPaymentInputSchema>;

/**
 * What became of a payment with the card typed on the player's page, by `outcome`: as `SavedCardPaymentSchema`, but
 * `confirm` is the customer's bank's own check (or Redsys's page, for a card that can't be paid this way), and after
 * `refused` the card has to be typed again, in another form.
 */
export const CardFormPaymentSchema = z.union([
  z.object({ outcome: z.literal('paid'), paymentId: Id, amountCents: PositiveCents, currency: z.literal('eur') }),
  z.object({ outcome: z.literal('confirm'), redirect: PaymentRedirectSchema }),
  z.object({ outcome: z.literal('pending'), paymentId: Id, amountCents: PositiveCents, currency: z.literal('eur') }),
  z.object({ outcome: z.literal('refused') }),
  z.pipe(
    z.object({ outcome: z.string().check(z.refine(isUnknown(SAVED_CARD_PAYMENT_OUTCOMES))) }),
    z.transform((): { readonly outcome: 'unknown' } => ({ outcome: 'unknown' })),
  ),
]);
export type CardFormPayment = z.infer<typeof CardFormPaymentSchema>;

/** `POST …/orders/{orderId}/bizum-request`'s body. */
export const BizumRequestInputSchema = z.object({
  /**
   * The customer's mobile as they typed it (1–30 characters): Spanish with or without `+34`, or from abroad with `+` and
   * its country code (bizum.ts `bizumPhone` checks it on the phone first). Not a mobile: `validation`.
   */
  phone: z.string().check(z.minLength(1), z.maxLength(30)),
  /** Where Redsys's page sends the customer back when the answer is `redirect`. */
  returnUrl: z.exactOptional(ReturnUrlSchema),
});
export type BizumRequestInput = z.infer<typeof BizumRequestInputSchema>;

/**
 * What became of a Bizum request to pay, by `outcome`:
 * - `sent`: it's in the customer's bank app. Say «Accepta el Bizum» with the countdown to `expiresAt` (4 minutes), and
 *   watch the order: it turns paid on the customer's stream; a rejection shows only on the order's `payments` (`GET` it,
 *   the stream doesn't carry payment tries).
 * - `redirect`: send the customer to `redirect.url` (Redsys's page on Bizum), as for any try on the bank's page;
 *   `reason`: `noRequestToPay` (their bank takes no requests to pay), `backup` (Bizum wants its own confirmation),
 *   `unavailable` (requests can't be sent now).
 * - `notBizum`: that number has no Bizum; nothing was sent. Offer another number or the card.
 * - `unknown`: an outcome this client doesn't know.
 */
export const BizumRequestSchema = z.union([
  z.object({
    outcome: z.literal('sent'),
    paymentId: Id,
    amountCents: PositiveCents,
    currency: z.literal('eur'),
    /** When Bizum stops waiting for the customer's approval (4 minutes). */
    expiresAt: Timestamp,
  }),
  z.object({
    outcome: z.literal('redirect'),
    reason: openEnum(BIZUM_REDIRECT_REASONS),
    redirect: PaymentRedirectSchema,
  }),
  z.object({ outcome: z.literal('notBizum') }),
  z.pipe(
    z.object({ outcome: z.string().check(z.refine(isUnknown(BIZUM_REQUEST_OUTCOMES))) }),
    z.transform((): { readonly outcome: 'unknown' } => ({ outcome: 'unknown' })),
  ),
]);
export type BizumRequest = z.infer<typeof BizumRequestSchema>;
export type OrderCreateInput = z.infer<typeof OrderCreateInputSchema>;

/** An absolute availability. Sending the same value again is harmless. */
export const AvailabilityInputSchema = z.union([
  z.object({ kind: z.literal('available') }),
  z.object({ kind: z.literal('soldOut') }),
  /** 0 makes it sold out (cause `stock`). */
  z.object({ kind: z.literal('limited'), remaining: z.int().check(z.gte(0), z.lte(100_000)) }),
  /** `audience: 'customers'`: off sale to customers only (D496, «Durant la quina»); absent, to everyone. */
  z.object({
    kind: z.literal('unavailable'),
    reason: z.exactOptional(text(LIMITS.unavailableReason)),
    audience: z.exactOptional(z.enum(AVAILABILITY_AUDIENCES)),
  }),
]);
export type AvailabilityInput = z.infer<typeof AvailabilityInputSchema>;

/** Absolute prices for the variants and options listed; those left out keep theirs. */
export const MenuPricesInputSchema = z.object({
  variants: z.exactOptional(
    z.array(z.object({ variantId: Id, priceCents: NonNegativeCents })).check(z.maxLength(50)),
  ),
  options: z.exactOptional(z.array(z.object({ optionId: Id, priceDeltaCents: Cents })).check(z.maxLength(200))),
});
export type MenuPricesInput = z.infer<typeof MenuPricesInputSchema>;

/**
 * `PATCH /events/{eventId}/menu/entries/{entryId}` with a secret key: the fields a scope may change (`prices`,
 * `availability`, `soldOutOptionIds`), all absolute. Scopes name catalog products, not entries.
 */
export const MenuEntryPatchSchema = z.object({
  prices: z.exactOptional(MenuPricesInputSchema),
  availability: z.exactOptional(AvailabilityInputSchema),
  /** The options sold out now (options left out are on sale). */
  soldOutOptionIds: z.exactOptional(z.array(Id).check(z.maxLength(200))),
  /**
   * The price label (ADR 0013), trimmed; `null` takes it off. Goes with `prices` (no scope of its own); the whole PATCH
   * is one change, one `menu.entry_updated`.
   */
  priceLabel: z.exactOptional(z.nullable(text(LIMITS.priceLabel))),
});
export type MenuEntryPatch = z.infer<typeof MenuEntryPatchSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Problems: problem+json (RFC 9457) with a stable `code` (contract › problems.ts)

/** Every code of the contract, with its HTTP status. */
export const PROBLEM_STATUS = {
  validation: 400,
  unauthorized: 401,
  forbidden: 403,
  approvalRequired: 403,
  notFound: 404,
  versionConflict: 412,
  preconditionRequired: 428,
  idempotencyKeyMissing: 400,
  idempotencyKeyReused: 422,
  idempotencyKeyInUse: 409,
  rateLimited: 429,
  eventNotOpen: 409,
  orderingPaused: 409,
  customerBlocked: 403,
  unpaidLimitReached: 409,
  soldOut: 409,
  optionSoldOut: 409,
  unavailable: 409,
  priceChanged: 409,
  invalidSelection: 422,
  invalidTransition: 409,
  unknownTable: 422,
  amountTooHigh: 422,
  amountTooLow: 422,
  amountChanged: 409,
  refundTooHigh: 422,
  paymentFailed: 402,
  paymentProviderUnavailable: 503,
  pinIncorrect: 403,
  pinLocked: 423,
  pinNotSet: 409,
  conflict: 409,
  internal: 500,
  cancelNeedsBar: 409,
  featureDisabled: 503,
  paymentProviderChanged: 409,
} as const;
export type KnownProblemCode = keyof typeof PROBLEM_STATUS;
export const PROBLEM_CODES: readonly KnownProblemCode[] = Object.keys(PROBLEM_STATUS).filter(
  (code): code is KnownProblemCode => Object.hasOwn(PROBLEM_STATUS, code),
);

/** `https://comandes.barrakudesbegur.org/problems/sold-out` for `soldOut`. */
export function problemType(code: KnownProblemCode): string {
  const slug = code.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
  return `https://comandes.barrakudesbegur.org/problems/${slug}`;
}

/** A line whose price label changed since the phone showed it (ADR 0013): put these values on it and ask again. */
export const PriceChangedLineSchema = z.object({
  /** Which of the request's `lines`. */
  lineIndex: Count,
  menuEntryId: Id,
  /** One unit's price now, its picks included. */
  unitPriceCents: NonNegativeCents,
  /** The entry's price label now. Absent: it has none now. */
  priceLabel: z.exactOptional(Text),
});
export type PriceChangedLine = z.infer<typeof PriceChangedLineSchema>;

const ProblemBase = z.object({
  type: Text,
  title: Text,
  /** The HTTP status. */
  status: z.int(),
  detail: z.exactOptional(Text),
  /** The request path. */
  instance: z.exactOptional(Text),
  requestId: z.exactOptional(Id),
});


export const ValidationIssueSchema = z.object({ path: z.array(z.union([z.string(), z.int()])), message: Text });
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/**
 * A problem's body, by `code`; a code this client doesn't know reads as `unknown`, with the code as sent.
 */
export const ProblemBodySchema = z.union([
  z.extend(ProblemBase, { code: z.literal('validation'), issues: z.array(ValidationIssueSchema).check(z.minLength(1)) }),
  z.extend(ProblemBase, { code: z.literal('unauthorized') }),
  z.extend(ProblemBase, { code: z.literal('forbidden'), action: z.exactOptional(Text) }),
  z.extend(ProblemBase, { code: z.literal('approvalRequired'), action: Text }),
  z.extend(ProblemBase, { code: z.literal('notFound') }),
  z.extend(ProblemBase, { code: z.literal('versionConflict'), currentVersion: Version }),
  z.extend(ProblemBase, { code: z.literal('preconditionRequired') }),
  z.extend(ProblemBase, { code: z.literal('idempotencyKeyMissing') }),
  z.extend(ProblemBase, { code: z.literal('idempotencyKeyReused') }),
  z.extend(ProblemBase, { code: z.literal('idempotencyKeyInUse'), retryAfterSeconds: z.exactOptional(Positive) }),
  z.extend(ProblemBase, { code: z.literal('rateLimited'), retryAfterSeconds: Positive }),
  z.extend(ProblemBase, { code: z.literal('eventNotOpen'), eventStatus: openEnum(EVENT_STATUSES) }),
  z.extend(ProblemBase, { code: z.literal('orderingPaused') }),
  z.extend(ProblemBase, { code: z.literal('customerBlocked') }),
  z.extend(ProblemBase, {
    code: z.literal('unpaidLimitReached'),
    maxOpenOrders: Count,
    maxTotalCents: NonNegativeCents,
    openOrders: Count,
    openTotalCents: NonNegativeCents,
  }),
  z.extend(ProblemBase, {
    code: z.literal('soldOut'),
    menuEntryId: Id,
    /** The variant's stock item ran out (a Refresc · Nestea), not the entry's own count. */
    variantId: z.exactOptional(Id),
    stockItemId: z.exactOptional(Id),
    remaining: Count,
    requested: Positive,
  }),
  z.extend(ProblemBase, {
    code: z.literal('optionSoldOut'),
    menuEntryId: Id,
    optionId: Id,
    /** Its stock item ran out (not sold out by hand): how many more with it can be ordered, of how many asked. */
    stockItemId: z.exactOptional(Id),
    remaining: z.exactOptional(Count),
    requested: z.exactOptional(Positive),
  }),
  z.extend(ProblemBase, { code: z.literal('unavailable'), menuEntryId: Id, reason: z.exactOptional(Text) }),
  z.extend(ProblemBase, {
    code: z.literal('priceChanged'),
    totalCents: NonNegativeCents,
    /** The total sent, or `totalCents` when only a price label changed. */
    expectedTotalCents: NonNegativeCents,
    /** The lines whose `expectedPriceLabel` isn't their entry's label now (ADR 0013), with what they cost and say now. */
    lines: z.exactOptional(z.array(PriceChangedLineSchema)),
  }),
  z.extend(ProblemBase, {
    code: z.literal('invalidSelection'),
    issue: openEnum(SELECTION_ISSUES),
    lineIndex: z.exactOptional(Count),
    menuEntryId: z.exactOptional(Id),
    optionGroupId: z.exactOptional(Id),
    min: z.exactOptional(Count),
    max: z.exactOptional(Count),
  }),
  z.extend(ProblemBase, {
    code: z.literal('invalidTransition'),
    orderId: z.exactOptional(Id),
    orderStatus: openEnum(ORDER_STATUSES),
    command: Text,
    lineId: z.exactOptional(Id),
  }),
  z.extend(ProblemBase, { code: z.literal('unknownTable'), tableId: Text }),
  z.extend(ProblemBase, { code: z.literal('amountTooHigh'), balanceCents: NonNegativeCents }),
  z.extend(ProblemBase, { code: z.literal('amountTooLow'), minimumCents: Cents }),
  z.extend(ProblemBase, { code: z.literal('amountChanged') }),
  z.extend(ProblemBase, { code: z.literal('refundTooHigh'), refundableCents: NonNegativeCents, paymentId: z.exactOptional(Id) }),
  z.extend(ProblemBase, { code: z.literal('paymentFailed'), declineCode: z.exactOptional(Text) }),
  z.extend(ProblemBase, { code: z.literal('paymentProviderUnavailable'), retryAfterSeconds: z.exactOptional(Positive) }),
  z.extend(ProblemBase, { code: z.literal('pinIncorrect'), attemptsLeft: Count }),
  z.extend(ProblemBase, { code: z.literal('pinLocked') }),
  z.extend(ProblemBase, { code: z.literal('pinNotSet') }),
  z.extend(ProblemBase, { code: z.literal('conflict') }),
  z.extend(ProblemBase, { code: z.literal('internal') }),
  /** A customer's cancel of an order partly paid at the bar (cash, card): they have to ask there. */
  z.extend(ProblemBase, { code: z.literal('cancelNeedsBar'), orderId: z.exactOptional(Id) }),
  /** E.g. `onlinePayments` while card payments are off. */
  z.extend(ProblemBase, { code: z.literal('featureDisabled'), feature: Text }),
  /**
   * Pay with the other provider (`provider`, always `stripe` today): the event left PAYCOMET or Redsys (`switched`: read
   * the event again), or the bank's page can't start payments now (`unavailable`). Nothing was created either way.
   */
  z.extend(ProblemBase, {
    code: z.literal('paymentProviderChanged'),
    provider: openEnum(PROVIDER_CHANGED_PROVIDERS),
    reason: openEnum(PROVIDER_CHANGED_REASONS),
  }),
  z.pipe(
    z.object({
      title: z.exactOptional(Text),
      detail: z.exactOptional(Text),
      code: z.exactOptional(z.string().check(z.refine(isUnknown(PROBLEM_CODES)))),
    }),
    z.transform((body) => ({
      code: 'unknown' as const,
      ...(body.code === undefined ? {} : { rawCode: body.code }),
      ...(body.title === undefined ? {} : { title: body.title }),
      ...(body.detail === undefined ? {} : { detail: body.detail }),
    })),
  ),
]);
export type ProblemBody = z.infer<typeof ProblemBodySchema>;

/** A problem as the client returns it: its body, and the response's HTTP status. */
export type Problem = ProblemBody & { readonly httpStatus: number };
export type ProblemCode = Problem['code'];

// ---------------------------------------------------------------------------------------------------------------
// Streams (contract › realtime/streams.ts). SSE frames: `event: message`, `id: <seq>`, `data: <one of these>`.

/** Whether the event is open, and whether customer ordering is paused. */
export const EventStateSchema = z.object({ status: openEnum(EVENT_STATUSES), customerOrdering: CustomerOrderingSchema });
export type EventState = z.infer<typeof EventStateSchema>;

/** What the ready board shows: pickup numbers ready and still being prepared, oldest first. */
export const ReadyBoardSchema = z.object({ ready: z.array(Positive), preparing: z.array(Positive) });
export type ReadyBoard = z.infer<typeof ReadyBoardSchema>;

/** A message of a type this client doesn't know: skipped, but its seq still counts. */
function unknownStreamEvent(known: readonly string[]) {
  return z.pipe(
    z.object({ type: z.string().check(z.refine(isUnknown(known))), seq: Seq }),
    z.transform((message) => ({ type: 'unknown' as const, rawType: message.type, seq: message.seq })),
  );
}

export const PUBLIC_STREAM_TYPES = [
  'snapshot',
  'event.updated',
  'menu.entry_updated',
  'menu.entry_removed',
  'menu.category_updated',
  'ready_board.updated',
  'venue_map.updated',
] as const;

/**
 * The public stream (`GET /events/{eventId}/stream`). A connection that can't resume from `Last-Event-ID` (the first
 * one, or one after too long away) starts with a `snapshot`: the event's state, the ready board and the venue map's
 * version. It doesn't carry the menu, so after a snapshot fetch the menu again (and the tables when the map's version
 * is newer than the phone's copy).
 */
export const PublicStreamEventSchema = z.union([
  z.object({
    type: z.literal('snapshot'),
    seq: Seq,
    at: Timestamp,
    event: EventStateSchema,
    readyBoard: ReadyBoardSchema,
    /** The venue map's version now (`Tables.version`): if the phone's copy is older, it reads the tables again. */
    venueMapVersion: Version,
  }),
  z.object({ type: z.literal('event.updated'), seq: Seq, at: Timestamp, event: EventStateSchema }),
  /** The entry as it is now. Entries hidden from customers are never sent. */
  z.object({ type: z.literal('menu.entry_updated'), seq: Seq, at: Timestamp, entry: MenuEntrySchema }),
  z.object({ type: z.literal('menu.entry_removed'), seq: Seq, at: Timestamp, menuEntryId: Id }),
  /**
   * A category the menu holds, as it is now: its name, order, tone or icon changed (comandes 9aa17bc). Replace the
   * phone's by id; ignore an id it doesn't hold. Sent only while customers see an entry in it.
   */
  z.object({ type: z.literal('menu.category_updated'), seq: Seq, at: Timestamp, category: CategorySchema }),
  z.object({
    type: z.literal('ready_board.updated'),
    seq: Seq,
    at: Timestamp,
    readyBoard: ReadyBoardSchema,
    /** What changed: chime and highlight on `ready`. */
    change: z.object({ kind: openEnum(READY_BOARD_CHANGES), number: Positive }),
  }),
  /** The venue map changed: read the tables again (`GET …/tables`). */
  z.object({ type: z.literal('venue_map.updated'), seq: Seq, at: Timestamp, version: Version }),
  unknownStreamEvent(PUBLIC_STREAM_TYPES),
]);
export type PublicStreamEvent = z.infer<typeof PublicStreamEventSchema>;

/** The order webhooks' types; the customer stream adds `order.created` (an order waiting for its payment). */
export const ORDER_WEBHOOK_TYPES = [
  'order.placed',
  'order.ready',
  'order.taken',
  'order.handed_over',
  'order.cancelled',
  'order.payment_updated',
  'order.expired',
  'order.updated',
] as const;
export type OrderWebhookType = (typeof ORDER_WEBHOOK_TYPES)[number];
export const CUSTOMER_ORDER_EVENT_TYPES = ['order.created', ...ORDER_WEBHOOK_TYPES] as const;
export type CustomerOrderEventType = (typeof CUSTOMER_ORDER_EVENT_TYPES)[number];

/**
 * A customer's stream (`GET /events/{eventId}/customers/me/stream`): their orders as they change, `order` always the
 * whole order. Starts with a `snapshot` of every order of theirs unless `Last-Event-ID` lets it send what was missed.
 */
export const CustomerStreamEventSchema = z.union([
  z.object({ type: z.literal('snapshot'), seq: Seq, at: Timestamp, orders: z.array(OrderSchema) }),
  z.object({ type: z.enum(CUSTOMER_ORDER_EVENT_TYPES), seq: Seq, at: Timestamp, order: OrderSchema }),
  unknownStreamEvent(['snapshot', ...CUSTOMER_ORDER_EVENT_TYPES]),
]);
export type CustomerStreamEvent = z.infer<typeof CustomerStreamEventSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Webhooks (contract › realtime/webhooks.ts): Standard Webhooks headers, body `{ type, timestamp, eventId, seq, data }`

export const WEBHOOK_TYPES = [...ORDER_WEBHOOK_TYPES, 'menu.entry_updated', 'event.updated', 'webhook.test'] as const;
export type WebhookType = (typeof WEBHOOK_TYPES)[number];

const envelope = {
  /** When it happened. */
  timestamp: Timestamp,
  /** comandes's event (`evt_…`); the delivery's own id is the `webhook-id` header. */
  eventId: Id,
  /** Drop any update whose seq is lower than one you already have for the same event. */
  seq: Seq,
};

/** The event log's entry types (@comandes/domain › event-log.ts): an order webhook's `change.type`. */
export const EVENT_LOG_TYPES = [
  'event.opened',
  'event.closed',
  'event.reopened',
  'event.updated',
  'customer_ordering.paused',
  'customer_ordering.resumed',
  'managers.updated',
  'menu.board_updated',
  'menu.entry_created',
  'menu.entry_updated',
  'menu.entry_removed',
  'menu.category_updated',
  'station.created',
  'station.updated',
  'station.removed',
  'venue_map.updated',
  'assignments.updated',
  'order.created',
  'order.placed',
  'order.ticket_ready',
  'order.ticket_unready',
  'order.ready',
  'order.unready',
  'order.taken',
  'order.handover_changed',
  // ADR 0018: a member put it on hold; it was paid, or let through; how they'll pay at handover;
  // and, for members only, a member going to collect it, and the floor told again.
  'order.held',
  'order.released',
  'order.handover_payment_changed',
  'order.hold_claimed',
  'order.hold_reminded',
  'order.lines_handed_over',
  'order.handed_over',
  'order.cancelled',
  'order.expired',
  'order.line_removed',
  'order.line_given_away',
  'order.payment_updated',
  'payment.created',
  'payment.updated',
  'refund.created',
  'refund.updated',
  'cash_box.updated',
  'unmatched_payment.created',
  'unmatched_payment.attached',
  'customer.blocked',
  'customer.unblocked',
  'device.enrolled',
  'device.revoked',
  'stock_item.created',
  'stock_item.updated',
  'collaborator.created',
  'collaborator.updated',
  'collaborator.removed',
] as const;
export type EventLogType = (typeof EVENT_LOG_TYPES)[number];

/**
 * What an order webhook's change was: the event log entry behind it (finer than the webhook's `type`:
 * `order.ticket_ready` for a part ready, `order.lines_handed_over` for a part handed over, `order.line_removed`), and
 * the lines it touched (every line for a new order, none for money or status only). A hint: fetch the order before
 * acting on it.
 */
export const OrderChangeSchema = z.object({ type: openEnum(EVENT_LOG_TYPES), lineIds: z.array(Id) });
export type OrderChange = z.infer<typeof OrderChangeSchema>;

/** Any webhook body, by `type`; a type this client doesn't know reads as `unknown` (acknowledge it and skip it). */
export const WebhookPayloadSchema = z.union([
  z.object({
    type: z.enum(ORDER_WEBHOOK_TYPES),
    ...envelope,
    /**
     * `order` as of this change: drop any whose `version` is lower than one you have. `change` is required in the
     * contract, optional here (see DIFFERENCES): a comandes from before 6aebd48 doesn't send it.
     */
    data: z.object({ order: OrderSummarySchema, change: z.exactOptional(OrderChangeSchema) }),
  }),
  z.object({ type: z.literal('menu.entry_updated'), ...envelope, data: z.object({ entry: MenuEntrySchema }) }),
  z.object({
    type: z.literal('event.updated'),
    ...envelope,
    data: z.object({
      event: z.object({ id: Id, status: openEnum(EVENT_STATUSES), customerOrdering: CustomerOrderingSchema }),
    }),
  }),
  z.object({ type: z.literal('webhook.test'), ...envelope, data: z.object({ message: Text }) }),
  z.pipe(
    z.object({ type: z.string().check(z.refine(isUnknown(WEBHOOK_TYPES))), ...envelope }),
    z.transform((body) => ({ ...body, type: 'unknown' as const, rawType: body.type })),
  ),
]);
export type WebhookPayload = z.infer<typeof WebhookPayloadSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Legal texts (contract › LegalTexts; `GET /events/{eventId}/legal`, comandes c84b762): who sells and the terms of the
// sale, and the privacy policy, as plain blocks for the player to show without leaving the app (the user, 4 Dec: "the
// legal texts should also be provided via api so we can display them in the quina app"). A document or a block of a
// kind this client doesn't know is skipped before the rest is read strictly (comandes announces new kinds first).

/** The documents quina knows: «sale» (who sells and the terms) and «privacy». */
export const LEGAL_DOCUMENT_IDS = ['sale', 'privacy'] as const;
export type LegalDocumentId = (typeof LEGAL_DOCUMENT_IDS)[number];
/** The block types quina draws. */
export const LEGAL_BLOCK_TYPES = ['heading', 'paragraph', 'list', 'facts'] as const;

/** A link in a legal text: always absolute, `https:` (or `http:`), `mailto:` or `tel:`. */
const LegalHref = z.string().check(z.regex(/^(?:https?:\/\/|mailto:|tel:)\S+$/u));
const LegalText = z.string().check(z.minLength(1));

/** A run of text: `strong` in bold, `href` a link. A block's spans are joined as they come (the spacing is inside). */
export const LegalSpanSchema = z.object({ text: LegalText, strong: z.exactOptional(z.literal(true)), href: z.exactOptional(LegalHref) });
export type LegalSpan = z.infer<typeof LegalSpanSchema>;
const LegalSpans = () => z.array(LegalSpanSchema).check(z.minLength(1));

const LegalHeadingSchema = z.object({ type: z.literal('heading'), text: LegalText });
/** `note`: it stands in for something missing (the seller not filled in yet): shown muted. */
const LegalParagraphSchema = z.object({ type: z.literal('paragraph'), spans: LegalSpans(), note: z.exactOptional(z.literal(true)) });
const LegalListSchema = z.object({ type: z.literal('list'), items: z.array(LegalSpans()).check(z.minLength(1)) });
/** The seller's facts: Nom, NIF, Adreça, Contacte. */
const LegalFactsSchema = z.object({ type: z.literal('facts'), items: z.array(z.object({ label: LegalText, spans: LegalSpans() })).check(z.minLength(1)) });
/** A block: a heading, a paragraph, a bulleted list, or the seller's facts. */
export type LegalBlock =
  | z.infer<typeof LegalHeadingSchema>
  | z.infer<typeof LegalParagraphSchema>
  | z.infer<typeof LegalListSchema>
  | z.infer<typeof LegalFactsSchema>;

/** A block of a type this client doesn't know (comandes announces new ones first): read as `unknown`, then skipped. */
const UnknownLegalBlockSchema = z.pipe(
  z.object({ type: z.string().check(z.refine(isUnknown(LEGAL_BLOCK_TYPES))) }),
  z.transform((): { readonly type: 'unknown' } => ({ type: 'unknown' })),
);

const LegalDocumentWireSchema = z.object({
  id: openEnum(LEGAL_DOCUMENT_IDS),
  title: LegalText,
  language: openEnum(['ca']),
  /** When the text itself last changed, `YYYY-MM-DD` (the seller's details are live). */
  updatedOn: z.iso.date(),
  blocks: z.pipe(
    z.array(z.union([LegalHeadingSchema, LegalParagraphSchema, LegalListSchema, LegalFactsSchema, UnknownLegalBlockSchema])).check(z.minLength(1)),
    z.transform((blocks) => blocks.filter((block): block is LegalBlock => block.type !== 'unknown')),
  ),
});

/** A document quina knows, its blocks in reading order (the unknown ones left out). */
export type LegalDocument = Omit<z.infer<typeof LegalDocumentWireSchema>, 'id'> & { readonly id: LegalDocumentId };
const isKnownDocument = (document: z.infer<typeof LegalDocumentWireSchema>): document is LegalDocument => document.id !== 'unknown';

/**
 * `GET /events/{eventId}/legal`: the event's legal texts in order (who sells and the terms, then privacy); a document
 * of an id this client doesn't know is skipped.
 */
export const LegalTextsSchema = z.object({
  documents: z.pipe(
    z.array(LegalDocumentWireSchema),
    z.transform((documents) => documents.filter(isKnownDocument)),
  ),
});
export type LegalTexts = z.infer<typeof LegalTextsSchema>;
