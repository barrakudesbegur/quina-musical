# apps/player/ordering: ordering from the bar in the player app

The player's side of comandes (D401, D403, D404, D406): the store, the corners' «Barra», the Info and bar drawers,
the table, haptics, words and looks. The spec is [UX.md](UX.md) (flows, screens, strings), [COMPONENTS.md](COMPONENTS.md)
(the components) and `packages/ui/ANIMATIONS.md` › Ordering (the motion). comandes's client is `packages/comandes`
(its README). This file is the interface the screens (agents F, G and H) build on.

## How it loads

- `shell.svelte.ts` (`OrderingShell`, always loaded, small): asks the cloud's `GET /ordering.json` when the app opens and
  when it comes back to the foreground (at most once a minute), keeps the last answer (`quina.ordering.config`), and
  while the answer names a comandes event it loads **`live.ts`** on demand (its own chunk: comandes's client and zod,
  the store, `BarDrawer`, `TablePicker`). A Game without ordering never downloads them. A new event (the «Assaig»
  rehearsal, then the night: D404) starts a new store. `PlayerApp.ordering` is the shell; `app.ordering.store` is the
  store (null while ordering is off: no «Barra» corner, no table row in Ajustos).
- **Development:** `&comandes=http://localhost:8750/v1` (development and demos only) builds the config from
  tools/comandes-mock's `GET /_mock` instead of the cloud: `npm run comandes:mock -- --port 8750`, then
  `/player/?demo=play&comandes=http://localhost:8750/v1`. A demo keeps its cart and customer in memory.

## The store (`model.svelte.ts`, `OrderingStore`)

Svelte 5 runes; every field below is reactive. Side effects (storage, cookies, requests, streams) happen here only.

| Read | What |
|---|---|
| `config`, `eventId`, `cardEntryIds`, `pushKey` | The event this store orders from; the card entries («Cartró normal», «Cartró especial»); Web Push's VAPID key (null: no «Avisa'm») |
| `event`, `eventStatus` | `PublicEvent` (seller, notices, `unpaidOrderLimits`, `stripe?` with `captureMethod` and `paymentMethodConfiguration`), kept fresh by the public stream |
| `block` | `orderingBlock(event)`: `eventNotOpen`, `orderingPaused` (`message?`), or null |
| `menu`, `menuStatus` | The menu, live (`menu.entry_updated` replaces an entry, `menu.category_updated` a category by id: its name, order and icon); a failed read retries by itself (2, 5, 15, 30 s) |
| `entry(id)`, `entryOf`, `addable(entry, variantId?, optionIds?)` | An entry now (`entryOf`: the same as a function, for the cart's rules); whether a pick can go in at all (comandes's `checkAdd` against the cart, its stock items included) |
| `legal`, `legalStatus`, `loadLegal()` | comandes's legal texts (`GET …/legal`, c84b762), read once when «Qui ven i condicions» first opens (again after a failure) |
| `tables`, `tablesStatus`, `venueMapVersion` | The event's tables and their venue map (`Tables.map`): read when ordering starts, again on the public stream's `venue_map.updated`, and when the picker opens if the snapshot's `venueMapVersion` is newer than the copy; a saved table gone from a new list becomes none |
| `destination`, `tableId`, `tableLabel` | Where the player is (`logic/table.ts` `Destination`: a table id or a typed place, or null), the saved table's id and its label (getters over the app's data) |
| `arrival` | A table link's outcome (`saved`; `unknown`: «No trobem aquesta taula.», which the menu shows: a toast can't show over the drawer). Menú has no table chip (5 Dec) |
| `cart`, `cartView` | The cart (`CartLine[]`, kept per event) and `reconcileCart`'s view: each line priced by comandes's rules (`unitCents`, `totalCents`, `previousUnitCents` while a price changed, `illustration`, `issue`, `card`, `lineName`, `otherPicks`, `priceLabel`, `relabel` while a card carries on past a Quina), `count`, `totalCents` (the orderable lines'), `orderable`, `priceChanged`, `cardIssue`, `order` (the lines as comandes takes them, each with its `expectedPriceLabel`) |
| `checkout` | The last choices: `handover` (`delivery` \| `pickup`: «Te la portem» or «A la barra»), `name`, `payment` (`payNow` \| `atHandover`) |
| `customer`, `customerId`, `customerProof` | The customer (`KeptCustomer`: the token `ct_…`, the id, the proof), per event in localStorage plus the `quina_ct` cookie copy; comandes's customer id; and comandes's proof of that id for quina's cloud (`customerProof`, 43 base64url characters; null until comandes has given it). The proof comes with the first order's `customer`; a phone with a token but no proof (from before proofs) asks `GET …/customers/me` by itself when the store starts, comes back to the foreground or back online |
| `orders`, `ordersStatus`, `order(id)` | This phone's orders, newest first, live from the customer stream |
| `openOrders`, `pastOrders` | «Ara» and «Abans» (an order being cancelled is already out of «Ara») |
| `badge` | The corner's badge (`BarBadge`): only the cart's count (the live order pill owns the orders: `PlayerApp.livePill`) |
| `placing` | The order being placed: `{ key, paymentChoice, totalCents, count, state: 'sending' \| 'reconnecting' }`, or null |
| `cancelling`, `paidHere` | Orders whose cancel is out (shown cancelled); orders this phone's Stripe confirmed («Pagada ✓» before comandes says it) |
| `bankFallback` | comandes said the bank can't take payments (P6): paying now is Stripe's on this page until a payment goes through (`logic/bank-pay.ts payWay`) |
| `keptPhone`, `bizumPhoneNow(nowMs?)` | The Bizum number kept on this phone; the same while it's fresh (12 h), or null |
| `bankReturns`, `bizumSent` | Returns from the bank's page by order (`ok` or `ko`, when; kept half an hour), and the last Bizum request's payment and deadline by order |
| `bankViewOf(order, nowMs)`, `payingKey(nowMs)` | Where an order's payment stands on the bank's side (`bankView`: `waiting`, `lapsed`, `failed`, `confirming`, `late`, or null); the open orders that say «Pagant» now, as one string |
| `viewing` | The order whose page is on top of the bar drawer (BarDrawer sets it): a cancel or an expiry it shows plays there |
| `busy` | Placing or paying (`setCheckoutBusy`): the app never reloads into an update then |
| `publicStream`, `customerStream` | `connecting`, `live`, `retrying`, `stopped` or `closed` |

| Do | What |
|---|---|
| `add(pick, quantity = 1)` | «+», «Afegeix», a reorder: into the same line when the picks and note match, capped by the stock. Returns `CartChange`: `{ ok: true, cart, lineId, quantity }` or `{ ok: false, reason: 'soldOut' \| 'unavailable' \| 'noneLeft' \| 'variantSoldOut' \| 'optionSoldOut' \| 'unknown' \| 'full' \| 'invalid' }`; the stock caps count a shared stock item across entries (the Nestea of a Refresc and of a Combinat) |
| `setQuantity(lineId, q)`, `remove(lineId)` | A stepper (0 removes; a + past the stock: `full`) |
| `replace(lineId, pick, quantity)` | «Desa» on the product page (merged into an identical line) |
| `clearCart()`, `acknowledgePrices()` | Empty it; the changed prices have been shown («Han canviat els preus») |
| `reorder(orderId)` | «Repeteix», «Torna a demanar»: `{ added, skipped }` (skipped: «Alguna cosa ja no hi és.») |
| `payAtHandover(orderId, handoverPayment?)` | An order left unpaid sent to the bar to pay at the handover (`payOrderAtHandover`, comandes ADR 0018), saying how («Efectiu» or «Datàfon»): its number and stock, maybe on hold. Tried three times on a lost connection; safe to repeat. Returns a `HandoverSwitch` (logic/pay-later.ts: `placed`, `changed` (paid, expired or cancelled meanwhile: read again), `closed`, `blocked`, `unpaidLimit`, `notSent`, `failed`). Never throws |
| `payPick`, `setPayPick(choice \| null)`, `usedPay(choice)` | «Com pagues?»'s way picked on this visit, starting on the one this phone used last (`usedPay`: ordered with, «Efectiu» or «Datàfon» said on an order's page, or a payment started there; kept on the phone, `OrderingData.payChoice`, D500; comandes d857012); null: Bizum on the first order, else the first (logic/pay-method.ts `shownChoice`). A look (`setPayPick`) keeps nothing |
| `cashDraft`, `setCashDraft(count)`, `cashSaid`, `setCashSaid(orderId, count)` | «Amb què pagaràs?»'s tiles: the Cistella's until the order is placed (then they go with it, `cashSaid`), and an order's page's as set on this visit (logic/handover-payment.ts `CashCount`; comandes keeps only the total) |
| `setHandoverPayment(orderId, payment \| null)`, `handoverPaymentOf(order)`, `sayingHow` | How they'll pay at the handover, on an order's page («Amb què pagaràs?», «Canviar a efectiu», «Com pagaràs?»): saves how the player will pay at the handover (`PUT …/handover-payment`), shown at once (`sayingHow`, what's being said by order) and taken back if comandes refuses (`notSent`, `failed`); `handoverPaymentOf` is what to show, the one being said or the order's |
| `setCheckout(patch)`, `setCheckoutBusy(busy)` | The Cistella's choices; a payment in progress (Stripe's sheet, 3-D Secure) |
| `placeOrder({ handover, paymentChoice, customerName, handoverPayment? }, { retryWindowMs? })` | One `POST /orders` with the cart's lines and `expectedTotalCents`, nothing read first (call it from Stripe's `confirm`), one Idempotency-Key per order kept across retries; a lost connection is retried with that key for 60 s (or `retryWindowMs`). Returns `{ ok: true, order, payment }` (`payment`: the `clientSecret` for `stripe.confirmPayment`, paying now) or `{ ok: false, refusal: OrderRefusal }` (logic/place.ts: `priceChanged`, `soldOut` (with `variantId` when a variant's stock item ran short), `optionSoldOut` (with `remaining` when its stock item did; logic/checkout.ts `refusedLine` points the Cistella at the line, with «Deixa'n N» or «Canvia»), `unavailable`, `orderingPaused`, `eventNotOpen` with `when`, `unpaidLimitReached`, `amountTooLow` with `minimumCents` (paying now under Stripe's 0,50 €: offer paying later, `O.amountTooLow(euro(minimumCents))`), `rateLimited`, `invalid`, `unknownTable`, `blocked`, `cart` (the phone's own check), `busy`, `notSent`, `failed`). Never throws. The first order creates the customer and keeps its token. Paying at handover empties the cart; paying now keeps it until the payment succeeds |
| `placeOrder(input, { bank: { returnUrl } })` | The same, placed for Redsys (P6): `{ ok: true, order, redirect }` with the bank's page; `providerChanged` (`switched` or `unavailable`) is its own refusal: nothing was created, pay with Stripe |
| `requestBizum(orderId, phone, returnUrl)` | Asks Bizum for a payment of the order (`phone` in E.164). Returns a `BankNext` (`wait`, `leave` with a URL, `notBizum`, `tooMany`, `badNumber`, `providerChanged`, `changed`, `notSent`, `failed`); a lost connection is sent again with the same key. Never throws |
| `bankRedirect(orderId, returnUrl)` | Another try on the bank's page: `{ ok: true, url }` or `{ ok: false, next: BankNext }` |
| `refreshOrder(orderId)` | Reads one order again: the customer's stream doesn't carry payment tries |
| `savedCard`, `loadSavedCard()`, `forgetSavedCard()`, `otherCard`, `setOtherCard(on)`, `saveCardTicked`, `setSaveCard(on)` | The card Redsys keeps for this customer (pay-by-reference, comandes 18 Dec), read with the event while `redsys.savedCards` and again when an order turns paid on Redsys; «Oblida-la» (`DELETE …/saved-card`); «Una altra targeta» and «Recorda-la per a la propera» on this visit (never ticked to start with) |
| `payKeptCard(orderId, browser, returnUrl)` | Pays an order with the card kept (`POST …/saved-card-payment`, one key across a lost connection). Returns a `KeptNext` (logic/bank-pay.ts: `paid`, `leave` for 3-D Secure, `pending` (kept as a return with `payment=ok`, so the Order page says «Confirmant el pagament…» and never charges again), `refused` (the bank's page offered; `forgotten` drops the card), `noCard`, `providerChanged`, `changed`, `notSent`, `failed`). Never throws |
| `newCardForm()`, `payTypedCard(orderId, card, saveCard, browser, returnUrl)`, `cardFrameRefused` | The card typed on this page (`redsys.cardForm`, comandes ADR 0021): what Redsys's frame needs for one payment (null: none now); the payment with the card it gave (one key while its answer is lost or still coming), a `TypedNext` (logic/card-frame.ts: `paid`, `leave`, `pending`, `refused`, `again` (another form), `off` (the bank's page), `providerChanged`, `changed`, `notSent`, `failed`); whether the frame can't be shown on this visit. Never throw |
| `placeOrder(input, { bank: { returnUrl, saveCard } })`, `bankRedirect(orderId, returnUrl, saveCard)` | `saveCard: true` only when «Recorda-la per a la propera» is ticked |
| `rememberPhone(phone)`, `forgetPhone()`, `bankReturned(orderId, 'ok' \| 'ko')`, `forgetReturn(orderId)` | The kept number; a return from the bank's page (the app's `openOrderLink` sets it) |
| `payOrder(orderId)` | The PaymentIntent for an order awaiting payment («Torna-ho a provar», «Paga»): `{ ok: true, payment }` or `{ ok: false, refusal: 'notSent' \| 'failed' }` |
| `paymentSucceeded(orderId)` | Stripe confirmed: «Pagada ✓» at once (`paidHere`), the cart it came from emptied |
| `cancelOrder(orderId)` | Optimistic: in `cancelling` at once; a stale version is read again and retried once; comandes's `forbidden` (ready, or part handed over) is read again to say which; `{ ok: true, order }` or `{ ok: false, refusal: 'ready' \| 'partlyHandedOver' \| 'needsBar' \| 'notSent' \| 'failed' }` (rolled back) |
| `setDestination(destination \| null)`, `savePlace(text)`, `arrive(raw)`, `loadTables()`, `openedPicker()` | The table map's pick, «Treu la taula» (null) and a typed place (as typed: `logic/place-saver.ts`); a table link (App does it); «Torna-ho a provar»; the picker opening (reads the tables if they're missing or stale) |
| `refresh()`, `loadMenu()`, `loadOrders()` | Read again |
| `onOrderChange(listener)` | Each order change `{ order, previous }` (stream, answer, reading): for the screens' moments |
| `refreshCustomerProof()` | Asks comandes for this customer's proof again (`GET …/customers/me`) and keeps it: for push when quina's cloud refuses the kept proof (comandes rotated quina's `cpr_` key). The new proof, or null (no token, or no answer: the kept one stays). One request at a time; never throws |

**For push (agent H):** `store.pushKey` (null: no «Avisa'm»), `store.eventId`, `store.customerId` and
`store.customerProof` (from the first order's `customer`, or `GET …/customers/me`), `store.refreshCustomerProof()`,
`store.onOrderChange`, and `orderPushPath` in @quina/protocol. The cloud's routes are `POST`/`DELETE
/push/subscriptions` with `{ eventId, customerId, customerProof, subscription }` (DELETE: `endpoint` for
`subscription`): a phone follows its customer at an event, so every order of that customer there reaches it. The proof
(`base64url(HMAC-SHA256(cpr_…, "${eventId}.${customerId}"))`, packages/comandes/customer-proof.ts) shows the cloud this
phone is that customer, since customer ids aren't secret; the token never goes to quina's cloud. `push.svelte.ts`
(`pushFor(store)`) reads `store.customerId` and `store.customerProof`, so «Avisa'm» waits while the proof is null; when
the cloud refuses the proof (403), it calls `refreshCustomerProof()` and sends the follow once more with the new one.
A notification's `/26/?order=<id>` opens that order (App: the router's `order` route). Once «Avisa'm» is on (`settled`),
the Order page lets its row go (4 Dec) and **Ajustos › Notificacions** holds the switch: the same `pushFor(store)`, `start()`,
then `offer`, `on`, `busy`, `failed` and `set(on)` from the switch's tap. Before the bar opens or a customer
exists, the switch saves the player's choice and gets browser permission. Only a proven customer can be
linked to the event with the first order. See D652.

## The bar drawer's screens (agents F, G and H fill them)

`components/BarDrawer.svelte` is the frame: the sheet, the root's tabs «Menú | Comandes» (`TabPanels`), the pages
(`PageStack`: `bar-push`, `bar-pop`, `order-sent`), the title (the top page's), ‹ (a page back), ✕, the footer (the
top page's). Each screen is a file in `screens/`, empty and typed, that its agent fills without touching the frame:

| File | Agent | Shown | Props (screens/types.ts) |
|---|---|---|---|
| `MenuScreen.svelte` | F | The Menú tab | `ScreenProps` |
| `ProductScreen.svelte` | F | A product, pushed | `ProductScreenProps`: `entryId`, `lineId` (null: a new line; else «Canvia» on that line) |
| `CartScreen.svelte` | G | The Cistella, pushed (`{ kind: 'cart' }`) | `ScreenProps` |
| `OrdersScreen.svelte` | H | The Comandes tab | `ScreenProps` |
| `OrderScreen.svelte` | H | An order, pushed (`{ kind: 'order', orderId }`) | `OrderScreenProps`: `orderId` |

`ScreenProps` is `{ store, nav, host, footer }`:

- `nav` (`BarNavigator`): `push(page)` (`{ kind: 'product', entryId, lineId }`, `{ kind: 'cart' }`, `{ kind: 'order',
  orderId }`), `back()`, `showTab('menu' | 'orders')`, `showOrder(orderId)` (from the Cistella it replaces it:
  `order-sent`), `close()`, `openTablePicker()` (the table map over the bar drawer, «On et trobem?»), `openLegal()`
  («Qui ven i condicions»: comandes's legal texts in their own drawer over the bar drawer, `LegalDrawer`, 4 Dec).
- `host` (`OrderingHost`, the player app): `cue(cue)` (`cartLand`, `placed`, `paid`, `orderReady`, `onTheWay`,
  `orderGone`; they wait for the game's quiet by themselves), `soundsOn`, `toggleSounds()` («Activa el so»),
  `reducedMotion`, `openInstall()`, `openCardScan()` («Afegeix el cartró»), `quietWindows()`.
- `footer(snippet | null)`: the page's sticky footer (the cart bar on Menú and Product, the product's «Afegeix», the
  pay area): call it from an `$effect` and give `null` back in its cleanup; the drawer shows the top page's.

The page's own content scrolls in the sheet's body (PageStack keeps each page's scroll). Pages stay mounted while
another covers them. The tabs stick to the top and say their height as `--tab-panels-tabs`, so the menu's category
chips can stick under them (`top: var(--tab-panels-tabs)`).

**The Menú and the product page (agent F):** the cart bar is the Menú's footer (`components/CartBar.svelte`), not the
product page's (its footer is «Afegeix», UX.md § 4.4: adding pops back to Menú, where the bar bumps). What the other
screens can reuse:

- `components/cart-bar.svelte.ts`: `cartBarOf(store)` → `{ bump, target, shown, fly(from, host, { waitMs?, cue? }) }`:
  a sticker flies into the cart bar's count disc (`add-fly`), then the bar bumps and `cartLand` plays (at once
  without a flight).
- `components/sticker.ts`: `stickerSrc(resolved | illustration | null)` (comandes's match, a line's kept illustration,
  or the placeholder the app draws, `PLACEHOLDER_STICKER`), `stickerTilt(id)` (−4° … 4°).
- `components/refuse.ts`: `refuse(el)` (`refused-tap`'s shake, the thud, Android's error buzz) for a control the touch
  rules can't refuse (a disabled `Button`'s tap), and `refusedBuzz()` where the delegate already shook it.
- «Canvia» on a Cistella line: `nav.push({ kind: 'product', entryId, lineId })`; the page opens with the line's picks,
  note and quantity, and «Desa · 8,00 €» saves back to that line (`store.replace`) and pops.
- `logic/menu-rows.ts` (sections, a row's price, state and control, the reorder strip, the Menú's notice) and
  `logic/product-page.ts` (the groups and their rules, the picks, what's missing, the live price, the sticker, the
  quantity's top), pure and tested.
- The Menú's pause notice says comandes's own `message` when it gives one, and plays the `resumed` cue as ordering opens
  again («Ja pots demanar!» for 3 s).

**Paying (agent G, `pay/` and the Cistella):** Stripe.js loads from js.stripe.com (`pay/stripe.ts`, once per key; the
bar drawer starts it when the cart gets its first item), with Elements in the deferred-intent flow (`pay/stripe-options.ts`:
the amount shown, EUR, `PublicEvent.stripe.captureMethod` and `.paymentMethodConfiguration`, for every group: one per
wallet, one for the card form). `pay/flow.svelte.ts` (`PayFlow`) is one order's payment: each wallet's own Express
Checkout Element (`flow.wallets` says which work here; `flow.walletSlots` mounts them), the card form, paying at
handover, and a failed payment paid again through `createOnlinePayment`, never a second order. `logic/pay-method.ts`
(pure) lists «Com pagues?»'s cards and groups (the ways to pay now, then «Efectiu» and «Datàfon») and picks the way
used last, else Bizum, else the first, and their words; the store's `payPick` is the pick on this visit; `logic/handover-payment.ts` (pure) is «Amb què pagaràs?» and how a handover card is placed. **An order awaiting payment** (the Order page) mounts
`components/PayOrder.svelte` with `{ store, host, order, view, nowMs, onlegal }` (`view`: `bankViewOf`): the
«Com pagues?» (`PayChoices`, «Efectiu» and «Datàfon» included: on an order awaiting its payment `flow.sendToBar(handoverPayment)`, on one placed to pay at the handover saved at once), «Qui ven i condicions» (`onlegal`: the navigator's `openLegal`), the picked wallet's button or ours, the card form, the failure,
«Pagar 14,00 €» · «amb targeta»; paid, the store's
`paidHere` has it at once and the `paid` cue plays. Review link: `&open=bar&tab=cistella` opens the Cistella.

**Paying on Redsys (P6, UX.md § 7.5):** `logic/bank-pay.ts` (pure) says who takes paying now (`payWay`), what Bizum's
answers and comandes's refusals mean (`BankNext`) and where an order's payment stands (`bankView`); `logic/checkout.ts`
`payAction` the one button and `bankLock` its lock. `PayFlow.payOnBank()` places the order (or takes the unpaid one) and leaves for the bank's
page behind the veil (`flow.leaving`, `BankLeaving`); `payWithBizum(phone)` places it and asks Bizum; `wake()` is the
browser's Back, the app back in front still here, or the bank's page not opening in `BANK_OPEN_MS` (15 s:
`bankNotOpened`). `pay/bizum-form.svelte.ts` (`BizumForm`) holds the number for `BizumPanel`. **The card the bank keeps**
(comandes 18 Dec, while `redsys.savedCards`): `payWithKeptCard()` places the order for Redsys as for Bizum (its redirect not
followed) or takes the unpaid one, then pays it with the card kept from this browser (`browserInfo`: 3-D Secure's data);
`payOnBank(saveCard)` sends «Recorda-la per a la propera». `KeptCardPanel` draws it in «Targeta»'s panel. Try it:
`npm run comandes:mock -- --port 8750 --payment-provider redsys-bizum --saved-cards --saved-card-outcome refused`. **The card typed on this page** (comandes ADR 0021, D671, while `redsys.cardForm`): `payWithTypedCard(form,
saveCard)` asks `pay/typed-card.svelte.ts` (`TypedCardForm`, Redsys's frame's state, drawn by `TypedCardBox`) for the card first,
then goes as with the card kept. Try it: `… --payment-provider redsys-bizum --card-form --saved-cards`, any card, its last digit
picking the answer (tools/comandes-mock/README.md). The bank's return is the
router's `order` route with `payment`. Try it: `npm run comandes:mock -- --port 8750 --payment-provider redsys-bizum` (or
`redsys`); the number's last digit picks Bizum's answer (tools/comandes-mock/README.md).

**Already done here, so the screens don't:** each order's event on the home (UX.md § 5.3: the pill's alert, the
event's own cue and Android buzz, after the game's quiet window) is the app's (`PlayerApp.orderMoment` over
`logic/pill-alerts.ts`: the event, attention or info, its sound and buzz, the ring's schedule, `stillAsks`,
`seenInBar`), as are the live order pill between the corners (`components/OrderPill.svelte` over `logic/pill.ts` and
`pill.svelte.ts`: the looks, the words, the pick, the alerts open, the ✓'s 3 s, the status region's sentence;
`ringer.ts`: an attention alert's repeats; on the home only, a drawer covers it, and an order ready meanwhile is
the drawers' banner, `OrderBanner`); the Order page
animates its own steps and plays a cancel or an expiry it shows.

## The rest

- **Corners:** `components/BarCorner.svelte` («Barra»: the cart's count from `store.badge` through `logic/corner.ts`
  and `actions.ts`'s ORDER_BADGE, the accessible name); «Info» is the player's `CornerButtons.svelte`.
- **Info:** `components/InfoDrawer.svelte` («Horari | Premis» over ScheduleView and PrizesView, on the tab last open (Horari at first); a round tapped in
  Horari switches to Premis on it, and ‹ goes back: UX.md Q6's (a)).
- **The table map:** `components/TablePicker.svelte` (one drawer, `context` `settings` over Ajustos or `delivery` over
  the bar drawer: the design system's MapPicker over `logic/venue-map.ts`'s plan, «Un altre lloc», «Treu la taula»),
  `components/TableRow.svelte` (Ajustos's row), `components/DestinationLine.svelte` (the Cistella's location line,
  under the card picked: every order sends where the player is, a pickup as its `destination`, D499; `checkout.ts`
  `handoverInput` is null, «Digues on ets», with nowhere saved). Where the player is (`logic/table.ts`) is the player's data: logic/storage.ts `table` or `place` (never
  both), in the `quina_cards` cookie's copy as `t.<id>` or `p.<place>`; an id saved before the map reads as a table.
  The store reads it through the app's `DestinationPort`.
- **Haptics:** `haptics.ts`: `haptic(kind)` (Android's patterns, after a tap; the async ones never two within 1 s) and
  `use:tick` (iPhones: an invisible native switch under the finger, the only tick iOS 26.5 allows), on the control itself,
  or `use:tick={'button'}` over each matching descendant, for a design-system component; always inside the control, so
  the tap's click goes up to it. `setHapticsEnv` is the test seam.
- **Words:** `strings.ts` (`O`: every string of UX.md § 13, with the pushes' from @quina/protocol). The few the app
  needs before ordering loads (the corners, Info, the pill, the table row, the presets in actions.ts) are
  `strings-shell.ts`'s `SHELL_O`, spread into `O`, so the player's first chunk carries only those; a screen imports `O`.
  **Looks:**
  `actions.ts` (ORDER, ORDER_BADGE, ORDER_STEPS, ORDER_PAYMENT_CHIP, AVAILABILITY_CHIP). **Amounts:** `logic/money.ts`
  (`euro(cents)`: «7,50 €»).
- **The e2e:** `npm run test:e2e:ordering` (tools/e2e/ordering: one stack of the mock, the dev page and a local cloud for
  every spec; not part of `npm run test:e2e`).
- **Orders in parts** (comandes ADR 0010, 3 Dec): `logic/line-progress.ts` says where each line is, from its own marks
  (`readyAt`, `handedOver`, and its own `taken`: members take lines, not orders, ADR 0012, so only a line a member
  carries is on its way; the order's `taken` stands for every line to bring only on an order from an older comandes),
  never from the status alone: `orderProgress(order)` →
  `{ lines, groups, counts, withPlayer, partial, inParts, latestPartAt, unknownLines }`, each line's `state`
  (`withYou` «Ja ho tens», `onItsWay`, `ready`, `making`; or `notStarted`, `stopped`, `removed`) and `since`; `groups`
  in `LINE_STAGES`' order for the screens; `lineProgress`, `isHandedOver`, `anyHandedOver`, `readyPartAt`,
  `madePartReady`, `cardWithPlayer`. The pill and the home's moments read it through logic/orders.ts
  (`liveStateOf`, `orderMoment`, `noticeKey`): a part a station made ready counts as ready, a taken part as on its way;
  a line ready from the start (a card) comes with the rest. The pill picks a pickup ready over on its way over a
  delivery ready (`actRank`, `logic/pill.ts pickPill`), and rings one segment per line still to come (`ringOf`, by
  each line's own stage: per-line `taken`); `partHandedOver` and `stillMaking` give the home's part moments (the blip,
  the shorter doorbell). The Order page (UX.md § 4.7.1) reads `logic/parts-view.ts`:
  `partsView(order, nowMs, cardEntryIds)` → `{ status: { headline, sub }, missing, sections, removed, addCardLineId }`, or
  null for an order that moves as one block (`showsParts`; Comandes's row shows its headline as its line); the stage
  words and line names the page and the pill share are `logic/parts-words.ts` (`partName`, `namesOf`,
  `stageWord`: shell-safe, strings-shell's words).
- **A pickup a member brings** (D497, comandes ADR 0014, 18b3e12): an open order whose handover is a delivery with
  `fromPickup`. `logic/parts-words.ts` `broughtOf(order)` → `{ to, missed }` (`missed`: packages/comandes
  `broughtAfterWaiting`, comandes's rule: something waited ready a minute before the switch), `broughtNote` («Te la
  portem a la taula B3», «No t'hem vist: te la portem a la taula B3») and `broughtWhere` (the alert's sub-line). The
  Order page's status line (`order-view.ts statusLine`) and its parts' sub-line (`parts-view.ts partsStatus`), «Ara»'s
  card and the pill's alert and name (`pill.ts`, in place of «T'ho portaran» / «Arriba a la taula B3») use them; the
  switch is its own pill event, `brought` (`pill-alerts.ts pillEventOf`, info, the `pickupBrought` cue and buzz), also
  after a «Passa a la barra» it ended (`infoAfterAttention`). The push is the cloud's (`brought`, UX.md § 9).
- **The cards' availability** (D403, D496): the cloud sends «Durant la quina» to the players only (`audience:
  'customers'`) and «Ja no es ven» to everyone; `menu-rows.ts rowState` says which (`forPlayers`), and only the first
  gets the row's «Es torna a vendre…» note. The sections follow comandes's order (D495: Begudes, Menjar, Cartrons).
- **Line names** (comandes ADR 0011, 6aebd48): every order line reads in one line by the name comandes kept on it.
  `logic/line-name.ts`: `lineNameOf(line)` (the wire's `lineName`, else the product's name with no plural of its own,
  for an older comandes), `countedNameOf` («Estrella», «2 Estrelles», «2 × Patates xips»), `quietPartOf` (a card's
  price label and the picks the name doesn't say, «Des de la Quina 3 · Fanta Taronja») and `oneLineOf` (both, «Cartró
  normal · Des de la Quina 3»), over packages/comandes/line-name.ts's `countedLineName` and `lineNameFor` («Falta 1
  Estrella»). The Order page (`orderLines`: `text`, `quiet`, `note`), the reorder strip (`orderSummary`), the parts'
  headlines, the pill's names
  (`partName`, `namesOf`: «Llest: Estrelles») and the wallet's sheet use them. The Cistella names a line as comandes will
  (`priceLine`'s `lineName` and `otherPicks`: `checkout.ts` `lineName`, `lineQuiet`, `lineDetails` for the note).
- **Price labels** (comandes ADR 0013): a card entry's `priceLabel` («Des de la Quina 3», set by the cloud with its
  price) shows after its name, quiet, on the Menú row and the product page (`menu-rows.ts` `entryTitle`), the Cistella
  line and the Order page (the line's own, as sold). Each cart line keeps the label the player saw
  (`CartLine.seenPriceLabel`) and sends the one it shows (`expectedPriceLabel`, `orderLine(line, entry)`); a card left
  in the cart while a Quina is played carries on with its new label and price: `CartLineView.relabel`
  (`{ from, to, price }`), `checkout.ts` `carriedOnNote` («El teu cartró ara és des de la Quina 4, i costa menys.»),
  `card-carried-on` on its line, cleared by `acknowledgePrices` when the player orders. A refusal with `lines`
  («Cartró normal: ara és des de la Quina 4. Revisa-ho.») reads the menu again, as any `priceChanged`.
- **Pure logic** in `logic/` (cart, orders, line-progress, line-name, parts-view, parts-words, pill, corner, place, bar-nav, menu, table, venue-map, place-saver,
  config, persist, token-cookie), tested in apps/show/tests/ui/player/ordering/.
