# comandes mock

A local comandes (D401) for development, UI tests, the e2e and the final verify: the `/v1` operations quina uses, as
comandes's contract has them (packages/comandes's schemas validate what comes in, and its rules price the orders),
both streams, webhooks to quina's cloud, an optional Stripe test mode, Redsys with a fake bank page and Bizum from the
app's own page, and a control API for what members and managers do. Node only (`node:http`), no packages beyond the repo's.

```sh
npm run comandes:mock -- --port 8710
node tools/comandes-mock/main.ts --port <p> [--webhook-url <url> --webhook-secret <whsec_…>]
  [--stripe [--stripe-publishable-key-file <file>] [--stripe-payment-method-configuration <pmc_…>]]
  [--expire-after-sec <n>] [--design-dir <comandes/design>]
  [--payment-provider stripe|redsys|redsys-bizum|none] [--card-form] [--saved-cards] [--saved-card-outcome paid|confirm|pending|refused|forgotten]
  [--bizum-answer-sec <n>] [--bizum-ttl-sec <n>] [--bizum-lapse-sec <n>] [--pay-later-sec <n>] [--pay-first never|always|<cents>] [--ask-cash-amount always|afterOrdering|never]
```

| Flag | |
|---|---|
| `--port` | Default 8710. It listens on localhost only. |
| `--webhook-url`, `--webhook-secret` | Send comandes's webhooks there, signed per Standard Webhooks with that `whsec_` secret (e.g. a local cloud's `http://localhost:8787/hooks/comandes`). |
| `--stripe` | Real Stripe **test-mode** PaymentIntents through the logged-in Stripe CLI (below). Without it, payments are fake: the control API pays. |
| `--stripe-publishable-key-file` | A file with the sandbox's `pk_test_…` (bare, or a `STRIPE_PUBLISHABLE_KEY=pk_test_…` line). Without it, `--stripe` reads `STRIPE_PUBLISHABLE_KEY`. |
| `--stripe-payment-method-configuration` | The sandbox's Payment Method Configuration (`pmc_…`) the event hands out and the intents use, as comandes's own (card, Apple Pay, Google Pay). Without it, the sandbox's default configuration, read through the CLI at the start. |
| `--expire-after-sec` | How long an order paid now waits for its payment (default 900, comandes's 15 minutes). |
| `--payment-provider` | Who takes «Pagar ara» (below, «Redsys and Bizum»): `stripe` (default, as before), `redsys` (Redsys's page), `redsys-bizum` (and Bizum from the app's own page, comandes's default where Redsys is), `none` (no online payment). |
| `--saved-cards` | With `redsys` or `redsys-bizum`: Redsys keeps cards for later payments (`redsys.savedCards: true`; below, «The card the bank keeps»). |
| `--card-form` | With `redsys` or `redsys-bizum`: the card is typed on the app's own page, in the mock's fake of Redsys's frame (`redsys.cardForm: true`; below, «The card typed on our page»). |
| `--saved-card-outcome` | What a payment with the card kept answers (default `paid`): `paid`, `confirm` (the fake page as 3-D Secure), `pending` (paid `--bizum-answer-sec` later), `refused`, `forgotten` (refused, the card dropped). |
| `--bizum-answer-sec` | When a Bizum request is approved or rejected in the «bank's app» (default 5, comandes's fake). Fractions allowed, for the e2e. |
| `--bizum-ttl-sec` | Bizum's wait: `sent.expiresAt` (default 240, Bizum's 4 minutes). |
| `--bizum-lapse-sec` | When an unanswered request fails («no s'ha acceptat a temps»): default an eighth after the TTL (270, comandes's 4½ minutes). |
| `--pay-later-sec` | «Paga més tard» on the fake page: confirmed this long after the return (default 90, past the player's 60 s «Encara no ens ha arribat»). |
| `--pay-first` | The event's `payFirst`: orders to pay at the handover held until they're paid: `never`, `always`, or past what the phone owes in cents (`2000`). Default `above` 5000, comandes's. |
| `--ask-cash-amount` | The event's `askCashAmount` (comandes 21f4993): where a customer paying cash is asked which notes and coins, `always` (default), `afterOrdering` or `never`; `POST /_mock/event { "askCashAmount" }` switches it live (`event.updated`). |
| `--design-dir` | comandes's `design` folder, whose `illustrations/` and `icons/` it serves (default: `../comandes/design` beside quina's main checkout). Missing: the images are 404s. |

It prints its keys and ids. The API is `http://localhost:<port>/v1`; the event id, the keys and the seeded ids are
in [seed.ts](seed.ts) (`SEED`, `MOCK_CLIENT_KEY`, `MOCK_SECRET_KEY`, `MOCK_PROOF_KEY`) and at `GET /_mock`.

- **Client key** (`Comandes-Client`): `cpk_qv1nam0ckc11entkey00000000000000`.
- **Secret key** (`Authorization: Bearer`): `csk_qv1nam0cksecretkey00000000000000`, scoped like quina's cloud's: it may
  change the prices (and price labels), availability and sold-out options of the two card products' entries, and read
  every order.
- **Proof key** (`cpr_`, what comandes hands quina's cloud): `cpr_qv1nam0ckpr00fkey000000000000000`. Every customer
  the mock issues (`POST …/customers`, a first order's `customer`) carries its `customerProof`, signed with it
  (packages/comandes/customer-proof.ts), and `GET …/customers/me` (the client key and the token) gives it again. A
  local cloud checks the proofs with this key.
- **CORS:** `http://localhost:*`, `http://127.0.0.1:*` and `https://quina.barrakudesbegur.org`, preflights cached a
  day (`Access-Control-Max-Age: 86400`).

## What's seeded

One open event, «Quina Musical 2026 (mock)», with a placeholder seller (no real NIF or address), a high unpaid ceiling
(10 orders, 1000 €, comandes's ceiling: since ADR 0018 customers may order anything to pay at the handover), and the Quina's real menu as comandes's staging has it (comandes 18b3e12's `apps/api/src/seed/quina.ts`),
in its order, in the three categories the organizers asked for (D495):

- **Begudes** (tone `drink`, the glass icon `icon-copa`): Aigua 1,50 €; Refresc 2 € (Fanta Llimona, Fanta Taronja,
  Coca-Cola, Coca-Cola Zero, Nestea, Aquarius, Red Bull); Clara 2,50 €, Birra 2,50 € (Estrella,
  Daura) and Vi blanc 3 €, each with its own tone `beer`; Combinat 5 € (Alcohol: Ginebra, Rom, Vodka, Jäger, Whisky;
  Amb què?: Coca-Cola, Coca-Cola Zero, Fanta Taronja, Fanta Llimona, Nestea, Tònica, Red Bull +1 €), with six named
  combinations in order: Gintònic, Roncola, Vodka llimona, Whisky-cola, Vodka Red Bull, Jäger Red Bull
  (their line names; the quick picks are labelled with the singular); Xarrup 2 € (Què?: the five spirits). Combinat and
  Xarrup have the tone `mix`. (An entry's `tone` is comandes's card colour; quina reads it and doesn't use it.)
- **Menjar:** Patates xips 1,50 € (Ruedas, Caseras), Barreja de fruits secs 1 €, Crispetes 1 €, Palitos, fuet i formatge
  4 €, Bikini 3,50 € (Pernil, Formatge, Nutella, Pernil i formatge).
- **Cartrons:** Cartró normal 15 €, Cartró especial 5 €, one variant each (`SEED.cards`), at the «Cartrons» station,
  which prepares nothing: a card's ticket starts ready (`SEED.stations`).
- **Shared stock items** (`SEED.stock`): Nestea 25 and Red Bull 48, each linked to the Refresc's variant and the
  Combinat's mixer, so both take from one count.
- **Tables:** the Quina's venue map, version 1, no areas. 25 rectangular tables A1–E5 (D406 ids in `SEED.tables`;
  `k7m2q` is B3 and `3hx9d` D4, which the e2e uses): columns A–E from left to right, rows 1–5 from the top, each 56 ×
  52 map units, unturned, centred at x 40, 110, 180, 250, 320 and y 90, 142, 194, 246, 298, so a column's five tables
  touch (one long table). The map is 360 × 388, with three landmarks drawn as bands (centre, size): «Premis» (icon
  `prizes`, 92, 28, 168 × 40) and «Escenari» (`stage`, 268, 28, 168 × 40) above the tables, «Barra» (`bar`, 180,
  360, 344 × 40) below. `GET …/tables` has the list (`id`, `label`, sorted by label) and the `map`.
- **Legal texts** (`GET …/legal`, comandes c84b762's shape, `seedLegal()`):
  «sale» (the placeholder seller's facts, the conditions, a muted note) and «privacy», as plain blocks and spans.

Categories carry comandes's tones (and «Begudes» its token icon); entries their sticker illustrations. No note is allowed, as on
staging.

**Line names** (comandes ADR 0011), singular / plural, as comandes 6aebd48's seed has them:

| Product | Its own | Its variants, options, combinations |
|---|---|---|
| Aigua | Aigua / Aigües | |
| Refresc | Refresc / Refrescos | Fanta de llimona / Fantes de llimona, Fanta de taronja / Fantes de taronja, Coca-Cola / Coca-Coles, Coca-Cola Zero / Coca-Coles Zero, Nestea / Nestees, Aquarius (no plural), Red Bull / Red Bulls |
| Clara | Clara / Clares | |
| Birra | Birra / Birres | Estrella / Estrelles, Daura / Daures |
| Combinat | Combinat / Combinats | each spirit: Combinat de ginebra / Combinats de ginebra (rom, vodka, Jäger, whisky); the mixers have none; the combinations: Gintònic / Gintònics, Roncola / Roncoles, Vodka llimona / Vodkes llimona, Whisky-cola / Whisky-coles, Vodka Red Bull / Vodkes Red Bull, Jäger Red Bull / Jägers Red Bull |
| Xarrup | Xarrup / Xarrups | each spirit: Xarrup de ginebra / Xarrups de ginebra, … |
| Vi blanc | Vi blanc / Vins blancs | |
| Patates xips | Patates xips (no plural) | Patates Ruedas, Patates Caseras (no plural) |
| Barreja de fruits secs | Barreja de fruits secs / Barreges de fruits secs | |
| Crispetes, Palitos, fuet i formatge | none: the product's name, no plural («2 × Crispetes») | |
| Bikini | Bikini / Bikinis | Bikini de pernil / Bikinis de pernil, Bikini de formatge, Bikini de Nutella, Bikini de pernil i formatge (and their plurals) |
| Cartró normal, Cartró especial | Cartró normal / Cartrons normals, Cartró especial / Cartrons especials | |

So a Birra · Estrella line is «Estrella», a Combinat of rom with Fanta Taronja «Combinat de rom» with `otherPicks`
«Fanta Taronja», a Ginebra + Tònica «Gintònic».

## What it does

As comandes's spec and contract say: an order checks the event (open, not paused), the table, the lines (comandes's
rules: variant, options and their groups' min and max, sold-out options, notes), the stock across lines, the expected
total (`priceChanged`), each line's `expectedPriceLabel` when sent (ADR 0013: a label other than the entry's now, `null`
for none, is `priceChanged` with `lines`, each `{ lineIndex, menuEntryId, unitPriceCents, priceLabel? }` as it is now,
409), and for paying at handover the unpaid limits. An entry `unavailable` is refused to customers (`unavailable`, 409, with
its `menuEntryId` and `reason`), with or without `audience: 'customers'` (D496: off sale to customers only, members still
sell it; the mock has no member ordering, so it only keeps the field): the PATCH (and the control API) stores it as
sent, the menu and the public stream carry it, and `{ kind: 'available' }` clears it. A placed line keeps its `lineName`, its `otherPicks` (packages/comandes's
`priceLine`, `resolveLineName`) and the entry's `priceLabel` when it has one. The card entries' PATCH (and the control
API's) takes `priceLabel` (trimmed, 1–40 characters; `null` takes it off) with the prices, as one change: one
`menu.entry_updated`. The shared stock items as comandes d31d68b keeps
them ([stock.ts](stock.ts)): the menu shows each linked variant and option `soldOut` and, at 5 or fewer left,
`remaining`; an order takes its claims all or nothing in its lines' order, refused with `soldOut` (`variantId`,
`stockItemId`) or `optionSoldOut` (`stockItemId`, `remaining`, `requested`) with the exact count; a cancelled or
expired order gives back what it took, and every entry linked to a changed item is sent as `menu.entry_updated`. The
quick picks (`suggestions`): the catalog's combinations that make a whole pick on sale, in their order, at most 4 (the
mock doesn't rank them by the night's orders, as comandes does once a pick has 3). Stock is taken when the order is created and given
back when it's cancelled or expires. Numbers go 1–99 skipping the ones open orders hold (100 up when all are held).
Pay-now orders await their payment and expire. A customer cancels while it's awaiting payment or placed (what they
paid on the phone is refunded; an order also paid at the bar gets `cancelNeedsBar`). Paying now under Stripe's 0,50 €
(an order, or an online payment's balance) is `amountTooLow` (`minimumCents: 50`); no seeded item is that cheap, but a
card entry PATCHed to under it is. Idempotency keys replay, refuse
reuse with another body (`idempotencyKeyReused`) and in-flight duplicates (`idempotencyKeyInUse`); `If-Match` is
required to cancel.

**Collecting before preparing** (comandes ADR 0018, b7981dc): `POST …/orders/<id>/pay-at-handover` places an order
awaiting its payment, to pay at the handover (its number, the stock it held, `order.placed`), works while ordering is
paused, gives back as it is one placed or paid meanwhile, and cancels its open try, whose money still pays the order if
it comes (pay on the fake bank page left open). The event's `payFirst` is comandes's default, `above` 5000, as on its
staging: an order to pay at the handover that takes what the phone owes (its other open orders too) past 50 € carries
`hold { at }` (never only cards): «ready» and «taken» are refused (`invalidTransition`), and a held pickup is on no ready
board, until it's paid (the hold goes by itself, with `releasedAt`) or a member lets it through (`releasedAt` too,
unless within a minute of holding it: a slip undone, as comandes 4e997f2); the webhooks' summary says `held`.
`handoverPayment` is kept on the order (`POST …/orders`, pay-at-handover, `PUT …/orders/<id>/handover-payment` `{
handoverPayment }` until it's paid, null clears it).

**In parts** (comandes ADR 0010, 1cf646e): each line carries `readyAt` (a card's, at «Cartrons», from the moment it's
placed) and `handedOver` (`{ memberId, deviceId, at }`, the mock's member); the status follows the lines (`ready` once
everything still to hand over is ready, `handedOver` with the last part, `handedOverAt` its time); `tickets` list only
the lines still to hand over, and a ticket with nothing left goes. A part ready, ready no more or handed over while
more is to come is `order.updated` on the customer stream and the webhooks; the whole order's moves only `order.ready`,
`order.updated` (ready no more) and `order.handed_over`. A customer can't
cancel once any line is handed over, nor once it's ready: `forbidden` (`action: 'order.cancel'`), as comandes. A
cancelled order gives back only the stock of the lines not handed over (shared stock items too). The ready board lists
a pickup as ready while any part of it waits at the bar (oldest ready first). One difference: an order whose only lines
are ready from the start (cards alone) stays placed until `/ready`, where comandes makes it ready at once.

**Lines taken by members** (comandes ADR 0012, order-machine.ts at 6aebd48): each ready line carries `taken`
(`{ memberId, at }`); the order's `taken` is the latest among the lines still to hand over (`latestTaken`), and goes when
nobody carries any of them. A take marks the ready lines nobody carries (or the ones named); with none, it moves to
the member those others carry. A handover keeps `taken` on the lines handed over (who brought them), and takes it off
the lines the handing member carried and didn't hand over; what other members carry stays theirs. A line ready no more
loses its `taken`.

**Pickups with where the customer is, brought instead** (comandes ADR 0014, 18b3e12): a pickup may say where the
customer will be, `handover: { kind: 'pickup', destination?: { kind: 'table', tableId } | { kind: 'place', place } }`,
resolved as a delivery's (a table keeps its label as it is now, `{ kind: 'table', tableId, tableLabel }`; an unknown one
is `unknownTable`, 422; a place is trimmed, 80 characters at most); left out, the order's handover is `{ kind: 'pickup' }`.
A member who brings it instead (`/bring` below) turns it into `{ kind: 'delivery', destination, fromPickup: { memberId,
at } }`: its number, payment choice, lines and their marks, and status stay; its version goes up once. Its number leaves
the ready board (a delivery is never on it).

**What changed:** every order webhook's `data` carries `change: { type, lineIds }` (comandes's): `type` the event-log
entry behind it (`order.placed`, `order.ticket_ready` for a part ready, `order.ready`, `order.ticket_unready` /
`order.unready`, `order.taken`, `order.handover_changed` for a pickup brought instead, `order.lines_handed_over` for a part, `order.handed_over`, `order.cancelled`,
`order.expired`, `order.payment_updated`), and `lineIds` the lines whose marks (ready, handed over, taken, removed,
given away) moved (comandes's `changedLineIds`: every line for a new order, none for money or the status alone). The
customer stream still sends whole orders.

Every change appends to the event log: the streams send it (a reconnect with `Last-Event-ID` gets
what it missed, a connection that can't resume starts with a snapshot, the public one with `venueMapVersion`; a
comment every 20 s), and so do the webhooks (one at a time in seq order, the same `webhook-id` on every retry, retried
after 1, 2, 5, 10 and 30 s). A venue map change is `venue_map.updated` on the public stream and no webhook, and a
category change `menu.category_updated` (no webhook either).

## Redsys and Bizum

As comandes fd68a91 (its ADR 0017 and docs/plan-bizum-rtp.md), with a fake bank instead of Redsys:

```sh
npm run comandes:mock -- --payment-provider redsys-bizum                       # Bizum from the app's page, and the card on the bank's
npm run comandes:mock -- --payment-provider redsys                             # the bank's page only (Bizum there)
npm run comandes:mock -- --payment-provider redsys-bizum --bizum-answer-sec 1 --bizum-ttl-sec 3 --pay-later-sec 2   # e2e speed
curl -X POST localhost:8710/_mock/payment-provider -d '{"provider":"stripe"}'   # a manager switches mid-way
```

- **The event:** with Redsys, `GET …/events/<id>` has `redsys: { livemode: false, bizumRequest }` beside `stripe` (the
  fallback); with `none`, neither (paying now is `paymentProviderUnavailable`). `POST /_mock/payment-provider` switches
  it at any time and the public stream says `event.updated` (read the event again); `/_mock/reset` goes back to the
  `--payment-provider` the mock started with. After a switch to Stripe, any Redsys call (an order with
  `paymentProvider: 'redsys'`, `…/payment-redirect`, `…/bizum-request`) is `paymentProviderChanged` `{ provider:
  'stripe', reason: 'switched' }` (409); orders that name no provider still pay with Stripe.
- **An order on the bank's page:** `createOrder` with `paymentChoice: 'payNow'`, `paymentProvider: 'redsys'` and a
  `returnUrl` (on `http://localhost:*`, `http://127.0.0.1:*` or `https://quina.barrakudesbegur.org`, else
  `validation`) awaits payment with a pending payment (`provider: 'redsys'`, a 12-character `redsysOrder`) and answers
  `redirect` (`url` the fake page, `expiresAt` 15 minutes or the order's expiry). `POST …/payment-redirect` makes
  another try: a pending try for the same amount and `returnUrl` is handed out again, else every pending phone payment
  is cancelled (superseded) and a new one made.
- **The fake page** (`GET /bank/pay/<ref>`): «Banc Sabadell (fals)», the amount, and three buttons, each a form post
  that answers 303 to `returnUrl` with `payment` and `orderId` set in its query (its own query kept):
  - **«Paga»:** the payment succeeds and the order is placed with its number (`order.placed` on the customer stream
    and the webhooks, as a Stripe payment), then `payment=ok`;
  - **«Cancel·la»:** the try fails («Cancel·lat a la pàgina del banc»), the order still waits, then `payment=ko`;
  - **«Paga més tard»:** `payment=ok` at once, but the payment is confirmed only after `--pay-later-sec`.

  A try that's done (paid, failed, superseded, expired) shows what became of it, and its buttons go back to the page.
  Without a `returnUrl` the customer lands on `/bank/returned`. In Playwright: `page.goto(redirect.url)`, then click the
  button by its name.
- **Bizum from the app's page** (`POST …/bizum-request` `{ phone, returnUrl? }`, with `redsys-bizum`): the number is
  checked as comandes does (`bizumPhone`; not a mobile: `validation`), then the fake Bizum answers by its **last
  digit**:

  | Last digit | Answer | Then |
  |---|---|---|
  | 1 | `sent` | rejected in the «bank's app» after `--bizum-answer-sec`: the payment `failed` |
  | 2 | `sent` | never answered: `failed` at `--bizum-lapse-sec` with «Bizum: no s'ha acceptat a temps» |
  | 3 | `redirect`, `noRequestToPay` | the fake page on Bizum, with the number |
  | 4 | `redirect`, `backup` | the fake page on Bizum (Bizum's own confirmation) |
  | 9 | `notBizum` | nothing created |
  | anything else (`600 00 00 05`, `700 000 000`) | `sent` | approved after `--bizum-answer-sec`: the order placed |

  `sent.expiresAt` is now plus `--bizum-ttl-sec`. The try is on the order's `payments` (`method: 'customerPhone'`,
  `provider: 'redsys'`, `bizumRequest: true`, `status` `pending`, then `succeeded` or `failed`, `createdAt`) when you
  `GET` it, superseding the pending ones. With `redsys` (no `bizumRequest`) every request is `redirect`, `unavailable`.
- **The limits** (the per-order ones of comandes's `BIZUM_LIMITS`): 3 requests per order, whatever came of them
  (the fourth: `rateLimited`, `retryAfterSeconds` 86400), and a resend within 20 s of the last `sent` one while it
  still waits (`rateLimited` with the seconds left; also `Retry-After`). comandes also limits per number (4 in 15
  minutes, 15 a day) and per customer (8 an hour); the mock doesn't, so tests can reuse numbers.
- **What the streams carry:** a payment try (made, refused, lapsed, superseded) moves the order's `version` but is
  members-only in comandes, so neither stream nor the webhooks carry it: read the order. Only the order turning paid is
  sent (`order.placed`, or `order.payment_updated` for an order placed already).
- **Refunds:** a customer cancelling an order paid on Redsys gets a refund with `route: 'redsys'`, `succeeded` at once.
- `/_mock/orders/<id>/pay` still pays the pending try (a page try or a Bizum request) at once, without `--stripe`.

## The card the bank keeps (pay-by-reference)

comandes's «keep the card» (bac4c63, the contract at 8cd097e): `npm run comandes:mock -- --payment-provider
redsys-bizum --saved-cards [--saved-card-outcome refused]`.

- **The switch:** `redsys.savedCards` in the public event (`POST /_mock/payment-provider` takes `"savedCards": true`).
  Off, `GET …/saved-card` and `…/saved-card-payment` answer `featureDisabled` and `saveCard` is ignored.
- **Keeping it:** `saveCard: true` on `createOrder` (Redsys, `payNow`) or on `…/payment-redirect` marks that try (the
  fake page says «El banc recordarà aquesta targeta»); once it's paid there (`Paga`, `Paga més tard`), the customer's
  card is `{ brand: 'visa', last4: '1234', expiry: '2049-12' }`. A redirect asked with `saveCard` never reuses one
  asked without.
- **Reading and forgetting:** `GET …/customers/me/saved-card` → `{ card }` (null for none); `DELETE` → 204, always.
- **Paying with it:** `POST …/orders/<id>/saved-card-payment` `{ browser, returnUrl? }` (Idempotency-Key): the order's
  checks, then `featureDisabled`, `notFound` (no card), and the answer the switch says: `paid` (placed at once),
  `confirm` (a fake page try: `Paga` comes back with `payment=ok`), `pending` (a pending payment, paid
  `--bizum-answer-sec` later), `refused` (`forgotten: false`, the try failed), `forgotten` (`refused` with `forgotten:
  true`, the card dropped).

## The card typed on our page (Redsys's frame)

comandes's card form (ADR 0021): `npm run comandes:mock -- --payment-provider redsys-bizum --card-form [--saved-cards]`.

- **The switch:** `redsys.cardForm` in the public event (`POST /_mock/payment-provider` takes `"cardForm": true`, or
  `"notListed"`: offered, but the frame is refused as by a bank that doesn't list the site, so the app goes to the bank's
  page by itself).
- **The form:** `POST …/card-form` → `CardForm`, whose `frameUrl` is the mock's fake frame (`/bank/card-frame`,
  [card-frame.ts](card-frame.ts)): the real one's fields and `postMessage` words, in the CSS it's sent.
- **Paying with it:** `POST …/orders/<id>/card-form-payment`, by the card's last digit: `1` `refused`, `2` `pending` (paid
  `--bizum-answer-sec` later), `5` `pending` too (Redsys never got it: it fails then, and no stream says so), `6` `pending` too (nobody can
  tell: it's let go then, still pending, and the order can be paid again), `4` `confirm` (a fake page try, as the bank's 3-D Secure), else `paid`; with `saveCard`,
  `confirm` instead of `paid`. A form used already is a `validation`. Any 13 digits or more, 4 for the expiry and 3 for the
  CVV will do.
- **While it's `pending`** the payment is `confirming`, and every other phone payment for the order gets `conflict`. The
  card kept does the same.

## The control API

| Request | What |
|---|---|
| `GET /_mock` | The API URL, the event id, the keys, the payment mode, the provider and the bank's timings, the seeded ids. |
| `GET /_mock/orders` | Every order, whole. |
| `POST /_mock/orders/<orderId>/ready` · `/unready` · `/taken` · `/handed-over` `{ "lineIds"?: ["lin_…"], "memberId"?: "mem_…" }` | A member's steps, the whole order or a part (comandes ADR 0010, 0012), as the mock's member (`mem_01kdgc5m0000000000000mock0`) or, for `taken` and `handed-over`, the `memberId` given. `ready`: the lines named, or every line still to hand over, get `readyAt` (ready already: harmless). `unready`: the lines named, or every ready line still to hand over but those ready from the start (a card), lose it and their `taken`. `taken`, on a delivery: the lines named (each ready and still to bring, else refused with its `lineId`), or the ready lines nobody carries (none: those others carry), get the member's `taken`; nothing new to take is harmless. `handed-over`: the lines named (any line still to hand over), or everything ready; the member's other lines lose their `taken`. A line handed over already, or not on the order, is refused (`invalidTransition` with its `lineId`). The status and the order's `taken` follow the lines. |
| `POST /_mock/orders/<orderId>/bring` `{ "tableId"?: "k7m2q", "place"?: "…", "take"?: true, "memberId"?: "mem_…" }` | «Portar-la» (comandes's `POST …/orders/{id}/bring`, ADR 0014): an open pickup (placed or ready) becomes a delivery to the table or place given (not both: `validation`), which replaces the pickup's own, else to the pickup's own (none: `validation` on `destination`, 400), `fromPickup` the mock's member (or `memberId`) and now. An unknown table is `unknownTable` (422). One step, as comandes commits it: the customer stream's `order.updated` with the whole order and the webhook `order.updated` with `change: { type: 'order.handover_changed', lineIds: [] }`; the public stream's `ready_board.updated` with `change: { kind: 'gone', number }`; then, with `take: true`, what's ready and nobody carries (as `/taken` with no lines) gets the member's `taken` with the same `at`, as `order.taken` on the stream and the webhooks (both entries then name the lines taken, and carry the same order, its version up once). Brought already: 200 with the order unchanged, nothing sent. A delivery from the start, or an order not open (awaiting payment, handed over, cancelled, expired): `invalidTransition` (409). |
| `POST /_mock/orders/<orderId>/cancel` · `/reject` `{ "reason"?: "…" }` | A member cancels, or the bar rejects (the reason is shown); paid phone payments are refunded. |
| `POST /_mock/orders/<orderId>/pay` | An order awaiting payment: the phone's payment succeeds (fake mode only). A placed or ready one: a member takes the rest in cash. |
| `POST /_mock/orders/<orderId>/expire` | An order awaiting payment runs out of time now, as at `--expire-after-sec` (its stock back, its intent cancelled, `order.expired`). |
| `POST /_mock/orders/<orderId>/hold` · `/release` | A member holds a placed order left to pay (`hold { at, memberId }`, `order.updated` with the change `order.held`), or lets it through (`order.released`). |
| `POST /_mock/entries/<entryId>` `{ "prices"?, "availability"?, "soldOutOptionIds"?, "priceLabel"?, "allowNotes"? }` | A manager's menu change, of any entry, as one `menu.entry_updated`: the PATCH's fields (`priceLabel: null` takes the label off) and whether it takes a note (no entry does on the real menu; the e2e turns it on to test the note), absolute (`prices: { variants: [{ variantId, priceCents }], options: [{ optionId, priceDeltaCents }] }`). |
| `POST /_mock/event` `{ "open"?, "paused"?, "message"?, "payFirst"?: { "mode": "never" \| "above" \| "always", "aboveCents"? (5000) } \| null, "askCashAmount"?: "always" \| "afterOrdering" \| "never", "unpaidOrderLimits"?: { "maxOpenOrders", "maxTotalCents" } }` | Open or close the event; pause or resume customer ordering; which orders to pay at the handover are held until they're paid (null: the event says nothing, as a comandes before ADR 0018); the unpaid ceiling. |
| `POST /_mock/payment-provider` `{ "provider": "stripe" \| "redsys" \| "none", "bizumRequest"?: true, "savedCards"?: true, "cardForm"?: true \| "notListed" }` | A manager switching who takes «Pagar ara» (above, «Redsys and Bizum»): `event.updated` on the public stream; the answer is the public event. |
| `POST /_mock/saved-card-outcome` `{ "outcome": "paid" \| "confirm" \| "pending" \| "refused" \| "forgotten" }` | What the next payments with the card kept answer (above, «The card the bank keeps»). |
| `POST /_mock/customers/<customerId>/saved-card` `{ "card": { "brand"?, "last4"?, "expiry" } \| null }` | Keeps a card for a customer straight away (or drops it), as if a payment had asked to; 404 for a customer the mock doesn't know. |
| `POST /_mock/venue-map` `{ "remove"?: ["<tableId>"], "rename"?: { "<tableId>": "<label>" } }` | A manager's change of the venue map: those tables go (from the list and the map; an order to one is then `unknownTable`), those are renamed (labels stay unique, 1–24 characters). Its `version` goes up by one, even with an empty body, the public stream sends `venue_map.updated`, and the answer is the new table list. Unknown ids are refused. |
| `POST /_mock/categories/<categoryId>` `{ "name"?, "sortOrder"?, "tone"?, "icon"? }` | A manager's change of a category in comandes's catalog (comandes 9aa17bc): its name, order, tone (`drink`, `beer`, `mix`, `food`, `card`; `null` takes it off) or icon (a name in comandes's design folder, `icon-refresc`, served at `/icons/<name>.svg`; `null` takes it off). The menu keeps its categories in their order, the public stream sends the category whole as `menu.category_updated` while customers see an entry in it, and no webhook goes. The same values again send nothing; an id the menu doesn't hold is `notFound`. The answer is the category. |
| `POST /_mock/stock/<stockItemId>` `{ "remaining": 2 }` | A manager counts a shared stock item (`SEED.stock.nestea`, `SEED.stock.redBull`): every entry linked to it shows it. |
| `POST /_mock/reset` | Back to the seed (the venue map too, version 1): the streams end (`event: done`) and reconnect to a snapshot. The orders still awaiting payment go, their intents cancelled (as when the mock stops), so the sandbox keeps none open. |
| `GET /_mock/webhooks` | The webhook deliveries: type, seq, the order, attempts, status, and the receiver's last status and answer (its first 500 characters). |

## Stripe test mode

Real test payments, in two commands (the CLI logged in to the Barrakudes sandbox once, with `stripe login`):

```sh
stripe whoami        # «Test mode … sandbox ● active»
npm run comandes:mock -- --port 8710 --stripe --stripe-publishable-key-file <file with pk_test_…>
```

`--stripe` calls Stripe through the **Stripe CLI** (`stripe post` / `stripe get`), which holds its own key: the mock
never reads, prints or stores a secret key, and leaves `STRIPE_API_KEY` out of the CLI's environment so the CLI uses its
login. The publishable key is public, but keep it out of the repo too (the orchestrator's is in its scratchpad's
`stripe-sandbox.env`).

- **At the start** it asks for the balance and goes on only if Stripe answers `livemode: false`.
- **PaymentIntents** in the shape comandes promises for the deferred-intent flow: the order's amount, `eur`,
  `automatic_payment_methods[enabled]` with the event's `payment_method_configuration`, `capture_method=automatic_async`, no `setup_future_usage`, the API pinned to
  `2026-10-28.endive`, an idempotency key per payment. They're cancelled when an order expires or is cancelled, and
  refunded when a customer cancels a paid one. `GET /v1/events/<id>` hands out the publishable key and the
  configuration (fake mode: `pk_test_mock` and `pmc_1QuinaMockCardsOnly`, which Stripe.js can't use).
- **Events:** it runs `stripe listen --forward-to localhost:<port>/stripe/webhook` itself (a child process, stopped with
  the mock), takes the `whsec_…` it prints, and checks each `Stripe-Signature` with it. It hears
  `payment_intent.succeeded`, `.payment_failed`, `.canceled` and `charge.refunded`, ignores intents it didn't make
  (the listener hears the whole sandbox), and reads the intent (or its refunds) back from Stripe before acting,
  because events come at least once and in any order: paid, the order is placed with its number; declined, it keeps
  awaiting payment with Stripe's reason (the customer may try again); cancelled, the order is cancelled; a refund
  settles.
- **Live mode:** any answer or event with `livemode: true` stops the mock.

In Stripe mode `POST /_mock/orders/<id>/pay` can't pay for the phone: confirm with a test card (4242 4242 4242 4242)
in the player, or server-side: `stripe post /v1/payment_intents/<pi_…>/confirm -d payment_method=pm_card_visa -d
return_url=https://quina.barrakudesbegur.org/`.

### The sandbox check

```sh
npm run comandes:mock:stripe-check -- --stripe-publishable-key-file <file> [--port 8820]
```

[stripe-check.ts](stripe-check.ts) proves the whole round against the real sandbox, without a browser: it starts the
mock with `--stripe`, places a pay-now order through packages/comandes's client, confirms its PaymentIntent with
`pm_card_visa`, waits for Stripe's webhook to place it with a number, cancels it as the customer and finds the refund on
Stripe; then a `pm_card_chargeDeclined` order stays awaiting payment with the reason, and is cancelled. It leaves no
intent open, and checks that `stripe listen` stopped with the mock. It needs the network and the CLI's login, so it
isn't part of `npm test`.

## Tests

`npm run test:ordering` runs them with packages/comandes's client against a mock on a free port
([mock.test.ts](mock.test.ts)), Redsys and Bizum with fast timings ([bank.test.ts](bank.test.ts)), the card the bank keeps ([saved-card.test.ts](saved-card.test.ts)), the card typed on our page ([card-form.test.ts](card-form.test.ts)), a local webhook receiver that verifies each signature with packages/comandes/webhooks.ts
([hooks.test.ts](hooks.test.ts)), Stripe mode against a faked CLI ([stripe-mode.test.ts](stripe-mode.test.ts)), and the
CLI runner against a fake `stripe` executable ([stripe.test.ts](stripe.test.ts)).
