# @quina/comandes

The typed client of [comandes](https://github.com/barrakudesbegur/comandes)'s `/v1` API (D401): the wire shapes as
Zod schemas, one fetch method per operation quina uses, the two SSE streams, and comandes's own pure rules for the
phone (prices, illustrations, what can be ordered). It runs in the browser (the player, Admin), in Workers (the
cloud) and in Node (the mock, tests).

```ts
import { createComandesClient } from '../../packages/comandes/index.ts';
```

Import it by relative path, as the player imports packages/ui. The webhook signer and verifier are separate, for the
cloud and the mock only: `../../packages/comandes/webhooks.ts`.

## The contract it mirrors

comandes's contract is the source of truth: `packages/contract` in comandes, at the commit pinned in
[contract/source.json](contract/source.json). `tools/comandes-sync` vendors the part quina uses (the operations marked
`x-comandes-quina`, the webhooks, and every component they reach) into [contract/openapi.quina.json](contract/openapi.quina.json).
[schemas.ts](schemas.ts) mirrors it by hand in zod/mini, and [contract.test.ts](contract.test.ts) holds the two together
field by field, enum by enum and union member by member, so a re-sync shows exactly what to change:

```sh
git -C ../comandes fetch origin
npm run comandes:sync -- --commit <sha>     # move the pin (pushed commits only)
node --test packages/comandes/contract.test.ts
npm run comandes:sync -- --check           # the vendored files match the pin
```

The deliberate differences are listed in `DIFFERENCES` in contract.test.ts: quina sends the customer's subset of the
inputs (no custom amounts, give-aways, on-the-spot handovers, `handOverNow` or `atStationId`; `paymentChoice` and
`expectedTotalCents` required), the integration's subset of the menu entry PATCH (what a secret key's scopes allow), and doesn't read an order's
members-only `history`. Operations quina doesn't call aren't vendored at all: comandes 18b3e12's members-only `POST
…/orders/{orderId}/bring` (`BringInput { tableId?, place?, take? }`) is the members' app's; quina only reads what it
leaves on the order (`handover.fromPickup`, below).

**Collecting before preparing** (comandes ADR 0018; the pin at 21f4993, 18 Dec 2026, past b7981dc): `payOrderAtHandover` (`POST
…/pay-at-handover`, body optional `{ handoverPayment }`: an order left unpaid is placed to pay when it's handed over;
safe to repeat), `setHandoverPayment` (`PUT …/handover-payment`, `{ handoverPayment: {…} | null }`, null clears it),
`PublicEvent.payFirst` (`{ mode: 'never' | 'above' | 'always', aboveCents }`, comandes's default `above` 3000; read as
optional, absent: never, for a comandes not yet on it; pay-first.ts `startsOnHold`), `Order.hold` (`{ at, memberId? }`:
`placed`, but nobody prepares or brings it, and a pickup is on no ready board, until it's paid or let through; never tell
the customer who held it or why; its members' `collector` and `remindedAt` aren't read), `Order.releasedAt` (when its
last hold ended; comandes 4e997f2 records it on every payment, only a member's undo within a minute leaves none:
pay-first.ts `paidFirst`, «Pagada» as a step),
`OrderSummary.held`, the change types `order.held`, `order.released`, `order.handover_payment_changed` and the
members-only `order.hold_claimed` and `order.hold_reminded`, and `handoverPayment` (`{ method: 'card' } | { method:
'cash', cashCents? }`, on the order, with `createOrder` and `payOrderAtHandover`, or later with `setHandoverPayment`;
pay-first.ts `changeToBring`, `likelyCash`). Where a held order is collected: pay-first.ts `collectedWhereTheyAre` (a
delivery, or a pickup with a `destination`: a member comes; else the bar). `unpaidOrderLimits` is only a ceiling now
(10 orders, 1000 €). `PublicEvent.askCashAmount` (21f4993: `always`, `afterOrdering` or `never`; read as optional,
absent: `always`) says where a customer paying cash is asked which notes and coins; a hint, `cashCents` is taken
whatever it says. `event.updated` carries only the event's state, so the player reads the event again on it.

**The bank's page and Bizum** (comandes ADR 0015, 0017 and docs/plan-bizum-rtp.md; the pin at fd68a91): the player's
P6 pays on Redsys (Banc Sabadell). `PublicEvent.redsys` (`{ livemode, bizumRequest }`; `bizumRequest` is optional in
the contract and reads `false` when absent) and `paycomet` (`{ livemode }`) say which bank page the event pays on, beside
`stripe`, the fallback. `OrderCreateInput.paymentProvider` (`'stripe' | 'paycomet' | 'redsys'`, absent: Stripe) and
`returnUrl` (`ReturnUrlSchema`: http(s), on quina's API client's allowed origins) place the order on the bank's page,
and `OrderCreated.redirect` (`PaymentRedirect`) says where to send the customer. `createPaymentRedirect` asks for
another try; `requestBizumPayment` sends a Bizum request to pay (`BizumRequest`: `sent`, `redirect` with its `reason`,
`notBizum`). A `customerPhone` payment carries `provider?` (absent: Stripe), `paycometOrder?`, `redsysOrder?` and
`bizumRequest?`; a refund's route can be `paycomet` or `redsys`; the `paymentProviderChanged` problem (409, `provider`,
`reason`) says to pay with Stripe instead. A request that names no provider still pays with Stripe, as before.

**The card the bank keeps** (comandes bac4c63, Redsys pay-by-reference, pinned at 8cd097e): `RedsysPublic.savedCards`
(optional, absent: `false`), `saveCard?` on `OrderCreateInput` and `PaymentRedirectInput`, and three calls:
`getSavedCard` (`GET …/customers/me/saved-card` → `SavedCardState { card: SavedCard | null }`, `SavedCard { brand?,
last4?, expiry }`, `brand` an open enum, `last4` and `expiry` read as plain strings), `forgetSavedCard` (`DELETE`, 204:
the client reads `null`) and `paySavedCard` (`POST …/orders/{orderId}/saved-card-payment` `{ browser: BrowserInfo,
returnUrl? }` → `SavedCardPayment`: `paid`, `confirm` with a `PaymentRedirect`, `pending`, `refused` with `forgotten`,
an outcome it doesn't know as `unknown`). Menu variants and options read `customerVisible?` (comandes e7d768c,
members-only picks customers never get).

**The card typed on our page** (comandes ADR 0021, Redsys's inSite; on comandes's branch `card-form-on-our-page`, so ahead of
the pin: `AHEAD` in contract.test.ts): `RedsysPublic.cardForm` (optional, absent: `false`), `createCardForm` (`POST
…/card-form` → `CardForm { frameUrl, merchantCode, terminal, order, form }`: what Redsys's card frame needs, for one
payment; client key only) and `payCardForm` (`POST …/orders/{orderId}/card-form-payment` `{ form, operationId, browser,
returnUrl?, saveCard? }` → `CardFormPayment`: `paid`, `confirm`, `pending`, `refused`, an outcome it doesn't know as
`unknown`). While a charge (typed or kept) is unresolved, the payment is `confirming` and every other phone payment for the order
gets `conflict`; `amountChanged` says the order owes another amount now. The frame's own words are apps/player/ordering/logic/card-frame.ts. Once comandes's main has them, `npm run
comandes:sync -- --commit <sha>`, and the contract test says which `AHEAD…` and `DIFFERENCES` lines go.

**Read as optional, required in the contract** (comandes 6aebd48, 3 Dec): a menu line's `lineName` and `otherPicks`,
and an order webhook's `data.change`. A comandes still on an older build (production, until it's deployed) leaves them
out, and a phone or cloud already on this client must keep working with it: `orderLineName` then names the line by its
product (the variant and options as its other picks), and a webhook without `change` is decided from its type.
contract.test.ts lists them in `OLDER_COMANDES`. Drop them once both comandes environments run 6aebd48 or later.

comandes's own typed client (`packages/client`, 5f73dc1) was weighed against this one on 30 Nov, and quina keeps its
own. That client rejects a whole answer on any new enum value or union member, so a phone already in use would break
on an additive change. It also costs 73–141 KB gzip in a browser, against about 18 KB here, and it retries POSTs by
itself, where the order button needs to decide when to retry. Re-evaluate if comandes adds open enums, a customer-only
entry point on zod/mini, and no automatic retries on unsafe methods. The method names stay the contract's
operationIds, and the types its component names, so a switch stays possible.

**Idempotency keys:** the contract wants 16–128 characters of `[\w.~:-]`. Use `crypto.randomUUID()`, made once per
order attempt and reused on its retries.

## How answers are read

/v1 only ever adds things, so:

- **Unknown fields** are dropped.
- **A field without a value is left out** by comandes ("no nulls"): it reads as absent (`order.number?: number`).
- **An enum value or a union member this client doesn't know reads as `'unknown'`**: a status, a payment state, a
  reason, a media type, an availability (`{ kind: 'unknown' }`), a handover, a payment method, a stream event
  (`{ type: 'unknown', rawType, seq }`), a webhook, a problem code (`{ code: 'unknown', rawCode }`), a table's shape
  on the venue map (drawn as a rectangle). A phone shows it neutrally and never fails on it. `isOnSale`, `checkAdd`
  and `priceLine` treat an unknown availability as not on sale (never «Esgotat»). Switch over these unions
  exhaustively, `'unknown'` included.
- **A known value in a broken shape fails** (`limited` without `remaining`): that's a broken contract, and the call
  returns `badResponse`.

## Results, not throws

Every call returns a `Result`: `{ ok: true, value }` or `{ ok: false, error }`. Nothing is thrown for an expected
failure.

```ts
type ComandesError =
  | { kind: 'problem'; problem: Problem }               // comandes said no: problem.code, problem.httpStatus
  | { kind: 'network'; reason: 'offline' | 'timeout' }  // no answer
  | { kind: 'aborted' }                                 // your AbortSignal
  | { kind: 'badResponse'; status: number; message: string }; // not /v1 (an HTML error page, a broken shape)
```

`Problem` is the problem+json body (RFC 9457: `type`, `title`, `status`, `detail?`, `instance?`, `requestId?`, `code`,
and the code's own members), plus `httpStatus`. Narrow on `code` to read a code's members:

```ts
const placed = await client.createOrder({ eventId, order, customerToken, idempotencyKey });
if (!placed.ok) {
  const { error } = placed;
  switch (error.kind) {
    case 'problem':
      switch (error.problem.code) {
        case 'priceChanged': return showNewTotal(error.problem.totalCents);
        case 'soldOut': return showLeft(error.problem.menuEntryId, error.problem.remaining);
        case 'unavailable': return showOffSale(error.problem.menuEntryId, error.problem.reason);
        case 'unpaidLimitReached': return offerPayNow(error.problem.openTotalCents);
        case 'orderingPaused': /* … every code, then: */
        case 'unknown': return showGeneric(error.problem.title);
        // …
      }
    case 'network': return keepForRetry(error.reason);
    case 'aborted': return;
    case 'badResponse': return report(error.message);
  }
}
```

The codes quina meets: `orderingPaused`, `eventNotOpen`, `customerBlocked`, `unpaidLimitReached` (`maxOpenOrders`,
`maxTotalCents`, `openOrders`, `openTotalCents`), `amountTooLow` (`minimumCents`: paying now, or an online payment,
under Stripe's 0,50 €), `soldOut` (`menuEntryId`, `remaining`, `requested`; `variantId?` and
`stockItemId?` when a variant's stock item ran short), `optionSoldOut` (`menuEntryId`, `optionId`; `stockItemId?`,
`remaining?` and `requested?` when its stock item did), `unavailable` (`menuEntryId`, `reason?`), `priceChanged` (`totalCents`,
`expectedTotalCents`), `invalidSelection` (`issue`, `lineIndex?`, …), `unknownTable` (`tableId`), `invalidTransition`
(`orderStatus`, `command`), `cancelNeedsBar` (`orderId?`: part of it was paid at the bar), `versionConflict`
(`currentVersion`), `preconditionRequired`, `idempotencyKeyMissing`, `idempotencyKeyReused`, `idempotencyKeyInUse`
(`retryAfterSeconds?`), `rateLimited` (`retryAfterSeconds`), `paymentProviderUnavailable` (`retryAfterSeconds?`),
`featureDisabled` (`feature`), `validation` (`issues[]`), `unauthorized`, `forbidden` (`action?`), `notFound`, and the
rest of `PROBLEM_CODES`.

## The client

```ts
const client = createComandesClient({
  baseUrl: 'https://comandes.barrakudesbegur.org/v1', // with /v1; staging: comandes-staging…; the mock: http://localhost:8710/v1
  clientKey: 'cpk_…',                                  // the app's publishable key, sent as Comandes-Client
  // fetch?, timeoutMs? (15 s per call), now?, random?, stream? (retry and idle timings)
});
```

Every method takes `eventId`, and `signal?` (an AbortSignal), `timeoutMs?` and `redirect?` (`'manual'` never follows a
redirect: quina's cloud sends its `csk_` PATCH so; Workers refuse fetch's `'error'`). It sends `Comandes-Client`,
`Authorization: Bearer ct_…` or `csk_…` where the operation needs one, `Idempotency-Key` quoted (`"<key>"`, the
IETF draft's Structured Field string) and `If-Match: "<version>"`.

| Method | Operation | Returns |
|---|---|---|
| `getEvent({ eventId })` | `GET /events/{eventId}` | `PublicEvent`: `status`, `customerOrdering { paused, message? }`, `unpaidOrderLimits`, `payFirst?`, `seller?`, `notices`, `stripe?`, `redsys?` (`{ livemode, bizumRequest }`), `paycomet?` (none of the three: hide «Pagar ara») |
| `getMenu({ eventId })` | `GET …/menu` | `Menu`: `categories` (`icon?`, `tone?`) and `entries`, in display order |
| `listTables({ eventId })` | `GET …/tables` | `Tables`: `tables { id, label, areaId? }`, `areas`, `version` (the venue map's, 1 before any map), `map` (`VenueMapGeometry`, the venue map in map units: `width`, `height`, `tables` (`TableGeometry { id, shape, x, y, width, height, rotation }`) centred and turned clockwise about the centre, a shape this client doesn't know read as `'unknown'`; `landmarks { id, label, x, y, icon?, width?, height? }`; `areas { id, label, x, y, width, height }` from their top-left corner) |
| `getLegalTexts({ eventId })` | `GET …/legal` | `LegalTexts { documents }` (comandes c84b762): «sale» (who sells and the terms) and «privacy», each `{ id, title, language, updatedOn, blocks }`; a block is a `heading`, a `paragraph` of spans (`note`: muted, the seller not filled in yet), a `list` of span lines, or the seller's `facts` (label + spans); a span is `{ text, strong?, href? }` (absolute `http(s):`, `mailto:`, `tel:`), joined as they come. A document id or block type this client doesn't know is skipped |
| `createCustomer({ eventId, idempotencyKey })` | `POST …/customers` | `IssuedCustomer { customerId, token, customerProof }`. Optional: the first order creates one |
| `getMyCustomer({ eventId, customerToken })` | `GET …/customers/me` | `CustomerIdentity { customerId, customerProof }`: for a phone that has a token but lost the proof, or after comandes rotated quina's `cpr_` key |
| `createOrder({ eventId, order, customerToken?, idempotencyKey })` | `POST …/orders` | `OrderCreated { order, customer?, payment? }` |
| `listOrders({ eventId, auth, status?, paymentState?, updatedSince?, cursor?, limit? })` | `GET …/orders` | `OrderPage { items, nextCursor? }` |
| `getOrder({ eventId, orderId, auth })` | `GET …/orders/{orderId}` | `Order` |
| `cancelOrder({ eventId, orderId, customerToken, version })` | `POST …/orders/{orderId}/cancel` | `Order` |
| `payOrderAtHandover({ eventId, orderId, customerToken, handoverPayment? })` | `POST …/orders/{orderId}/pay-at-handover` | `Order`: `placed`, to pay at the handover, maybe on hold; one placed or paid meanwhile as it is |
| `setHandoverPayment({ eventId, orderId, customerToken, handoverPayment })` | `PUT …/orders/{orderId}/handover-payment` (`{ handoverPayment }`, null clears it) | `Order` |
| `createOnlinePayment({ eventId, orderId, customerToken, idempotencyKey })` | `POST …/orders/{orderId}/online-payment` | `OnlinePayment { paymentId, clientSecret, amountCents, currency }` |
| `createPaymentRedirect({ eventId, orderId, customerToken, idempotencyKey, returnUrl? })` | `POST …/orders/{orderId}/payment-redirect` | `PaymentRedirect { provider, paymentId, url, amountCents, currency, expiresAt }`: another try on the bank's page (a pending one for the same amount and `returnUrl` is handed out again) |
| `requestBizumPayment({ eventId, orderId, customerToken, idempotencyKey, phone, returnUrl? })` | `POST …/orders/{orderId}/bizum-request` | `BizumRequest`: `{ outcome: 'sent', paymentId, amountCents, currency, expiresAt }`, `{ outcome: 'redirect', reason, redirect }`, `{ outcome: 'notBizum' }`, or `{ outcome: 'unknown' }` |
| `updateMenuEntry({ eventId, entryId, patch, secretKey })` | `PATCH …/menu/entries/{entryId}` | `MenuEntry` |
| `streamEvent({ eventId, lastEventId?, handlers })` | `GET …/stream` | `ComandesStream` |
| `streamCustomerOrders({ eventId, customerToken, lastEventId?, handlers })` | `GET …/customers/me/stream` | `ComandesStream` |

`auth` is a customer token (their own orders) or quina's cloud's secret key (any order; with `updatedSince` to catch
up on missed webhooks).

### Placing an order

```ts
const idempotencyKey = crypto.randomUUID(); // one per order the player means to place: keep it across retries
const order: OrderCreateInput = {
  lines: [{ kind: 'menuEntry', menuEntryId, variantId, optionIds: [gin, tonica], quantity: 2, note: 'Poc gel' }],
  handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } }, // or { kind: 'pickup' }, or a place
  paymentChoice: 'payNow',                 // or 'atHandover', offered only within the unpaid limits
  customerName: 'Laia',
  expectedTotalCents: cart.totalCents,    // the total the phone showed (priceCart)
};
const placed = await client.createOrder({ eventId, order, idempotencyKey, ...(token === undefined ? {} : { customerToken: token }) });
if (placed.ok) {
  // The token: the only way back to these orders. The id and the proof: what quina's cloud is sent, never the token.
  if (placed.value.customer !== undefined) saveCustomer(placed.value.customer);
  if (placed.value.payment !== undefined) await stripe.confirmPayment({ elements, clientSecret: placed.value.payment.clientSecret, redirect: 'if_required' });
}
```

With `payNow` the order is `awaitingPayment`: it holds its stock, has no number, and expires after 15 minutes
without a payment (`expiresAt`). It becomes `placed`, with its number, once its payment succeeds (Stripe's, or the
bank's below).

### Paying on Redsys, and Bizum from quina's page

Read `event.redsys` at each «Pagar ara» (it comes and goes with `event.updated`):

```ts
const order = { ...input, paymentChoice: 'payNow', paymentProvider: 'redsys', returnUrl: `${location.origin}/26/comanda` };
const placed = await client.createOrder({ eventId, order, customerToken, idempotencyKey });
// Card (and Bizum) on Redsys's page: location.assign(placed.value.redirect.url).
// Bizum from quina's page, while event.redsys.bizumRequest: don't follow the redirect, send the request.
const phone = bizumPhone(typed); // E.164, or undefined: «Revisa el número…» without sending anything
const asked = await client.requestBizumPayment({ eventId, orderId, customerToken, idempotencyKey: crypto.randomUUID(), phone, returnUrl });
```

- **Back from the bank's page** the customer lands on `returnUrl` with `payment=ok` or `payment=ko` and `orderId` set in
  its query (its own query kept). `ok` only says they finished there: show «Confirmant el pagament…» until the order
  turns paid on the customer's stream. `ko`: offer another try (`createPaymentRedirect`).
- **`sent`:** the request is in the bank's app; count down to `expiresAt` (Bizum's 4 minutes, `BIZUM_REQUEST_TTL_MS`).
  The order turns paid on the customer's stream. **The stream doesn't carry payment tries:** a rejection or a lapse
  only shows on the order's `payments` (the last `bizumRequest` payment `failed`, with `failureReason`), so `getOrder`
  every few seconds while it waits, and when the page is shown again. A try also moves the order's `version`, so
  read it again before a cancel's `If-Match`.
- **`redirect`:** `location.assign(redirect.url)`: Redsys's page on Bizum (`noRequestToPay`, `backup`, `unavailable`).
- **`notBizum`:** another number, or the card. Nothing was sent.
- **Refusals:** `validation` (not a mobile), `rateLimited` (`retryAfterSeconds`: 3 requests per order, a resend 20 s
  after the last while it waits, and comandes's per-number and per-customer limits), `paymentProviderChanged` (pay with
  Stripe; `switched`: read the event again), `invalidTransition` (paid or closed meanwhile), `amountTooLow`.

**Stripe's deferred intent:** the PaymentIntent is the order's amount in EUR, automatic payment methods, automatic
capture, no `setup_future_usage`. Mount the Express Checkout Element and the Payment Element with
`stripe.elements({ mode: 'payment', amount, currency: 'eur', captureMethod, paymentMethodConfiguration })`, both from
`PublicEvent.stripe` (the intent uses the same capture method and configuration), place the order in the element's
`confirm` event, then `confirmPayment` with the returned client secret.

### Cancelling

```ts
const cancelled = await client.cancelOrder({ eventId, orderId: order.id, customerToken, version: order.version });
```

A customer cancels while the order is `awaitingPayment` or `placed` and nothing of it is handed over yet, paid or
not: what was paid on the phone is refunded (`order.refunded`, `order.refunds[]`). If part was paid at the bar the
answer is `cancelNeedsBar`. Once it's `ready`, or once any line is handed over, only a manager may, and a customer gets
`forbidden` (`action: 'order.cancel'`) with no more detail: read the order to say which (the player's
`cancelBlockedBy`). A stale `version` gets `versionConflict` with `currentVersion`.

### Orders handed over in parts

Since comandes 67a3378 (3 Dec, its ADR 0010) a member hands over exactly the lines they carry. Each `OrderLine` has
`readyAt?` (its station marked it ready; a line at a station that prepares nothing, such as «Cartrons», is ready as the
order is placed) and `handedOver?` (`LineHandover { memberId?, deviceId?, at }`). An order handed over whole before
that has no `handedOver` on its lines: a `handedOver` order's lines are all handed over. The status stays `placed` or
`ready`, keeping its number, until every line is handed over (`readyAt`: everything still to hand over is ready;
`handedOverAt`: its last part). `tickets[].lineIds` lists only the lines still to hand over, and a ticket with nothing
left goes. Each line carries its own `taken` (below). So never
read «placed» as «nothing ready or handed over», nor the ready board's list as «status ready»: a pickup is on `ready`
while any part waits at the bar. The player reads it all in apps/player/ordering/logic/line-progress.ts.

### Members take lines, not orders (comandes ADR 0012, 6aebd48)

Each line has its own `taken?` (`Taken { memberId, at }`): a member carries these ready lines («De camí»), since `at`.
A take marks only the lines ready and carried by nobody, so a line that gets ready after the take waits at the bar
(«Llest»), and two members can carry parts of one order. A line handed over **keeps** its `taken`, as who brought it:
read `lineStage(order, line)` (order-stage.ts: `'preparing' | 'ready' | 'taken' | 'handedOver'`, undefined for a
removed line), never `line.taken` alone. The order's `taken` is a copy of the latest line `taken` among the lines still
to hand over (`latestTaken`), for older readers; `linesToTake` and `linesTakenBy` are comandes's own. An order from a
comandes before 6aebd48 has only the order's `taken`: `withTakenLines` puts it on the lines that were to bring.

### Line names (comandes ADR 0011, 6aebd48)

Every pick has a line name, `LineName { one, other }` («Estrella» / «Estrelles»; `other` equal to `one`: no plural of
its own), on the product, variants, options and combinations of a menu entry (a combination's `name` became its
`lineName`), and kept on each order line from placing, with `otherPicks` (the variant and options the name doesn't
say, in the menu's order: «Combinat de rom» + «Fanta Taronja»). line-name.ts mirrors comandes's rules:
`resolveLineName(entry, { variantId?, optionIds })` (combination, then option, then variant, then product: the same
order as illustrations), `orderLineName(line)` (the line's own, or its product's for an older line),
`countedLineName(quantity, name)` («Estrella», «2 Estrelles», «2 × Patates xips»), `lineNameFor(quantity, name)` («Falta
1 Estrella») and `suggestPlural`. `priceLine` returns the pick's `lineName` and `otherPicks` too.

### The card entries (quina's cloud, D403) and price labels (comandes ADR 0013, 6aebd48)

```ts
await client.updateMenuEntry({
  eventId,
  entryId,                              // the card entry
  secretKey: env.COMANDES_SECRET_KEY,   // csk_…, scoped to the card products
  patch: {
    prices: { variants: [{ variantId, priceCents: 750 }] }, // absolute; a card entry has one variant
    priceLabel: 'Des de la Quina 3',                          // with the prices; null takes it off
    availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' }, // or { kind: 'available' }
  },
});
```

`audience: 'customers'` (comandes 18b3e12, D496) puts it off sale to customers only: a customer's order for it is
refused (`unavailable` with the reason), a member's goes through as if it were available; without it, off sale to
everyone. `{ kind: 'available' }` clears either. A phone reads both as unavailable (`Availability`'s `audience?`, an
open enum).

Values are absolute, so sending the same again is harmless, and the whole PATCH is one change (one
`menu.entry_updated`): a reader never sees a new price with an old label. The variant id is in the entry (`getMenu`),
or the cloud's setup data. `MenuEntry.priceLabel?` («Des de la Quina 3», at most `MAX_PRICE_LABEL_LENGTH` 40) says why
it costs this now; comandes gives it no meaning, and keeps it on each line sold at it (`MenuEntryLine.priceLabel?`).
The phone sends each line's `expectedPriceLabel` (the label it showed, `null` for none): a label that changed since,
even at the same price, is refused with `priceChanged` and `lines: PriceChangedLine[]` (`lineIndex`, `menuEntryId`,
`unitPriceCents`, `priceLabel?` now). `priceCart` does the same check (`relabelledLines`).

### Where the customer is, and a pickup brought (comandes ADR 0014, 18b3e12)

A pickup can say where the customer will be: `HandoverInput` `{ kind: 'pickup', destination?: DestinationInput }`
(`{ kind: 'table', tableId }` or `{ kind: 'place', place }`, as a delivery's; an unknown table is 422 `unknownTable`),
read back as `Handover` `{ kind: 'pickup', destination?: DeliveryDestination }` (with `tableLabel`). quina's Cistella
always sends it (D499). If the customer doesn't come, a member brings it (`POST …/bring`, members only): the order
becomes `{ kind: 'delivery', destination, fromPickup: { memberId, at } }`, keeping its number, payment choice and
lines; the customer's stream and the webhooks get `order.updated` with `change.type` `order.handover_changed` (an
`EVENT_LOG_TYPES` value), then the usual delivery events (`order.taken`, at the same `at` when the member took what was
ready in the same step), and the public stream's ready board `gone`. `broughtAfterWaiting(order)` (order-stage.ts,
comandes's own rule) says whether to say «No t'hem vist»: a line that wasn't collected had waited ready a minute
(`MISSED_AFTER_MS`) or more before the switch.

## The streams

Over fetch, not `EventSource`, so the client key and the token go in headers and no stream ticket is needed.

```ts
// Svelte 5: one stream per component, closed with it.
$effect(() => {
  const stream = client.streamCustomerOrders({
    eventId,
    customerToken,
    lastEventId: saved.lastEventId,       // optional: resume after a reload
    handlers: {
      onEvent: (event) => {
        switch (event.type) {
          case 'snapshot': return replaceOrders(event.orders);            // the first connection, or after too long away
          case 'unknown': return;                                          // a type this client doesn't know
          default: return upsertOrder(event.order, event.type);            // 'order.ready', 'order.taken'…: the whole order
        }
      },
      onStatus: (status) => { connection = status.kind; },               // connecting | live | retrying | stopped
    },
  });
  const wake = (): void => stream.retryNow();
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', wake);
  return () => {
    removeEventListener('online', wake);
    document.removeEventListener('visibilitychange', wake);
    stream.close();
  };
});
```

- **The public stream** (`streamEvent`): `snapshot` (the event's state, the ready board and `venueMapVersion?`: fetch
  the menu again too, the snapshot doesn't carry it; nor does any stream carry a change to the quick picks alone; and
  the tables when `venueMapVersion` is newer than the phone's copy), `event.updated`, `menu.entry_updated` (the whole
  entry), `menu.entry_removed`, `menu.category_updated` (the whole category, when its name, order, tone or icon changes
  in comandes's catalog, comandes 9aa17bc: replace yours by id, ignore an id you don't hold; sent only while customers
  see an entry in it), `ready_board.updated` (with the `change`: chime on `ready`), `venue_map.updated` (`version`: read
  the tables again), and `unknown`. A comandes deployed before the venue map sends neither
  `venueMapVersion` nor `venue_map.updated`, and the rest reads as before.
- **A customer's stream** (`streamCustomerOrders`): `snapshot` (every order of theirs), then `order.created`,
  `order.placed`, `order.ready`, `order.taken`, `order.handed_over`, `order.cancelled`, `order.payment_updated`,
  `order.expired`, `order.updated`, each with the whole order; and `unknown`. A part ready, ready no more, or handed
  over while more is to come is `order.updated`; the whole order's moves are only `order.ready`, `order.updated` (ready
  no more) and `order.handed_over`.
- **Order and gaps:** events arrive in seq order and replays are dropped. A reconnect sends `Last-Event-ID`, and
  comandes sends what was missed, or starts over with a snapshot when it can't. A message that doesn't parse makes the
  client start over itself (a fresh connection, so a snapshot), so nothing is silently missed.
- **Reconnects:** exponential backoff with full jitter (1 s, capped at 30 s, or the server's `retry:`), reset after a
  connection that lasted 10 s; a connection silent for 45 s (comandes comments every 20 s) is dropped and opened
  again. `retryNow()` skips the wait, and on an open connection that has heard nothing for 25 s (`staleAfterMs`: a
  phone that slept, a network that came back) reconnects at once from the last event: call it on `online` and when the
  page is shown again. 401, 403, 404 and 204 stop the stream (`stopped` with the problem); 408, 429 and
  5xx are retried. It never polls.
- `lastEventId` (the last seq) can be kept and passed back to resume after a reload.

## The rules (pure, comandes's own)

| Function | What |
|---|---|
| `resolveIllustration(entry, { variantId?, optionIds })` | The most specific illustration: a combination (the most picks wins), then an option (in the groups' order), the variant, the product, else `{ level: 'placeholder' }` (draw your own). The same rule as @comandes/domain's |
| `priceLine(entry, line, lineIndex?)` | `{ ok, value: { unitPriceCents, totalCents, illustration, lineName, otherPicks, priceLabel? } }` or `{ ok: false, problem }`: comandes's checks in its order (quantity, visibility, availability, variant, a sold-out variant, options known and once, each group's min and max, sold-out options, the note), with the problem comandes would answer |
| `priceCart(entryOf, lines, expectedTotalCents?)` | The cart's total, with each entry's stock counted across its lines, then the shared stock items as far as the phone knows them (`stockShortage`), then the expected total and each line's `expectedPriceLabel` (`priceChanged` with `lines`) |
| `resolveLineName`, `orderLineName`, `countedLineName`, `lineNameFor`, `suggestPlural` | Line names (line-name.ts, ADR 0011), above |
| `broughtAfterWaiting(order)`, `MISSED_AFTER_MS` | A pickup brought after something of it waited ready a minute: «No t'hem vist» (ADR 0014) |
| `lineStage(order, line)`, `linesToBring`, `linesToTake`, `linesTakenBy(order, memberId)`, `latestTaken`, `withTakenLines`, `isLineReady`, `isLineHandedOver` | Where each line stands (order-stage.ts, ADR 0010 and 0012), above |
| `relabelledLines(inputs, priced)` | The lines whose `expectedPriceLabel` isn't their entry's label now (ADR 0013) |
| `checkAdd(entry, { variantId, optionIds, inCart, stockUsed })` | `{ ok: true, maxQuantity }` or why not: `soldOut`, `unavailable` (`reason?`), `noneLeft` (`remaining`: the entry's count, or a stock item's), `variantSoldOut`, `optionSoldOut`, `unknown`. `stockUsed`: `stockUse(entryOf, otherLines)` |
| `stockUse(entryOf, lines)`, `stockRoom(entry, pick, used)`, `stockShortage(entryOf, lines)` | Shared stock items (stock.ts, comandes d31d68b): what lines take from each item, how many more of a pick fit beyond that («Queden 3» Nestea and a Refresc · Nestea in the cart: 2 more Combinats with Nestea), and the first claim of an order that doesn't fit, in comandes's order. Nothing known (more than 5 left): no limit |
| `hasPickOnSale(entry)`, `entryLeft(entry)` | Whether a whole pick is still on sale (else the row reads «Esgotat»); «Queden N» of an entry (a limited count, or its only variant's) |
| `quickPicks(entry)`, `wholePick(entry, pick)`, `pickKey(entry, pick)` | The entry's `suggestions` still whole and on sale («Gintònic», «Roncola»), and a pick's key to tell which one is picked now (suggestions.ts) |
| `isOnSale(availability)` | `available` or `limited` |
| `orderingBlock(eventState)` | `eventNotOpen`, `orderingPaused` (`message?`), or `null` |
| `openUnpaidBalances(orders)`, `canPayAtHandover(limits, balances, totalCents)` | Whether «Pagar quan m'ho portin» can be offered (orders paid now don't count) |
| `startsOnHold(payFirst, { totalCents, openUnpaidBalances })`, `collectedWhereTheyAre(handover)`, `paidFirst(order)`, `changeToBring(payment, balanceCents)`, `likelyCash(amountCents)` | Collecting before preparing (pay-first.ts, comandes ADR 0018 at b7981dc): whether an order to pay at the handover starts on hold (said before ordering; never for only cards, the caller knows), whether a member comes to collect it or it's paid at the bar, whether «Pagada» is a step (held, or let through by its payment), the change a member brings, and the notes a customer is likely to pay with (at most three) |
| `fromPriceCents(entry)`, `showsVariants(entry)` | «des de 3,50 €»; a single variant isn't shown |
| `landmarkIcon(icon)`, `LANDMARK_ICONS` | Which icon a landmark shows (venue.ts: comandes's rule, with the new `prizes`): `bar`, `stage`, `prizes`, `entrance` or `wc` when its free-text `icon` names one in English or Catalan (`barra`, `escenari`, `premis`/`premi`/`prize`, `entrada`/`porta`, `lavabos`…), ignoring case and spaces around it; otherwise `pin` |
| `bizumPhone(typed)`, `formatBizumPhone(e164)`, `bizumPhoneEnding(e164)`, `BIZUM_REQUEST_TTL_MS` | A Bizum number as typed, in E.164 or `undefined` (bizum.ts, comandes's own rule): a Spanish 6 or 7 and 8 digits (700 000 000 too), with or without `+34`, `0034` or `34`, spaces, dashes, dots, brackets; from abroad with `+` or `00` and the country code. Shown as «600 00 00 01»; the ending «001». Bizum waits 4 minutes. The request limits are the API's |
| `isTableId(text)`, `TABLE_ID_PATTERN` | The `/26/t/<tableId>` link's last part: 5 lowercase Crockford base32 characters (D406) |
| `isCustomerToken(text)` | `ct_` and 32 base32 characters |
| `LIMITS` | Lines per order 50, quantity 99, options per line 30, a note 140, a name 40, a place 80, an unavailable reason 40, a table label 24, a price label 40 |

## Webhooks (quina's cloud)

`WebhookPayloadSchema` reads a webhook body (`{ type, timestamp, eventId, seq, data }`): order types with
`data.order` (`OrderSummary`: `customerId?`, `number?`, `status`, `handover`, `paymentState`, `refunded`,
`totalCents`, `balanceCents`, `takenAt?`, `reason?`, `updatedAt`, `version`), `menu.entry_updated`, `event.updated`,
`webhook.test`, and `unknown` (acknowledge and skip). Since comandes 6aebd48 an order webhook also carries
`data.change` (`OrderChange { type, lineIds }`): `type` is the event log entry behind it (`EVENT_LOG_TYPES`, an open
enum), finer than the webhook's own type (`order.ticket_ready` for a part ready, `order.lines_handed_over` for a part
handed over, `order.taken`, `order.line_removed`…), and `lineIds` the lines it touched (every line for a new order,
none for money or status only). Use `change` to decide what to tell the customer, and still read the order (with the
`csk_`) for names before acting. Verify it first with `verifyWebhook` from webhooks.ts; drop duplicates by
`webhook-id` and stale updates by the order's `version` (and the `seq`).

## Customer proofs (quina's cloud)

`customerProof(proofKey, eventId, customerId)` and `verifyCustomerProof(proofKey, eventId, customerId, proof)`
(customer-proof.ts, comandes 1c59a49): `base64url_nopad(HMAC-SHA256(cpr_ key, "<eventId>.<customerId>"))`, 43
characters. comandes gives the phone its proof with its customer; the phone sends both to the cloud, which verifies the
proof with its `cpr_` key (constant time, anything malformed false) before linking pushes to that customer.

## Bundle cost

zod/mini, not zod: the client with its schemas and rules is 18.7 KB gzip in a browser bundle (esbuild, minified), against
36.0 KB with classic zod (measured 30 Nov). Use `zod/mini` in the player's own code too (the lint refuses `zod` in
browser code), or both builds ship. The ordering code is worth a dynamic `import()` when the bar corner first opens.

## Settled with comandes-98

What the contract once left open, and how comandes settled it (the mock does the same):

1. **The capture method:** `PublicEvent.stripe.captureMethod` is `automatic_async` (comandes 0a217cc); Elements gets it.
2. **The payment methods:** `PublicEvent.stripe.paymentMethodConfiguration` (`pmc_…`, comandes 981adcd) is the Payment
   Method Configuration of every online intent (card, Apple Pay and Google Pay only); both Elements groups get it.
3. **Pausing and closing:** pausing leaves orders awaiting payment to expire as usual; closing the event expires them
   (`order.expired`).
4. **Webhooks** come at least once, in no guaranteed order: dedupe by `webhook-id`, drop stale ones by the order's
   `version`. `order.created` is on the customer stream only; a pay-now order's first webhook is `order.placed`.
5. **Idempotency keys** are scoped to the operation and the caller (the customer token, or the client key for a first
   order), kept 24 h; the same key with another body is 422.
