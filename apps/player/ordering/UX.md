# Ordering in the player app: the UX spec

What the player sees and does when they order drinks, food and cards from the bar inside the Quina player app (D401,
D403, D404, D406). This spec drives the build agents E–I of the ordering batch: E (store, corners, Info drawer, the bar
drawer's frame, the table), F (menu, product page, cart), G (checkout and Stripe), H (orders, push, service worker),
and I (the combined verify). It covers the flows, every screen and state, the Catalan strings, the home's view of a
live order, haptics, sounds, optimistic updates, the legal lines, accessibility, and wireframes. Its motion is in
[`packages/ui/ANIMATIONS.md` › Ordering](../../../packages/ui/ANIMATIONS.md#ordering-the-player-app), and its new
components are in [COMPONENTS.md](COMPONENTS.md).

- **Words:** quina's [GLOSSARY.md](../../../GLOSSARY.md) for the game. For ordering, comandes's GLOSSARY.md
  (`../comandes/GLOSSARY.md`): Order, Order number, Handover, Pickup, Delivery, Menu entry, Variant, Option group,
  Table, Customer. In the Catalan UI an order is a «comanda» and the cart is the «cistella».
- **Rules it follows:** comandes's `docs/spec/screens.md` (› Customer app, › Quina player app), `domain.md` (states,
  limits, cancelling, alcohol) and `api.md` (› Paying from the customer's phone). Also quina's
  `docs/requirements/screens.md` (› Player app, › The grandmother test) and the design system's rules (corners, rings,
  coloured edges, `:focus-visible` only, `text-wrap`, "on" as panning stripes, visual props).
- **Marks:** **(Q n)** marks a choice the user hasn't made yet. The spec uses the recommended answer, and the
  question is listed in [§ 14](#14-questions-for-the-user). **(A n)** marks an assumption about comandes's API, to
  confirm with comandes-98 (in [§ 15](#15-assumptions-to-confirm-with-comandes-98)).

## Contents

1. [Principles](#1-principles)
2. [Where ordering lives](#2-where-ordering-lives)
3. [The flows, with the taps counted](#3-the-flows-with-the-taps-counted)
4. [Screens and states](#4-screens-and-states)
5. [The home's view of a live order](#5-the-homes-view-of-a-live-order)
6. [Optimistic updates](#6-optimistic-updates)
7. [Paying: Stripe, Apple Pay and Google Pay](#7-paying-stripe-apple-pay-and-google-pay)
8. [The legal lines before paying](#8-the-legal-lines-before-paying)
9. [Push and «Avisa'm»](#9-push-and-avisam)
10. [Haptics](#10-haptics)
11. [Sounds](#11-sounds)
12. [Accessibility](#12-accessibility)
13. [Every UI string](#13-every-ui-string)
14. [Questions for the user](#14-questions-for-the-user)
15. [Assumptions to confirm with comandes-98](#15-assumptions-to-confirm-with-comandes-98)
16. [Sources](#16-sources)

## 1. Principles

1. **The game comes first.** Ordering is a companion inside a companion. It never covers the drum on its own, never
   plays a sound over a landing, and never moves while the your-song look flashes (§ 5.4).
2. **Three taps from the menu to paid.** The common path, a beer paid with Apple Pay, is «+», the cart bar, and the
   Apple Pay button, then the phone's own confirmation (§ 3.1). The menu is one tap from the home (the right corner),
   so it passes the grandmother test's "anything at most 2 taps away" (screens.md › The grandmother test).
3. **Remember everything.** The table, the handover, the name, how they paid last time, and the cart stay on the phone.
   A second order starts from what the first one chose, and «Repeteix» refills the cart from a past order in one tap.
   Repeat ordering is the most under-served part of food ordering (Baymard's 2026 benchmark).
4. **One drawer, pages inside it.** The bar is one drawer with pages that slide inside it (menu → product →
   cistella → order), never sheets stacked on sheets. NN/g: avoid "placing sheets on top of other sheets".
   Its ‹, Esc and the back gesture go back one page; ✕ closes the drawer from any page.
5. **The server decides money and states.** The phone shows the menu's prices and computes the total for display, but
   the order number, "paid", "ready" and every status come from comandes (§ 6). The cart and the choices change at
   once; an order's state never changes until the server says so, except the cancel, which shows at once and is
   corrected if refused.
6. **Every moment is crafted.** Adding flies the item's sticker into the cart bar; totals tick like an odometer; the
   order number rolls in like the drum and lands. Each animation is specced in ANIMATIONS.md › Ordering, with its
   sound, haptic and reduced-motion fallback.
7. **Short words.** Catalan, informal, the fewest words that say it. Every string is in § 13.
8. **Londrina for titles and numbers only.** The display face is for the drawer's and a page's title («BARRA»,
   «COMANDA 23»), the number disc, the buttons and big amounts. Every small label («NÚMERO DE COMANDA», «HAS DEMANAT», a
   section's «EN PREPARACIÓ · 1», «LA RESTA», «ARA», a category's or a group's name, the Cistella's headings) is the text
   face, Nunito 900 in spaced capitals (`--text-sm`, 0.06em). The user, 3 Dec: "the fonts used in the mockups are
   wrong, londrina should not be used in small texts."

## 2. Where ordering lives

### 2.1 The two corners (D401; the user, 27 and 30 Nov)

- **Left: «Info».** The alarm-clock sticker (Horari's; the user, 3 Dec: "in info corner button i prefer the clock icon
  instead of the gift", which settles **Q3**). It opens the **Info drawer**: «Horari | Premis» (Horari first and by default, the user, 4 Dec 2026).
- **Right: «Barra».** A new sticker: a tall glass with a straw **(Q1, Q2)**. It opens the **bar drawer**.
  - It shows only when the cloud's `GET /ordering.json` says `enabled` and names a comandes event for this Game.
    Without it, the right corner isn't drawn (`{#if}`, as the CornerButton's README asks). Info stays on the left.
  - **Its badge** (§ 5.1) shows only the cart's count; a live order is the pill between the corners (§ 5.2).
- Both drawers grow out of their corner (`drawer-open`), as Premis and Horari do today.
- The corners' `<nav>` is named «Info i barra».

### 2.2 The Info drawer

One drawer, titled «Info», with a SegmentedControl («Premis», «Horari»; `semantics='tabs'`) at its top and the two
views under it. They are today's PrizesView (D244's round selector and content) and ScheduleView, unchanged.

- **It opens on** Premis at the current round, or on the tab last used since the app opened.
- **A round tapped in Horari** switches to Premis on that round, with `info-tab`'s slide. ‹ (and the back gesture)
  then goes back to Horari. Nothing stacks **(Q6)**.
- `?open=info` replaces `?open=premis` and `?open=horari` for review links (`OPENABLE`), with `&tab=horari`.

### 2.3 The bar drawer

One drawer, titled «Barra», with its own pages. Its root has two tabs, «Menú» and «Comandes», in a SegmentedControl.

| Page | Reached from | Title | ‹ goes to |
|---|---|---|---|
| **Menú** (root tab) | the corner, the table link | «Barra» | (closes) |
| **Comandes** (root tab) | the corner when an order is open, the tab, a push, the home's pill | «Barra» | (closes) |
| **Product** | a menu row that needs choices, a cistella line's «Canvia» | the product's name | the page it came from |
| **Cistella** (cart + checkout, one page) | the cart bar | «Cistella» | the page it came from |
| **Order** | Comandes's card, after ordering, a push, the home's pill | «Comanda 23» | Comandes |

- **The corner opens the bar drawer on** Comandes while an order is open (awaiting payment, placed or ready),
  else on Menú. With the cart not empty and no open order, it opens on Menú with the cart bar showing.
- **Pages push and pop** with `bar-push` / `bar-pop` (a horizontal drill-down). Each page keeps its scroll for the
  visit. The tabs switch with `bar-tab`.
- **The cart bar** is the drawer's sticky footer (the Sheet's `footer` slot) on Menú and Product: it shows while the
  cart has something. On Cistella the footer is the pay area. On Comandes and Order there's no footer.
- **Links:** `?open=bar` (Menú), `?open=bar&tab=comandes`, and `/26/?order=<orderId>` (the push's URL, agent C) opens
  the Order page of that order, if it's this phone's.

### 2.4 The table: where the player is

The venue (the user, 30 Nov and 1 Dec; event.md): five long tables of five, named A1 to E5 by column and row (columns A
to E from left to right, rows 1 to 5 from the top, row 1 along the prizes and the stage), «Premis» across the top left
and «Escenari» across the top right, «Barra» along the bottom. comandes draws it as its venue map; the player picks on
that map.

- **Where the player is** is one saved value, the phone's **destination**: a table (comandes's table id), a place typed
  in («Un altre lloc», 40 characters), or none. It's the player's data (localStorage plus the `quina_cards` cookie's
  copy, like the cards), never both a table and a place. A table id saved before the map reads as that table.
- **The table link** `/26/t/<tableId>` (D406) saves its table and settles the address on `/26/`.
- **The table map** (§ 4.9) picks a table or takes a typed place, from Ajustos's row «La teva taula · B3 ›» or from
  the Cistella's destination line; a pick or a place from the Cistella is the phone's destination too (principle 3).
  Ajustos's «Treu la taula» clears it.
- **The labels and the map** come from `GET /events/{id}/tables` (its `map`: the size, each table's shape, place, size
  and turn, the landmarks and the areas): read when ordering starts, again when comandes's public stream says the map
  changed (`venue_map.updated`), and when the picker opens if the stream's snapshot says the map is newer than the
  phone's copy (`venueMapVersion`). A saved table that's gone from a new map becomes none (Ajustos reads «Cap», the
  Cistella «Tria on ets»).
- **The Cistella's «Te la portem»** brings the order there: `handover: { kind: 'delivery', destination: { kind:
  'table', tableId } }` or `{ kind: 'place', place }` (Q12's (a), § 4.5).
- **No table chip on the menu** (5 Dec, the user: "In barra, there's a small pill with the table location. we can
  remove it, since it is already in the checkout"): the saved table shows in the Cistella's destination line and in
  Ajustos, nowhere on Menú.

## 3. The flows, with the taps counted

A tap is a deliberate touch on the player's screen. The phone's own confirmation (Face ID or a double click of the side
button for Apple Pay, a fingerprint or tap for Google Pay) is counted apart, as "+ the wallet's".

### 3.1 The first order from a table QR, paid now with Apple Pay

The player sits at table «B3», scans the QR on the table with the phone's camera, and orders a beer.

| # | The player | The app |
|---|---|---|
| 0 | Scans the table's QR (the camera app) | Opens `/26/t/k7m2q`. The address settles on `/26/`, and the table is saved. The home appears with the **bar drawer opening on Menú at once (Q5)** (no table chip: the Cistella says the table). The corner's badge is empty. |
| 1 | Taps «+» on «Cervesa» | It has one variant and no required option, so it's added at once. Its sticker flies to the cart bar (`add-fly`), the «+» becomes «− 1 +» (`add-morph`), and the cart bar rises in: «Cistella · 1 · 3,00 €» (`cart-bar-in`). Touch pop; Android 12 ms; iPhone tick (§ 10). |
| 2 | Taps the cart bar | The Cistella pushes in (`bar-push`). It shows the line, «Te la portem» already chosen **(Q4)** with «A la taula B3 · Canvia ›» under it, «Com et cridem?» empty, «Com pagues?» on **Apple Pay** (the default on a phone where it works, § 7.1), with «Targeta», «Efectiu» and «Datàfon» beside it, the total «3,00 € · IVA inclòs», the legal lines, and the **Apple Pay button** in the footer (Stripe's Express Checkout Element, the picked method's own button). Stripe.js was preloaded when the cart got its first item. |
| 3 | Taps the Apple Pay button | Apple's sheet opens at once with «Barrakudes · 3,00 €» (no screen in between). |
| + | Confirms with Face ID | The app places the order (`payNow`), confirms the payment, and the footer's button goes `busy` («Pagant»). |
| — | — | Paid: the drawer turns to the **Order** page (`order-sent`). «Pagada ✓» stamps in, and the number rolls like the drum and lands, «23» (`order-number`), as soon as comandes gives it (a second or two). Then «Rebuda · La barra ja la prepara». The `paid` cue plays; Android buzzes 16-60-24. Under it, «Avisa'm quan sigui llesta» offers push (§ 9). The live order pill rises between the corners in «+ Cartró»'s place: the beer's sticker in its running orange ring and «23» (`order-pill-in`). |

**3 taps** from the menu, plus the wallet's. From the home, 4.

### 3.2 A pickup paid at the bar

The player has no table saved and wants a soft drink, paid in cash when collecting it.

| # | The player | The app |
|---|---|---|
| 1 | Taps «Barra» (the corner) | The bar drawer grows out of the corner on Menú. |
| 2 | Taps the «Refresc» row (its «+» says «Tria») | It has a required choice (which soft drink), so the Product page pushes in. «Quin?» lists the variants as chips; nothing is chosen. The footer shows «Afegeix · 2,50 €» greyed (`disabled`). |
| 3 | Taps «Fanta taronja» | The chip pops (`choice-pick`), the sticker crossfades to the orange can (`sticker-swap`), and «Afegeix · 2,50 €» lights up. |
| 4 | Taps «Afegeix · 2,50 €» | Added; the sticker flies to the cart bar, and the page pops back to Menú (`bar-pop`) as the cart bar bumps. |
| 5 | Taps the cart bar | The Cistella. With no table, «A la barra» is chosen. «Com pagues?» shows four cards: the phone's wallet (Apple Pay or Google Pay) picked, «Targeta», «Efectiu» and «Datàfon». |
| 6 | Taps «Efectiu» | «Quan la recullis.» under the cards, and «Amb què pagaràs? · opcional» (the notes and coins); the footer's wallet button crossfades into one green button (`pay-swap`): «Demanar i pagar», with the sub «2,50 € en recollir-la». |
| 7 | Taps «Demanar i pagar» | `busy` («Enviant»), and in a moment the Order page: «Per pagar · 2,50 €», the number «24» lands, and «Rebuda». |
| — | (later) | «Llesta! Passa a la barra i digues el 24» (§ 5). They pay at the bar, and the bar marks it handed over: «Recollida». |

**6 taps** from the menu the first time. The next order remembers «A la barra»; how they pay starts on the first card
again (18 Dec, comandes: Bizum, or the wallet, first): 5 taps for a product with a choice, 4 for one without (+, the
cart bar, «Efectiu», «Demanar i pagar»).

### 3.3 A second order

The player's beer (order 23) was handed over; they want another and some crisps.

| # | The player | The app |
|---|---|---|
| 1 | Taps «Barra» | Menú, since no order is open. At its top: «L'última: Cervesa · Repeteix» (`reorder-strip`). |
| 2 | Taps «Repeteix» | The beer's sticker flies to the cart bar (`reorder`), and the cart bar rises: «Cistella · 1 · 3,00 €». |
| 3 | Taps «+» on «Patates xips» | Added (`add-fly`); the total ticks to 5,00 € (`total-tick`). |
| 4 | Taps the cart bar | The Cistella, with the table and the name from last time, and Apple Pay chosen (the first card: Bizum where it's offered, else the wallet; how they paid last isn't kept, 18 Dec). |
| 5 | Taps the Apple Pay button | + the wallet's. |

**4 taps** plus the wallet's; 3 for a plain repeat. «Repeteix» is also on every past order in Comandes (`Torna a
demanar` on an expired or cancelled one).

- **With an unpaid order still open** paying later is still offered (comandes ADR 0018: the limits are only a ceiling,
  10 orders and 1000 €). If what the phone owes, this one included, passes the event's `payFirst` (30 € by default), it
  says so under the pick (§ 4.5) and the order starts on hold (§ 4.7).
- **Two open orders** both show in Comandes as big cards, the newest first. The home's pill shows the one to act on
  first, with «+1» beside it (§ 5.2).

### 3.4 A refused order

The server refuses an order with a problem+json `code`. The phone **never loses the cart**: the Cistella stays (or
comes back, `bar-pop`) with the reason where it applies, the total ticks to the truth, and the button explains what's
next. With the Express Checkout Element, the phone first calls `event.paymentFailed({ reason: 'fail' })`, so the
wallet's sheet shows the failure and closes; nothing was charged (the order was refused before any payment).

| Code | Where it shows | What the player sees | What they do |
|---|---|---|---|
| `priceChanged` (with `total`) | A red-edged Notice at the top of the Cistella, and each changed line | «Han canviat els preus. Revisa-ho.» The menu is fetched again; each changed line shows its old price struck through and the new one ticking in (`price-changed`); the total ticks to the new one; the button reads the new total | Tap the button again (1 tap, + the wallet's) |
| `priceChanged` with `lines` (a price label changed since the line showed it: comandes ADR 0013, 6aebd48) | The Notice, and the line | «Cartró normal: ara és des de la Quina 4. Revisa-ho.» (the line's entry and its label now; without a label now, as the row above). The menu is fetched again; the card's line carries on with its new label and price, glowing with its note (§ 3.11, `card-carried-on`) | Tap the button again |
| `soldOut` (with `remaining`) | The line, red-edged, and a Notice | `remaining > 0`: «Cervesa: en queden 2», with a one-tap «Deixa'n 2» on the line. `0`: «Cervesa: s'ha esgotat», the line greyed with «Treu-ho». The menu row shows «Esgotat» or «Queden 2» | One tap fixes the line, then order again |
| `soldOut` with `variantId`, `optionSoldOut` (shared stock: comandes d31d68b) | The first line with that variant or option, red-edged, and a Notice | A variant's stock item ran short (Refresc · Nestea): «Nestea: en queden 2» with «Deixa'n 2», or «Nestea: s'ha esgotat» with «Canvia» (another variant). An option's (a Combinat's Nestea, `remaining` sent): the same with the option's name; sold out by hand: «Canvia». The line keeps it at once, even when the menu read again doesn't say how many are left (it says only from 5 down); the stream's `soldOut` and `remaining` keep the menu's chips true | One tap fixes the line, then order again |
| `orderingPaused` | A Notice at the top of every bar page, and the button | «La barra està plena. Torna-ho a provar d'aquí a uns minuts.» The button disables: «Ara no es pot demanar». The cart is kept. When the public stream says ordering resumed, the Notice turns green, «Ja pots demanar!», and the button lights up with a pop (`ordering-resumed`) | Wait; nothing to tap |
| `unpaidLimitReached` (comandes's ceiling only: 10 orders, 1000 €) | A Notice | «Tens massa comandes per pagar. Paga aquesta ara.» The phone's way to pay now is chosen (`choice-pick`: Apple Pay, Google Pay, Bizum or «Targeta», § 7.1) and the footer turns back to its button (`pay-swap`) | 1 tap (+ the wallet's) |
| `amountTooLow` (a payment under 0,50 €, Stripe's and the bank's minimum; comandes 1c59a49) | «Com pagues?» and a Notice | «Amb el mòbil, mínim 0,50 €. Tria l'última opció.» «Targeta» (and Bizum) disables with that reason, the wallets leave the list (Apple: "Don't … make it appear unavailable"), and paying later is chosen (`choice-pick`) | 1 tap |
| `eventNotOpen` | Every bar page | «La barra està tancada.» (before it opens: «La barra encara no ha obert.»; after: «La barra ha tancat. Gràcies!»). The menu stays readable; the cart bar and the buttons disable | Nothing |
| `rateLimited` | A Notice | «Espera un moment i torna-ho a provar.» The button is disabled for 5 s, its label counting down | Tap again |
| `validation` | A Notice | «Alguna cosa no quadra. Revisa la cistella.» A line that fails an option rule is red-edged with «Canvia» | Fix the line |
| `forbidden` (a blocked customer) | A Notice | «No pots demanar des d'aquest mòbil. Parla amb la barra.» | Nothing |
| anything else | A Notice | «Alguna cosa ha fallat. Torna-ho a provar.» | Tap again (same idempotency key) |

Each refusal shakes the button once (`refused-tap`), plays the refused thud, and buzzes the error pattern on Android
(§ 10). The Notice drops in (`notice-drop`).

**Prevention before the tap:** the phone already knows most of these from the menu and the event's public stream
(availability, `remaining`, paused, open). The Cistella shows them on the lines and the button **before** the player
taps, so a refusal is rare and the table above is the fallback.

### 3.5 A payment that fails or is cancelled

| Case | When | What the player sees | Next |
|---|---|---|---|
| **The wallet's sheet is dismissed** | Before the order is placed (the Express Checkout Element's `cancel`) | Nothing changes: no order was created. The Apple Pay button is there again | Tap it again, or pick «Targeta» |
| **The card is declined** (`card_declined`, `insufficient_funds`, `expired_card`, `incorrect_cvc`) | After the order was placed (`awaitingPayment`) | A red box Notice in «Com pagues?», over the card form, in the page's flow (`PayTrouble`; never words over the footer's fade): «La targeta no ha passat. Prova'n una altra.» (or the specific line, § 13). The button shakes and comes back: «Tornar-ho a provar» · «3,00 € amb targeta». The order holds its stock; «Com pagues?» keeps every card, «Efectiu» and «Datàfon» included | Fix the card, tap again: the **same** order is paid (`online-payment` gives its `clientSecret`), never a second one. Or pick «Efectiu» or «Datàfon»: «Demanar i pagar» · «3,00 € en rebre-la» places that same order (`payOrderAtHandover`) |
| **3-D Secure abandoned** (`payment_intent_authentication_failure`) | Same | «No s'ha completat el pagament.» The button: «Tornar-ho a provar» · «3,00 € amb targeta», and a quiet text link «Deixa-ho estar» | Retry, pay later, or let it go (it cancels the order) |
| **The bank's page left without paying** (Back, `payment=ko`, or a page that never opened: § 7.5) | Same | The Order page: «Falta pagar-la» · «Caduca d'aquí a 12 min», «Com pagues?», the same picture cards, Bizum picked first | Pay again, or pick «Efectiu» or «Datàfon» to send it to the bar to pay at the handover (1 tap + the button) |
| **The app is closed mid-payment** | Same | Comandes shows the order as «Falta pagar-la» with «Caduca d'aquí a 12 min», and its page has the same ways as above | Pay, pay later, or let it expire |
| **A wallet fails after the order was placed** | Express Checkout's confirm | `event.paymentFailed({ reason: 'fail' })`; the page then shows the card-declined row above | Same |

Stripe's own messages are in Spanish (Stripe.js has no Catalan locale; see § 7), so the phone shows its own Catalan
line for the error codes above and Stripe's message only for anything else.

### 3.6 An order that expired while awaiting payment

An order left `awaitingPayment` for 15 minutes expires and gives its stock back (domain.md).

- In Comandes it moves to «Abans» as «Caducada · No s'ha pagat a temps. No t'hem cobrat res.», greyed, with
  «Torna a demanar» (it refills the cart, `reorder`, and opens the Cistella).
- If the Order page is showing when it expires, the status changes there (`status-step`, the `orderGone` cue).
- The pill turns slate with a ✕ and opens its alert, «Comanda caducada · No s'ha pagat a temps», for 60 s or until
  opened (§ 5.2).

### 3.7 Cancelling

Allowed while the order is `awaitingPayment` or `placed` (comandes: "The customer can cancel until the order is
ready").

| # | The player | The app |
|---|---|---|
| 1 | On the Order page, taps «Cancel·la la comanda» (a red text link under the steps; its hint «Pots fer-ho fins que estigui llesta i abans de rebre'n res.»; once part of it is the player's there's no link, § 4.7.1) | A Dialog pops in: «Cancel·lar la comanda 23?», with the text «Et tornem els diners.» if it's paid **(A1)**, and «Sí, cancel·la-la» (red) and «No, la vull» (navy). |
| 2 | Taps «Sí, cancel·la-la» | Optimistic: the order card stamps «CANCEL·LADA» (`order-cancel`), the steps grey, «Cancel·lant…» under the stamp until the server agrees, then «L'has cancel·lada tu.» |
| — | If the server refuses (`invalidTransition`: it became ready meanwhile) | The stamp lifts off (the reverse), the status comes back, and a Notice: «Ja és llesta: ja no es pot cancel·lar.» |

**2 taps.** The bar's rejection arrives as a cancellation with a reason: «Cancel·lada · La barra diu: Se'ns ha acabat
el gel», with the `orderGone` cue.

### 3.8 Ready → on its way → handed over

From the customer stream (`GET /events/{id}/customers/me/stream`) while the app is open, and Web Push when it isn't.

| Event | Order page | Home (§ 5) | Sound · haptic |
|---|---|---|---|
| `placed` | «Rebuda» step filled; the current step's segment pans stripes (an "on" state: the bar is preparing it) | The pill: paper, the sticker's orange dashes run, «23» | (the `paid` / `placed` cue at the order) |
| `ready` (pickup) | «Llesta!» stamps in green, «Passa a la barra i digues el 23» | The pill turns green with the bell and opens its alert until the player looks (attention, § 5.3): «Llest: Estrella · Passa a la barra i digues el 23» | `orderReady` (ding-dong); Android 40-80-40-80-160; both repeat (10 s, then 30 s, up to 5 min) |
| `ready` (delivery) | «Llesta!», «Te la portaran» | Green with the table; the alert for 3 s: «Llest: Estrella · T'ho portaran» | `deliveryReady` (one soft bell); Android 30 |
| `taken` (delivery: the lines a member carries, each with its own `taken`; comandes ADR 0012, 6aebd48; or a pickup the bar brings) | «De camí», «Arriba a la taula B3» (or «Arriba ara» for a typed place), once every line still to come is carried. A line that got ready after the take waits at the bar, «Llest», and the page shows the parts (§ 4.7.1) | Green with › once a line is carried; the alert for 3 s: «De camí: Estrella · Arriba a la taula B3» (only the lines a member carries). A pickup's open alert ends by itself | `onTheWay` (a rising chime); Android 20-60-20 |
| `handedOver` | «Lliurada» (or «Recollida») with ✓ on every step; the page stays | The pill fades to paper with the ✓ for 3 s, then shrinks away; «+ Cartró» comes back | None (a part handed over while more is to come: the `handedOver` blip, no buzz) |
| `ready` → `placed` (a station undid it) | The step goes back, «Rebuda» | The pill goes back to paper with the dashes; the alert for 3 s: «De nou en preparació: Estrella · T'avisarem» (a pickup's open alert ends by itself) | `backToMaking` (two falling notes); Android 50-100-20 |

The pill is tappable (it opens the Order page); its alert never covers the drum or the Check's ribbon (§ 5.4).

### 3.9 Offline mid-checkout

The app's own connection strip («Sense connexió · reconnectant…», `offline`) covers the home. Inside the bar drawer:

| When | What happens |
|---|---|
| Offline before tapping the button | The footer's button disables: «Sense connexió». A wallet's button gives way to it (`pay-swap`: it can't work offline). The cart and the choices stay. The moment the connection is back, the button comes back with a pop |
| The order request fails on the network | The button stays `busy` and reads «Reconnectant»; the phone retries with the **same idempotency key** when the connection is back (safe: comandes keeps keys 24 h), at most for 60 s, then «No s'ha pogut enviar. Torna-ho a provar.» with the cart intact |
| Offline after Stripe confirmed, before the number arrived | The Order page shows «Pagada ✓» and the rolling number placeholder «··» with «Esperant el número…». On reconnect the stream (with its `seq` catch-up) or `GET /orders/{id}` gives the number, which lands (`order-number`) |
| Unknown result (the confirm call itself lost) | On reconnect the phone reads the order (`GET /orders/{id}`) before anything else, and shows what's true: paid, or «Falta pagar-la» with every way to pay it |

### 3.10 The event closed or paused

| State (event info and the public stream) | Bar corner | Menú | Comandes | Cistella |
|---|---|---|---|---|
| **Ordering paused** | Normal | A slate Notice at the top: «La barra està plena. Torna-ho a provar d'aquí a uns minuts.» Rows can still be added to the cart | Normal | The button disables: «Ara no es pot demanar» |
| **Resumed** | — | The Notice turns green «Ja pots demanar!» for 3 s, then goes (`ordering-resumed`) | — | The button lights up |
| **Not open yet** | Normal | «La barra encara no ha obert.» The menu is readable; «+» is disabled | Empty | — |
| **Closed** | Normal while this phone has orders from tonight, else gone | «La barra ha tancat. Gràcies!» | Tonight's orders, read-only («Lliurada», with comandes's `autoClosed` shown the same) | — |

### 3.11 A card entry unavailable «Durant la quina» (D403, D496)

The cloud sets each card entry («Cartró normal», «Cartró especial») in the same PATCH as its price and label:
- while a round of its type is played (from its Intro to its confirmed win, D429): `unavailable` «Durant la quina»
  **to the players only** (`audience: 'customers'`, comandes 18b3e12; the user, 4 Dec: "the cards should not be
  available during the round to buy from the player app … the staff can sell it any moment", D496): a phone's order
  for it is refused (`unavailable`), the members' apps sell it as available, while a later round of its type remains;
  in the **last round of its kind** (Quina 10 for the normal card, the Quina Especial for the special one) «Durant la
  quina» goes to **everyone**: a card sold then plays nothing more (the lead's call, 4 Dec);
- once no round of its type is left (normal cards after Quina 10, the special card after the Quina Especial, both at
  the end screen): `unavailable` «Ja no es ven» to **everyone**, staff included ("of course, after the last round of
  its kind": a card is useless then);
- otherwise `available`, at the coming round's price.

| The 2026 plan | Cartró normal | Cartró especial |
|---|---|---|
| The doors | 15,00 € «Des de la Quina 1» | 5,00 € «Desgraciat i Quina Especial» |
| Quina N (1–5) on | «Durant la quina» (players), its price and label Quina N+1's | on sale, «Desgraciat i Quina Especial» |
| After Quina N's Bingo, its Break | Quina N+1's price and label | the same |
| The Desgraciat on | 7,50 € «Des de la Quina 6» | «Durant la quina» (players), «Només la Quina Especial» |
| From its last standing, the Descans | 7,50 € «Des de la Quina 6» | 5,00 € «Només la Quina Especial» |
| Quines 6–9 | as Quines 1–5 | 5,00 € «Només la Quina Especial» |
| Quina 10 on | «Durant la quina» (everyone: its last round); price and label not sent (comandes keeps 1,50 € «Des de la Quina 10») | on sale |
| After Quina 10's Bingo | «Ja no es ven» (everyone) | on sale |
| The Quina Especial on | «Ja no es ven» | «Durant la quina» (everyone: its last round); comandes keeps 5,00 € «Només la Quina Especial» |
| After its Bingo, the end | «Ja no es ven» | «Ja no es ven» (everyone) |

- **Menú:** the «Cartrons» category comes where the menu puts it: the Quina's categories are exactly «Begudes»,
  «Menjar», «Cartrons», in that order (D495; the user, 4 Dec: "in barra menu, the category pills should be: Begudes,
  Menjar, Cartrons"), and the pills and the sections follow comandes's order (the phone no longer puts the cards
  first). An unavailable entry shows its reason as a slate chip, «Durant la quina» or «Ja no es ven» (never
  «Esgotat»), its price faded, and its «+» disabled. A tap on it shakes (`refused-tap`); only one off sale to the
  players for the round (it comes back) shows a one-line note under the row for 3 s: «Es torna a vendre quan s'acabi
  la quina.»
- **It changes live:** when the round ends, the menu stream's `menu.entry_updated` makes it available again with the
  coming round's price. The chip fades out, the price ticks to the new one (`total-tick`), and the «+» comes back with
  a pop.
- **In the cart when it turns unavailable:** the line greys with «Ara no es ven: treu-ho per demanar» and a one-tap
  «Treu-ho». The button disables until it's gone: «Treu el cartró per demanar».
- **Its price label:** each card entry carries «Des de la Quina N» (comandes ADR 0013; the user's words, 3 Dec), N the
  first regular Quina the card plays, set by the cloud in the same PATCH as its price; the special card (D81: one card
  plays the Desgraciat and the Quina Especial; 5 € fixed) names the rounds it still plays, by their screen names
  (GLOSSARY): «Desgraciat i Quina Especial» before the Desgraciat, «Només la Quina Especial» from its Intro on. The Menú row, the product page, the Cistella line and the Order page show it after the
  card's name, quiet: «Cartró normal · Des de la Quina 3». Each order line sends the label it showed
  (`expectedPriceLabel`), so a label that changed since is refused, never sold at the wrong one (§ 3.4).
- **A card left in the cart carries on** (the user, 3 Dec: it "carries on to the next Quinas with the new label and
  lower price"): during the Quina it stays «Ara no es ven» (above); once the Quina is over its line orders again with
  the new label and price: the old price struck, the new one, an orange edge, and under its name «El teu cartró ara és
  des de la Quina 4, i costa menys.» («…, i costa més.» or no price words when it didn't drop; `role="status"`). The
  line glows orange and fades back over 4 s (`card-carried-on`: a colour, so it runs with reduced motion too). The
  note stays until the player orders; no red Notice for it (it's good news). Any other line whose price changed still
  shows «El preu del cartró ha canviat.» / «Han canviat els preus.»
- **After the handover:** the Order page of an order with a card line offers «Afegeix el cartró», a link under the
  card's line (no sub-line: the user, 3 Dec, "remove the description"). It opens «Afegir cartró» with the camera (`qr-scan`), stacked over the bar
  drawer **(Q8)**. (Card numbers sold through orders are still typed by the tech as ranges, D401.)

## 4. Screens and states

Every screen at phone width, with its states. The wireframes are at about 40 characters for a 390 px phone; the night
sky is behind the drawers, as today. `[ ]` is a button, `( )` a chip or radio, `▸` a push, `▓` the sheet's footer.

### 4.1 The home's corners

```
│                                        │
│   …cards / Historial scroll here…      │
│                                        │
│╭───╮                            ╭─3──╮│   ← the badge: the cart's count only
││⏰ │   [ + Cartró ] or (🍺 23 🔔)  │🥤  ││   ← «+ Cartró», or the live order pill (§ 5.2)
││Info│                           │    ││
╰┴───╯                            ╰Barra┘
```

| State | Left «Info» | Right «Barra» |
|---|---|---|
| Ordering off (no comandes event) | Shown | Not drawn |
| Nothing in the cart, no open order | Shown | Shown, no badge |
| Cart has items | — | A small orange count disc on the disc's top edge: «3» (`corner-badge`) |
| An order open | — | No change: the order is the pill's, between the corners (§ 5.2) |
| Offline | Greyed with the home (the veil) | Greyed; the badge stays |
| A drawer open | Covered (as today) | Covered |

### 4.2 The Info drawer

```
╭──────────────────────────────────────╮
│ ━━━━                              ✕  │
│ INFO                                 │
│ ╭───────────────┬──────────────────╮ │
│ │▓▓▓ PREMIS ▓▓▓▓│      HORARI      │ │  ← SegmentedControl (tabs)
│ ╰───────────────┴──────────────────╯ │
│  ‹      QUINA 3 · ARA          ›     │  ← D244's round selector
│  ┌ Línia ───────────────────────┐    │
│  │ …prize bundle…               │    │
│  └──────────────────────────────┘    │
│  ┌ Quina ───────────────────────┐    │
│  │ …                            │    │
╰──────────────────────────────────────╯
```

States: as PrizesView and ScheduleView today (loading, no plan, locked rounds, offline). Tab change: `info-tab`.

### 4.3 The bar drawer · Menú

**4 Dec (the user's review of the test game):** no category chips ("we have few itens, so we dont need the shortcut pills at the top"); the «+18» chip is the «no one under eighteen» sign (AdultsMark, comandes's drawing, «Només per a majors d'edat»); a row with choices has the stepper's shape with › for + («›», «− n ›» in one configuration, «n ›» with several; logic/menu-rows.ts `rowControl`), not «Tria ▸»; the sublines of Clara and Palitos are gone from comandes's menu (the feature stays). Where this section says otherwise, this wins.

```
╭──────────────────────────────────────╮
│ ━━━━                              ✕  │
│ BARRA                                │
│ ╭────────────────┬─────────────────╮ │
│ │▓▓▓ 🍸 MENÚ ▓▓▓▓│  🧾 COMANDES   ①│ │
│ ╰────────────────┴─────────────────╯ │
│ ┌ L'última: Cervesa  [ ↻ Repeteix ] ┐│  ← reorder strip (only with a past order)
│ (Begudes)(Menjar)(Cartrons)          │  ← category chips, the menu's order (D495), sticky, scroll-spy
│ BEGUDES                      +18 ⓘ   │
│ ┌──────────────────────────────────┐ │
│ │ [🍺] Cervesa  (+18)      3,00 €  │ │
│ │                       ( − 1 + )  │ │  ← in the cart: the stepper
│ │ [🍺] Clara    (+18)      3,00 € (+)│ │
│ │ [🍹] Combinat (+18)   des de 7 € ▸│ │  ← needs choices: «Tria» ▸ Product
│ └──────────────────────────────────┘ │
│ MENJAR   …                            │
│ CARTRONS                              │
│ ┌──────────────────────────────────┐ │
│ │ [🎫] Cartró normal · Des de la Quina 3│  ← the price label after the name, quiet
│ │                          7,50 € (+)│ │
│ │      (Durant la quina)    faded  ⊘│ │  ← unavailable: reason chip, + disabled
│ ├──────────────────────────────────┤ │
│ │ [🎫] Cartró especial · Desgraciat i Quina Especial│
│ │                          5,00 € (+)│ │
│ └──────────────────────────────────┘ │
│▓╭────────────────────────────────╮▓▓│
│▓│ (2) CISTELLA            6,00 €  ›│▓▓│  ← cart bar (sticky footer)
│▓╰────────────────────────────────╯▓▓│
╰──────────────────────────────────────╯
```

- **The header:** the tabs; the reorder strip (if this phone has a handed-over,
  cancelled or expired order tonight: its lines, in one line, ellipsised); the category chips (sticky under the tabs;
  a tap scrolls to the section, and the chip follows the scroll: `menu-scrollspy`).
- **The +18 notice:** one line under the first section with alcohol: «+18 · No venem alcohol a menors.» Every entry
  with `alcohol` carries a small «+18» chip.
- **A row** (ProductRow, COMPONENTS.md): the sticker (56 px), the name (a card's price label after it, quiet: «Cartró
  normal · Des de la Quina 3», comandes ADR 0013, § 3.11), the description (one line, if any), the
  price («des de 7,00 €» when choices change it), the chips, and its control:
  - no required choice: «+» (orange, 44 px), then the stepper «− n +» once in the cart;
  - a required choice: «Tria ▸», which pushes the Product page; with some already in the cart, a count chip «2».
  - the sticker and the name are one tap target too, «Obre Cervesa», pushing the Product page for every product: the
    only way to a product's optional extras and its note when it needs no choice, a second way in when it does
    (the orchestrator's (b) to agent F's question, 30 Nov).
- **Availability** (from the menu, live from the public stream):
  - `available`: normal;
  - `limited` (`remaining` ≤ 5): an orange chip «Queden 3»; the stepper's + stops at `remaining`;
  - `soldOut`: «Esgotat» chip, the row faded, «+» disabled (a tap: `refused-tap`). A row on sale with no whole pick
    left (every variant's stock item ran out, or a required group's options) reads the same;
  - a product with one variant on a stock item with 5 or fewer left: «Queden 3», as `limited`;
  - `unavailable`: its `reason` as a slate chip («Durant la quina», «Ja no es ven»), or «Ara no es ven»; faded;
    disabled. With `audience: 'customers'` (off sale to the players only, D496) it reads the same: the phone is a
    customer.
- **The categories** come in comandes's order (D495: «Begudes», «Menjar», «Cartrons»); the phone reorders nothing.
  comandes's additive `MenuEntry.tone` (a product's colour family) is read and not used: quina colours nothing by tone.
- **States:**

| State | What shows |
|---|---|
| Loading (first open) | The tabs, then 4 skeleton rows (sticker discs and bars, still, no shimmer: a shimmer is a loop, and the drum owns motion), «Carregant el menú…» for screen readers |
| Error | A Notice «No s'ha pogut carregar el menú.» with «Torna-ho a provar»; retries by itself with the app's backoff |
| Empty (no customer-visible entry) | «Ara no hi ha res a la venda.» |
| Offline | The last menu kept for the visit, with the app's offline strip; «+» works (the cart is local) |
| Paused / closed | § 3.10's Notice at the top |

### 4.4 The bar drawer · Product page

**4 Dec (the user's pick (e)):** the groups are grids of picture cards (ChoiceCards: two side by side, three in a row, four as 2 × 2, five or more in rows of three with the last centred), one group open at a time on a product with two or more (a done group folds into one line with its pick's sticker and «Canvia»; a later one waits, «Primer tria l'alcohol»; `group-fold`); the quick picks are chips with the combination's sticker, and a pick folds every group; a sold-out product says so in a Notice note (not a strip, which cut the words). Where this section says otherwise, this wins.

```
╭──────────────────────────────────────╮
│ ━━━━                           ‹  ✕  │
│ COMBINAT                             │
│            ╭─────────╮               │
│            │  [🍹]   │  ← big sticker (160 px); swaps with the choices
│            ╰─────────╯               │
│  Combinat (+18)              5,00 €  │
│ SUGGERIMENTS                         │
│ (Gintònic) (Roncola) (Vodka llimona) │  ← quick picks: one tap fills both groups
│ ALCOHOL · tria'n 1                   │
│ (Ginebra) (Rom) (Vodka) (Jäger)      │  ← ChoiceChips, single
│ (Whisky [Esgotat])                   │
│ AMB QUÈ? · tria'n 1                  │
│ (Coca-Cola) (Tònica) (Nestea [Queden 2])│
│ (Red Bull +1,00 €)                   │
│ NOTA PER A LA BARRA (opcional)       │  ← only if the entry allows notes
│ ┌──────────────────────────────────┐ │
│ │ Per exemple: sense gel           │ │
│ └──────────────────────────────────┘ │
│ QUANTITAT              ( −  1  + )   │
│▓╭────────────────────────────────╮▓▓│
│▓│     + AFEGEIX · 8,00 €          │▓▓│  ← disabled until every group is valid
│▓╰────────────────────────────────╯▓▓│
╰──────────────────────────────────────╯
```

- **The sticker** follows comandes's "most specific match wins" rule (packages/comandes `illustration.ts`), and
  crossfades as the picks change (`sticker-swap`: the old one fades out as the new one fades in, quickly, in the same
  place; Combinat · Gin + Tònica shows the gin tonic).
- **Groups:** the variant first («Quin?», only when the product has 2+ variants), then each option group in its order.
  Each heading says its rule: «tria'n 1» (min = max = 1), «tria'n fins a 3», «tria'n almenys 1», «opcional». Single
  groups are radio chips; multi groups toggle chips (a chip that would exceed `max` refuses: `refused-tap`). A sold-out
  variant or option (by hand, or its stock item ran out: comandes d31d68b's `soldOut`) is faded with «Esgotat» and
  can't be picked; one with 5 or fewer left (`remaining`) shows an orange «Queden 2». Each chip shows its price change,
  «+1,00 €».
- **Quick picks** («Suggeriments», comandes's `suggestions`: up to 4 whole picks, best first, e.g. «Gintònic»,
  «Roncola»): small chips above the groups, on an entry whose pick takes two or more choices (the Combinat). One tap
  fills the variant and every option (`quick-pick`: the chips it picked pop, the sticker crossfades); the chip shows picked
  while the picks are exactly it, and picking by hand works as always. One that stopped being on sale since the menu
  was read is left out.
- **Nothing is preselected** in a required single group with 2+ choices, so a player never orders the wrong drink by
  accident. A group with one choice is preselected and hidden.
- **The button** reads «Afegeix · 8,00 €» with the line total, ticking as picks change. Disabled until valid; a tap
  while disabled shakes it, scrolls to the first group missing a pick, and rings that group's heading for 1 s: «Tria'n
  un primer».
- **Editing a line** (from the Cistella's «Canvia»): the same page with the line's picks, and the button «Desa · 8,00 €».
- **Quantity:** 1 to 20, or to what's left: a limited entry's `remaining`, or a stock item's that the picks take (the
  Nestea cans are shared by Refresc · Nestea and a Combinat's Nestea, so the cart's other lines count too). When the
  cart already holds them all, the chips keep the bar's count and «Afegeix» is disabled: a tap on it shakes it
  (`refused-tap`) and says «Ja els tens tots a la cistella» by the button for 2 s.
- **States:** loading (the menu is already loaded, so none); the entry turns unavailable while open: a Notice at the top
  «Ara no es ven» and the button disabled; offline: as normal (it only adds to the local cart).

### 4.5 The bar drawer · Cistella (cart and checkout)

**The lines, the user's pick (b), 4 Dec** ("One row, tap the item to change it", after "the cistella items are wrong. they are too high and too much whitespace"; the options page https://claude.ai/artifact/NpMrX28ua8jEwMLKD4Gtyb): one row of about 55 px per line, a thin rule between them: the sticker (36 px), the line name with the «18» sign on an alcohol line and a small gold pencil on a line with choices, the generic name and the other picks (and the note) faded under it in one line; then the stepper (its − at 1 is the bin) and the line's total, whole, at the end. **Tapping the item** (sticker, name, pencil: one button, «Canvia Estrella») opens its product page; a line with nothing to choose (Aigua) is plain words. The name keeps two lines at most, the sign and the pencil after its last word, then an ellipsis (one line cut «Estrella» to «Est…» at 360 px, where the name has about 80 px). The ✎ button of 4 Dec is gone. It replaces the next paragraph's lines.

**4 Dec (the user's review of the test game), in page order:** each line has its name with the generic name faded under it («Estrella» / «Birra»), the total bigger, and ✎ beside the stepper (no «Canvia» link); under the lines «Total», «IVA inclòs» quieter, and «Qui ven i condicions» (a drawer with comandes's legal texts, `GET …/legal`); «Com t'ho donem?» is two cards side by side, each with a monocolour line drawing in the card's ink (`tray-hand`: a tray carried on an open hand; `pint-hand`: a hand taking the pint at the bar; the beer the one solid part; the user's pick of the third round, R3-S1, with the serving hand shortened); «On et trobem?» holds the location line under both (no indent, no kicker); «Com et cridem? · opcional» reads as a section title; «Com pagues?» is one slim row of cards (the brands' marks, «Targeta», «En rebre-ho» with banknote-coin), a caption under it; only the methods known to work are drawn (a wallet that doesn't work here leaves no trace, the user: "the user should nt event know it is an option if he doesnt get it"). The footer is only the button, over a fade, never scrolling: its label always says the amount (blocked: why, with the action and amount under it; a wallet: the amount beside Stripe's button), but once the order is on its way. A wrong card scrolls to the card form and focuses it (`card-fix`). Where this section says otherwise, this wins.

```
╭──────────────────────────────────────╮
│ ━━━━                           ‹  ✕  │
│ CISTELLA                             │
│ ┌──────────────────────────────────┐ │
│ │[🍺] Estrella 🔞 ✎     ( − 2 + ) 5,00 €│  ← one row; the item (sticker, name, ✎) is a button
│ │     Birra                          │ │     that opens the product page
│ │[🍹] Vodka Red Bull 🔞 ✎ (🗑 1 + ) 6,00 €│  ← the line name, quiet what it doesn't say
│ │     Combinat · «sense gel»         │ │
│ │[🎫] Cartró normal · Des de la Quina 4│  ← carried on past a Quina: orange edge,
│ │            ~~7,50 €~~ 6,00 € (−1+)│ │     the wash (`card-carried-on`), the note
│ │  El teu cartró ara és des de la    │ │
│ │  Quina 4, i costa menys.           │ │
│ └──────────────────────────────────┘ │
│ COM T'HO DONEM?                      │
│ ╭──────────────────────────────────╮ │
│ │(●) 🪑 Te la portem                │ │  ← RadioCard
│ │     ╭────────────────────────────╮ │ │
│ │     │📍 A la taula B3   Canvia › │ │ │  ← the location line: opens the map
│ │     ╰────────────────────────────╯ │ │
│ │( ) 🍸 A la barra   Et cridem pel núm.│
│ ╰──────────────────────────────────╯ │
│   …with «A la barra» picked:          │
│ │( ) 🪑 Te la portem                │ │
│ │(●) 🍸 A la barra   Et cridem pel núm.│
│ │     │📍 Si no vens, te la portem │ │ │  ← the line moves under it (D499): a quiet kicker
│ │     │   A la taula B3   Canvia › │ │ │     over the table
│ COM ET CRIDEM? (opcional)            │
│ ┌──────────────────────────────────┐ │
│ │ El teu nom                       │ │
│ └──────────────────────────────────┘ │
│ COM PAGUES?                          │
│ Ara, amb el mòbil                    │  ← picture cards, two to a row, in
│ ┌────────────────┐┌────────────────┐ │     two labelled groups
│ │█   bizum      █││  💳  Targeta   │ │
│ └────────────────┘└────────────────┘ │
│ ┌──^─────────────────────────────────┐│  ← the picked card's panel, a notch
│ │ El teu mòbil [               ]   ││     pointing at it
│ └────────────────────────────────────┘│
│ Quan te la portem                    │
│ ┌────────────────┐┌────────────────┐ │
│ │  💶  Efectiu   ││  📟  Datàfon   │ │
│ └────────────────┘└────────────────┘ │
│ ┌ DADES DE LA TARGETA ─────────────┐ │  ← the Payment Element, only with
│ └──────────────────────────────────┘ │     «Targeta» picked
│▓ Total · IVA inclòs        14,00 € ▓▓│  ← footer: total (ticks)
│▓ Ven Assoc. Juvenil Barrakudes ·    ▓│  ← the legal lines (§ 8)
│▓ sense dret de desistiment · Privadesa│
│▓╭────────────────────────────────╮▓▓│
│▓│             Pay                │▓▓│  ← the picked method's button: the
│▓╰────────────────────────────────╯▓▓│     wallet's own (Stripe) or ours
╰──────────────────────────────────────╯
```

- **Lines:** sticker (40 px), the line name (comandes ADR 0011: «Estrella», «Gintònic», «Combinat de rom»: the pick
  as comandes names it, `resolveLineName` on the menu and the picks) on its own line, and under it, quiet and smaller,
  a card's price label and the picks the name doesn't say («Fanta Taronja», «Des de la Quina 3»; only when there is
  one; the lead, 3 Dec: «Cartró normal · Des de la Quina 4» broke as «Cartró / normal · Des / de la Quina 4» at 360
  px), the note under that, the stepper, the line total. A card carried on past a Quina says so under its name
  (§ 3.11). «Canvia» on a line
  with choices pushes the Product page in edit mode. The stepper's − at 1 removes the line (`line-remove`); an undo
  Toast isn't needed: «+» on the menu puts it back in one tap.
- **Com t'ho donem?** (Q12's (a), the user, 1 Dec) Two RadioCards: «Te la portem» (the table icon; chosen first, Q4)
  and «A la barra» («Et cridem pel número», the glass).
  - **Every order says where the player is** (D499; the user, 4 Dec: "Always ask"), pickups included: a pickup sends
    it as its `destination` (comandes 18b3e12), so a member can bring it if the player doesn't come (D497, § 4.7).
  - **The location line** sits under the card picked: a navy piece with the `map-pin` icon and the phone's saved table
    or place (Ajustos's, or one typed while ordering), prefilled, so a saved place costs no tap: the order button is
    the one tap that sends it. Under «Te la portem» it's where the order goes: «A la taula B3 · Canvia ›», or a typed
    place (two lines at most, its box always two lines high). Under «A la barra» it's where a member brings it if the
    player doesn't come: «Si no vens, te la portem a la taula B3 · Canvia ›», drawn in two parts so the table never
    ends in an ellipsis at 360 px (a quiet kicker «Si no vens, te la portem» in the text face over «A la taula B3» or
    the typed place; the button named with the whole sentence, «Si no vens, te la portem: vora la porta» for a place). With nowhere saved, «Tria on ets ›» under either. A tap opens the table map (§ 4.9) stacked over the bar
    drawer, titled «On t'ho portem?», without «Treu la taula». A pick or a typed place there is the phone's
    destination too, and the line rolls to it as the map starts to leave (`table-saved`).
  - **Picking the other card moves the line** under it (`destination-move`): «A la barra» glides by the line's height
    (FLIP) while the line fades in at its new place (220 ms cubic-out; at once with reduced motion), so nothing crosses
    and the page keeps its length. (It replaced 1 Dec's `destination-dim`, the line dimmed under «Te la portem»
    while «A la barra» was picked: the line now has words for both.)
  - **Nowhere saved:** the order button reads «Digues on ets», for «A la barra» too, faded but still tappable
    (`aria-disabled`, never `disabled`: a disabled button gets no tap, 4 Dec fix round); a tap on it shakes it
    (`refused-tap`), scrolls the line smoothly into view, focuses it and gives it the red missing-pick ring for 1 s, as
    `choice-pick`'s missing group. A line that can't be ordered as it is («Ajusta la cistella», «Treu el cartró per
    demanar») comes first: the tap brings that line in, focuses its fix («Treu-ho») and rings it the same way.
  - «En un altre lloc», «A una taula» and «Canviar taula» are gone: a typed place is the map's «Un altre lloc».
- **Com et cridem?** A TextField, optional, 20 characters, prefilled with the last name used on this phone.
- **Com pagues?** (18 Dec, comandes 142fbdc and d857012, both apps, ADR 0018: the user's request after the 17 Dec
  rehearsal, «I couldn't mark the order to pay later or change payment method», and their review of the stills: "i had
  the options in horizontal using the payment logos … must be very easy to use and understand for any customer").
  Picture cards, two to a row (`PayChoices`, the DS's ChoiceCards), a name each, no sub-line, in two labelled groups,
  and one button whose words follow the pick. Every card is offered on every order: comandes's unpaid limits are only
  a ceiling now.
  - **Folder tabs** (D632, comandes c10bae0, for what is shown; D635, the user's pick C of our round 3 for how it
    looks: "i want C for everything except the «7 · The total and the small print»"). The ways as the console's folder
    tabs stacked for a phone (`OptionTabs`: icon over the name at 13 px, evenly spaced, no extra gap between the
    groups; «Ara, amb el mòbil» and «Quan te la portem» for screen readers only), the picked tab raised, in the box's
    navy, and joined to the ink-outlined box under it (`Tray line="ink"`) that holds what the picked way needs; the
    others sunk behind, muted. No 3D edge on the tabs: a choice isn't an action (the user's rule). A new tab rises
    into place (`pay-step`, `option-rise`). With large text the icons go and the names stay. The Cistella is always
    on it; the big picture cards in their two groups show only on an order's page that never said how it would be
    paid.
  - **«Ara, amb el mòbil»:** «Bizum» (its symbol in the tabs' colour, «Bizum» under it like the others, D632) and
    «Targeta» (the bank's page). Without Bizum from this page, or on Stripe, one «Targeta».
  - **«Quan te la portem»** («Quan la recullis» for a pickup that doesn't say where they are): «Efectiu» (two notes)
    and «Datàfon» (a card terminal).
  - **Picked first:** the way this phone used last, where it's still offered (comandes d857012; the user, 18 Dec:
    "last method used has preference to be preselected, of course"): the card picked in the Cistella as it orders,
    «Efectiu» or «Datàfon» said on an order's page, or a payment started there (Bizum sent, the bank's page opened,
    Stripe's form). Looking at a card without paying doesn't count. The card online is the same «Targeta» on either
    provider. On the phone's first order: Bizum, our preferred way (the user, 18 Dec: "bizum is our preferred payment
    method"), else the first. Kept on the phone (D500's key), «Esborrar dades»
    forgets it.
  - **What each way needs**, under the tabs:
    - Bizum: «El teu mòbil», «600 00 00 00» as its example (`BizumPanel`), or the kept number on its own quiet row
      (`ListRow`: the phone in a round well, the number over «El teu mòbil») with «Canviar» and a bin («Oblida el
      número»); kept until the event's `endsAt` when that's sooner than 12 h, else
      12 h, with no line about it (what they typed, kept to pay again: Article 29 Working Party, Opinion 04/2012),
      and kept while they look at another way;
    - «Targeta»: «A la pàgina segura del banc.» (without Bizum from this page: «Targeta o Bizum, a la pàgina segura
      del banc.»; on Stripe: «Apple Pay, Google Pay o targeta, aquí mateix.», with the wallets that work on this phone
      and the card form as chips, the card form under the cards);
    - «Targeta» while the bank keeps cards (`redsys.savedCards`, comandes 18 Dec, `KeptCardPanel`): with a card kept,
      no line: two radio rows (`ListRow`, a hairline between them; D632, comandes c10bae0): the card (`CardFace`, a
      paper card sticker with the brand's own mark; American Express's face its own blue, so no paper shows round
      its box; «···1234» with «Caduca 12/29» under it, a bin «Oblida la targeta: Visa acabada en 1234»), and «Una
      altra targeta» (a dashed card outline, «A la pàgina segura del banc»). With the card the button
      shows only «Demanar i pagar» · «12,50 €» (on an order's page «Pagar 12,50 €»), and a screen reader hears «amb la
      targeta acabada en 1234» after it; with the other, «… 12,50 € amb targeta». None kept:
      the line, then the Switch «Recorda-la per a la propera», never on to start with (consent is the only
      lawful ground to keep a card: EDPB Recommendations 02/2021, CJEU Planet49, Visa's and Mastercard's
      stored-credential rules), sent only while none is kept. Never under Bizum;
    - «Targeta» while the card is typed on this page (`redsys.cardForm`, comandes ADR 0021, 23 Dec, D671;
      `TypedCardBox`): no line about the bank's page. One box labelled «Targeta», a text field's paper, line and ring: the
      number, and under it the expiry and the CVV (Redsys's frame, so iPhones fill the three in one tap), then «Recorda-la
      per a la propera». With a card kept, the box comes under the rows once «Una altra targeta» («Escriu-la aquí mateix»)
      is picked. A frame that can't be used takes the box away, and the panel is the bank's page's again (§ 7.5);
    - «Datàfon»: «Et portem el datàfon.» (a pickup at the bar: «Amb targeta, a la barra.»);
    - «Efectiu»: «Amb què pagaràs? · opcional» (`CashPicker`), the notes and coins as `MoneyToken`s in our
      illustration look (D635; the ECB's colours only as a reference): the notes 5, 10, 20, 50 € in the palette's grey,
      red, cyan and orange with the ink outline and an inner frame in the fill's own shade; the coins 0,50, 1, 2 € as
      52 px discs, gold, and silver and gold as each coin is; the figure large with its unit small on its right («20 €»,
      «2 €», «50 c»; the user: "make the number bigger, and the euro symbol can be on the right small like in the
      bills"). «Ho tinc just» is a toggle button at the coins' end (comandes's BillsPicker; on: gold with the panning
      stripes). A tap adds one: a copy peeks out behind it, a paper «×2» badge at its top right; a small «−» at its top
      left takes one back (a 40 px target); nothing round it moves. One line under them, no icon (the user: "the icon
      is a blob without meaning"): «Així et portem el canvi.» before any tap, then «Portes 40 €: et
      tornem 7,50 €», «Just, sense canvi» or «Falten 2,50 €» (orange). Only the total goes (`handoverPayment: {
      method: 'cash', cashCents }`; «Ho tinc just» sends what's owed, nothing tapped `{ method: 'cash' }`); «Datàfon»
      sends `{ method: 'card' }`. The order is placed `atHandover` either way.
    - Where the notes and coins are asked is the event's (`askCashAmount`, comandes 21f4993, changing live: the event
      is read again on each `event.updated`): `always` (here, and on the order's page until it's paid), `afterOrdering`
      (not here, nor on «Falta pagar-la» before «Pagar quan me la portin»; on the order's page once it's placed) or
      `never` (not at all; «Efectiu» and «Datàfon» are still asked and saved). Absent (an older comandes): `always`.
    - The pay-first line sits in the «Efectiu» or «Datàfon» panel: «És una comanda gran: passem a cobrar-te i la
      preparem.» (what the phone owes already: «Ja en tens per pagar: …»; a night every one waits: «Passem a cobrar-te
      i la preparem.»; on an order left unpaid that doesn't say where the player is, «paga-la a la barra i la
      preparem.»). comandes's default `payFirst` is above 50 €.
  - **Under 0,50 €:** «Bizum» and «Targeta» show disabled with a chip «Mínim 0,50 €», «Amb el mòbil, mínim 0,50 €.
    Tria efectiu o datàfon.» in the panel, and «Efectiu» is picked.
  - **Said in place** (Bizum), in red under the field (`bizum-message`, `role="alert"`, the `warning` buzz): a number
    that can't be a mobile, one with no Bizum, too many tries («Massa intents. Paga amb targeta.», the focus on
    «Targeta»), or another request within 20 s, in an orange box, «Espera uns segons i torna-ho a provar.».
  - **An order left unpaid** (Back from the bank's page, a refused card, no Bizum on that number) keeps every card:
    «Efectiu» or «Datàfon» sends that same order to the bar (`payOrderAtHandover`, with its `handoverPayment`), never a
    second one. While it's being paid on the bank's side, the Cistella opens its page instead.
- **The footer** (sticky, always visible, as D188's pad): the total, the legal lines, and the pay area, whose button
  follows the pick, crossfading in one place (`pay-swap`, no layout jump):
  - **Apple Pay or Google Pay:** that wallet's own button (§ 7.1). Its tap opens the wallet's sheet at once.
  - **Ours:** «Demanar i pagar», and under it how much and how: «14,00 € amb Bizum», «14,00 € amb targeta» (with the
    lock on a bank's page), «14,00 € en rebre-la» for «Efectiu» and «Datàfon» alike (a pickup: «… en recollir-la»).
    The label stays on one line at 320 px, three figures included: the amount lives in the sub for that. On an order
    left unpaid: «Tornar-ho a provar» · «14,00 € amb targeta», or, on its page, «Pagar quan me la portin» ·
    «14,00 €» in «Efectiu» or «Datàfon»'s panel.
  - When the order can't go yet («Digues on ets»), the button refuses the same way whatever the pick.
  - While the wallets haven't answered, ours waits `busy`, as it does while Stripe.js loads.
- **Prevention:** lines with a problem (sold out, unavailable, `remaining` exceeded) are red-edged with their one-tap
  fix, and the button says what to do («Treu el cartró per demanar», «Ajusta la cistella»).
- **States:**

| State | What shows |
|---|---|
| Empty | The empty sticker, «La cistella és buida», «Tria alguna cosa del menú.», «Veure el menú» (pops to Menú) |
| Stripe loading | The footer's pay area keeps its height with a still placeholder; the button «Demanar i pagar» shows `busy` until Stripe is ready and the wallets have answered (normally preloaded); «Com pagues?» holds a still card for a wallet |
| Placing | The button `busy`: «Enviant» or «Pagant»; the page's inputs disabled; ✕ and ‹ still work, and closing doesn't cancel the order |
| Refused | § 3.4 |
| Payment failed | § 3.5 |
| Offline | § 3.9 |
| Success | Replaced by the Order page (`order-sent`) |

### 4.6 The bar drawer · Comandes

**5 Dec (the user):** "in barra drawer, also use icons for the tabs. comandes number can be a filled circle with number
inside, isntead of parentesis text. in comandes, when i have one, it shows a button with > and list of many products: it
looks bad, because the text is long and small, think how to do it better, maybe just aa label is fine to let the user
know the state or what to do", then "it may not need to look like a button, maybe another component/style would be
better. because the coomanda itself is already a button". Built the same day; where this section said otherwise
(the big OrderCard with its steps, its status line and a row listing the lines), this wins.

```
╭──────────────────────────────────────╮
│ BARRA                             ✕  │
│ ╭────────────────┬────────────────②╮ │  ← ② the open orders' count, an orange disc on the tab's corner
│ │   🍸 Menú      │▓▓ 🧾 Comandes ▓▓│ │  ← each tab with its line icon (the glass, the receipt)
│ ╰────────────────┴─────────────────╯ │
│ ARA                                  │
│ ┌────────────────────────────────────┐│
│ │ (23) [A la barra!]               › ││  ← OrderRow (card): one tap target to its page
│ │      Passa a la barra i digues el 23││     the state in the pill's word and colour (a Chip, never a button)
│ │      🍺 🥪 🍿 +1                     ││     what to do or what's next; the lines' stickers, 3 then «+n»
│ └────────────────────────────────────┘│
│ ┌────────────────────────────────────┐│
│ │ ( ! ) [Per pagar · 5,00 €]       › ││
│ │      Caduca d'aquí a 12 min         ││
│ │      🍺                             ││
│ └────────────────────────────────────┘│
│ ABANS                                │
│  (21) [✓ Lliurada]                 › │  ← OrderRow (flat): a quiet row, muted when it stopped early
│       9:47 pm                        │
│       🍺 🍟                          │
│       [ ↻ Repeteix ]                 │  ← its own button, under the row, lined up with its words
│ Només hi surten les d'aquest mòbil.  │
╰──────────────────────────────────────╯
```

- **The tabs** carry their line icons, as Info's «Horari | Premis» carry the clock and the trophy: «Menú» the glass
  (the same as «Veure el menú»), «Comandes» the receipt (a till receipt with its torn foot: the orders' common mark,
  as on food apps' «Orders» tab). The tab's count of **open orders** (awaiting payment, being made, ready; never one
  being cancelled: `store.openOrders`) is an orange NumberDisc (xs, 24 px) on the tab's top-end corner, as a
  notification badge on a button, the same on the gold thumb and on the track; none at 0. Not after the label: beside
  it, «Comandes» and its icon didn't fit a phone's half track (cut to «Coman…» at 390 and 360 px). Its words join the
  tab's name, «Comandes, 2 obertes» (`ordersOpenCount`). It pops in when a count appears, rolls to a new count, and
  shrinks away at 0 (`tab-badge`).
- **An order is one row** (`components/OrderRow.svelte` over `logic/order-row.ts`), one tap target to its Order page,
  never a button inside a button. Its number on the paper disc (s, 40 px; «··» while a payment this phone confirmed
  waits for it, the bank card on orange while it's to pay, as the pill, never a «!»; «–» on slate for one that ended with none); its state as
  a label (a Chip: information, never tappable) in the live order pill's words and colours (§ 5.2); one short line of
  what to do or what's next; its lines' stickers (the menu's own art, 32 px, three then «+2»); and ›. The products'
  names are on its page. Its name is the whole sentence: «Comanda 23: A la barra! Passa a la barra i digues el 23.
  Obre-la».

  | The order | State (colour) | Its line |
  |---|---|---|
  | Awaiting payment | «Per pagar · 14,00 €» (orange) | «Caduca d'aquí a 12 min» (none without an expiry) |
  | Being paid on the bank's side (§ 7.5) | «Pagant» (orange) | none |
  | Paid on this phone, the number on its way | «En marxa» (orange) | «Esperant el número…» |
  | Being made | «En marxa» (orange) | «La barra la prepara» |
  | Something to collect (a pickup) | «A la barra!» (green) | «Passa a la barra i digues el 23» |
  | Ready, a member will bring it | «A punt» (green) | «T'ho portaran» |
  | On its way | «De camí» (green) | «Arriba a la taula B3» («Arriba ara» for a typed place) |
  | In parts (§ 4.7.1) | the moment of the part to act on | the Order page's headline: «Passa a recollir: Birra», «Llest: Birra», «Ja tens: Birra» |
  | A pickup a member brings (D497) | its moment | «Te la portem a la taula B3» / «No t'hem vist: te la portem a la taula B3» |
  | Handed over | ✓ «Lliurada» / «Recollida» (green, pale) | the time, «9:47 pm» |
  | Cancelled | ✕ «Cancel·lada» (red, pale), muted | «La barra diu: …», «L'has cancel·lada tu», else the time |
  | Being cancelled | ✕ «Cancel·lada» (red, pale), muted | «Cancel·lant…» |
  | Expired | ✕ «Caducada» (slate, pale), muted | «No s'ha pagat a temps» |

- **«Ara»:** every open order as a card (the press resource, R4: it sinks and springs back, the small touch sound and
  buzz), the newest first.
- **«Abans»:** tonight's handed-over, cancelled and expired orders as quiet rows on the sheet, the newest first, a rule
  between them; the row's words sink 2 px when pressed. «Repeteix» (or «Torna a demanar») is its own button under the
  row, lined up with its words (beside it, it never fitted a phone with the words).
- **Motion:** a new state rises into the row (`order-row-state`); the tab's count `tab-badge` (ANIMATIONS.md).
- **The alternatives weighed** (5 Dec, mockups for the user): (b) each order as the live order pill grown to a row
  (its solid fill and stripes, the sticker, the word, the number), and (c) the big card kept (the number on its large
  disc and the steps) with a state label in place of the lines' row.
- **States:** loading («Carregant les comandes…», two still skeleton cards); empty («Encara no has demanat res.»,
  «Veure el menú»); offline (the last known orders, with the strip; they update on reconnect); error (Notice + retry).

### 4.7 The bar drawer · Order page

```
╭──────────────────────────────────────╮
│ ━━━━                           ‹  ✕  │
│ COMANDA 23                           │
│          NÚMERO DE COMANDA           │
│             ╭──────╮                 │
│             │  23  │  ← OrderNumber (rolls in and lands)
│             ╰──────╯                 │
│            (✓ Pagada)                │
│ ●━━━━━━━━━━●━━━━━━━━━━○              │
│ Rebuda     Llesta     Lliurada       │
│ LLESTA!                              │
│ Passa a la barra i digues el 23.     │  ← role=status
│ ┌ 🔔 Avisa'm quan sigui llesta  [◯ ] ┐│  ← Switch (§ 9)
│ HAS DEMANAT                          │  ← small labels: the text face (§ 1.8)
│ [🍺] 2 Estrelles (+18)        5,00 € │  ← the product's sticker; the menu's «+18» chip on an alcohol line
│ [🍹] Combinat de rom (+18)    8,00 € │  ← the line name and its «+18» on the first line,
│      Red Bull                        │     quiet and smaller under it what the name doesn't say
│ [🎫] Cartró normal            7,50 € │
│      Des de la Quina 3               │  ← a card's price label, as it was sold
│  Total                       14,00 € │
│  A la taula B3 · A nom de Pere      │
│   Cancel·la la comanda               │  ← red TextLink, until ready
│   Pots fer-ho fins que estigui llesta.│
╰──────────────────────────────────────╯
```

| Status | Header | Steps | Text | Actions |
|---|---|---|---|---|
| `awaitingPayment` (this phone paying) | «La teva comanda» | none | «Pagant…» (`busy` dots) | — |
| `awaitingPayment` (left, or failed) | «La teva comanda» | none | «Falta pagar-la», and under it «Caduca d'aquí a 12 min» **(A2)** | «Com pagues?» open, the same cards, the way used last picked (Bizum on a first order); the button in the picked card's panel, «Pagar 14,00 €» · «amb Bizum» / «amb targeta», or «Pagar quan me la portin» («Pagar en recollir-la») · «14,00 €»; «Cancel·la la comanda» |
| `awaitingPayment`, a Bizum request in the bank's app (P6, § 7.5) | «La teva comanda» | none | «Accepta el Bizum» · «Obre l'app del teu banc i accepta el pagament.» · «Tens 3:58» · «Enviat al 600 00 00 01» | «No m'arriba» (opens what to check and «Com pagues?»: Bizum again, «Tornar a enviar», and every other way, paying later included on an order left unpaid), «Cancel·la la comanda» |
| …, not accepted in Bizum's 4 minutes | | none | An orange box: «No s'ha acceptat a temps.» · «La comanda encara t'espera.» | «Com pagues?» as above, Bizum picked: «Tornar-ho a provar» · «14,00 € amb Bizum» |
| …, rejected, or `payment=ko` | | none | A red box: «No s'ha pogut pagar.» · «La comanda encara t'espera.» | The same, every way and paying later included |
| …, the bank's page never opened (15 s, § 7.5) | | none | «No s'ha pogut obrir el banc. Torna-ho a provar.» | The same |
| …, back from the bank's page with `payment=ok` | | none | «Confirmant el pagament…» (stepping dots) | No way to pay again meanwhile |
| …, still not paid a minute later | | none | An orange box: «Encara no ens ha arribat.» · «Si t'han cobrat, no tornis a pagar: arribarà en uns minuts.»; under it «Ref. …», the bank's reference | — |
| `placed` | «Comanda 23» | Rebuda ● (current, stripes panning) | «La barra ja la prepara.» | «Avisa'm», «Cancel·la la comanda»; still to pay: «Com pagues?» after «Avisa'm», what they said picked |
| `placed`, on hold (comandes's `hold`, ADR 0018) | «Comanda 23» | Rebuda ● orange, no stripes: nobody prepares it yet; «Pagada» the next step | «Ara passem a cobrar-te» (a pickup that doesn't say where the player is: «Paga-la a la barra»), and under it «Quan estigui pagada, la preparem.» Never why, nor who held it | «Com pagues?» high on the page, right after the status: paying now lets it through at once; «Cancel·la la comanda» |
| `placed`, collected first and paid (comandes 4e997f2: `releasedAt` and paid, packages/comandes `paidFirst`) | «Comanda 23» | Pagada ● (stripes panning) | «Pagada», under it «La barra ja la prepara.» A member collecting it while the page shows plays the usual paid moment (`paid-stamp`, the `paid` cue and buzz) | «Avisa'm», «Cancel·la la comanda» |
| `ready`, pickup | «Comanda 23» | Llesta ● | «Llesta! Passa a la barra i digues el 23.» | «Avisa'm» hidden (it's here) |
| `ready`, delivery | | Llesta ● | «Llesta! Te la portaran.» | — |
| `ready`, every line still to come carried (each line's own `taken`, comandes ADR 0012) | | De camí ● | «De camí: arriba a la taula B3.» | — |
| `placed` or `ready`, a pickup a member brings instead (D497, below) | | a delivery's: Llesta, De camí, Lliurada | «Te la portem a la taula B3.» / «No t'hem vist: te la portem a la taula B3.» | — |
| `handedOver` | | all ✓ | «Lliurada.» / «Recollida.» | «Repeteix»; «Afegeix el cartró», a link under the card's line (§ 3.11) |
| `cancelled` | | greyed, stamped | «Cancel·lada. L'has cancel·lada tu.» or «La barra diu: …» | «Torna a demanar» |
| `expired` | | greyed | «Caducada. No s'ha pagat a temps. No t'hem cobrat res.» | «Torna a demanar» |

- **«Pagada» as a step** (the user via comandes, 18 Dec: "When the order needs paying in advance we could add a step
  on the customer stepper (Rebuda>[Pagada]>Llesta>De camí>Lliurada)"): an order collected before it's prepared has
  «Pagada» between «Rebuda» and «Llesta», to come while it's held and the step it's on once paid. One the bar lets
  through unpaid has no such step, nor one never held. The pill and Comandes's rows show no steps: they're unchanged.
- **Payment chip:** «Pagada» (green), «Per pagar · 14,00 €» (orange; «Pagant…» whenever it's being paid: a Bizum
  request waiting, the bank's payment being confirmed, a card or a wallet confirming), «Retornada» (slate, after a refund),
  «Part retornada» (a partial refund, e.g. an ID check that removed a line).
- **«Com pagues?» on the order** (18 Dec, comandes 142fbdc; the user: "I couldn't mark the order to pay later or change
  payment method. I expected to be able to do so"): any open order that still owes shows the Cistella's same cards
  and groups (`PayOrder`), changeable until it's paid. It replaces «Paga ara amb el mòbil» and the «Com pagaràs?» chips.
  - **Where:** high on the page, right after the status, while it awaits its payment, is held, or a payment tried has
    something to say; else after «Avisa'm» and «Activa el so», the bar preparing it anyway.
  - **Placed to pay at the handover:** what they said is picked («Efectiu» for cash, «Datàfon» for the card; nothing
    if they never said). «Efectiu» or «Datàfon» saves at once (`PUT …/handover-payment`, shown before comandes answers,
    put back with «No s'ha pogut enviar. Torna-ho a provar.» or «Alguna cosa ha fallat. Torna-ho a provar.»); the
    notes and coins save their total 700 ms after the last tap. «Bizum» or «Targeta» opens that payment right in its
    panel («Pagar 14,00 €» · «amb Bizum», no extra heading); nothing saves until it's paid.
  - **Left unpaid** («Falta pagar-la»: Back from the bank's page, `payment=ko`, a refused card, the app closed): the
    same cards, the way used last picked (Bizum on a first order). «Efectiu» or «Datàfon» shows «Pagar quan me la
    portin» («Pagar en recollir-la»), the amount under it, in its panel: that same order goes to the bar
    (`payOrderAtHandover` with its `handoverPayment`; maybe on hold). Safe to repeat: a double tap, or an answer lost
    and tried again, sends nothing twice; one paid meanwhile shows as paid; one expired or cancelled meanwhile reads as
    such; offline, it's tried three times, then «No s'ha pogut enviar. Torna-ho a provar.» with the pick kept.
- **One line per order line** (comandes ADR 0011, 6aebd48; the user, 3 Dec: "this way the uis that show order items,
  can be just 1 line"): its count and line name as comandes kept it («Estrella», «2 Estrelles», «Bikini de pernil»;
  a name with no plural of its own «2 × Patates xips») with the «+18» chip beside it on the first line (the chip
  never drops to a line of its own: the name wraps first, as a last resort), then, quiet on a smaller second line and
  only when there is one, a card's price label and the picks the name doesn't say («Des de la Quina 3», «Fanta
  Taronja»); the note, in «», under it. A line from a comandes before line names reads by its product, its picks
  quiet under it. The reorder strip lists the lines the same way («2 Estrelles · Gintònic»); Comandes's rows show
  their stickers instead (§ 4.6).
- **A removed line** (ID check failed, `idCheckFailed`): struck through, with «Treta: no s'ha pogut comprovar l'edat».
- **Stickers on every line:** each line shows the illustration it was ordered with (the line's `illustration`
  snapshot; the placeholder sticker without one), with the StickerImage the menu and Comandes's rows use, `xs` (40 px),
  tilted as in lists, in a 2.5 rem column before the name, in every state: the whole order, each section of an order
  in parts, faded under a green ✓ disc in «Ja ho tens» (the drawn ✓ of `part-check` sits on the sticker's corner),
  and faded on a removed line. Decorative: the name beside it says it. The user, 3 Dec: "we should
  use the illustrations of the products."
- **«Afegeix el cartró»** is a TextLink (the DS's text-only action) under the card line's name, its words lined up with
  the name, opening «Afegir cartró» (`aria-haspopup="dialog"`, named «Afegeix el cartró»). The user, 3 Dec: "The add
  cart button is massive, remove the description … and make it a link button."

- **+18 on alcohol lines:** every line whose entry has `alcohol` carries the menu's «+18» chip (`chip18`, the same
  Chip as the menu row's) beside its name, in every state: the whole order, each section of an order in parts, muted
  in «Ja ho tens», and beside a removed line's struck-through name (the chip itself isn't struck). Its name for a
  screen reader is the chip's text, «+18», as on the menu. It's the only age wording on the page: the app never asks
  for an ID. The user, 3 Dec: "it sounds as if we dont trust our customers, and we dont want their DNI. simply they should have the +18 icon in the order screen, and if the waiter thinks is under age, the waiter will ask for it".
- **The number** is huge: Londrina, 30 % of the screen's width, ink-outlined on a paper disc; it's what the bar calls
  out. While a payment is confirmed but the number hasn't come, the disc shows «··» rolling.
- **The screen stays on** while this page shows an open order and the app is visible **(Q7)** (`keepScreenOn`, the
  same helper as the game's).
- **A pickup a member brings instead** (D497; comandes ADR 0014, 18b3e12: a member's «Portar-la», `POST …/bring`,
  turns the pickup into a delivery to where the player said they'd be, `handover.fromPickup`, announced as
  `order.updated` with `change.type` `order.handover_changed`). The user, 4 Dec: "in case he doesnt come, we can bring
  to him … and also in case we directly want to bring it to him without prompting him to come". From then on the
  order is a delivery (its steps «Rebuda · Llesta · De camí · Lliurada»), and wherever it shows it says so in
  comandes's words (packages/comandes `broughtAfterWaiting`, the same rule as comandes's customer app): «Te la portem a
  la taula B3» (or «Te la portem: vora la porta»), and **«No t'hem vist: te la portem a la taula B3»** only when
  something of it had waited ready a minute or more before the switch without being collected (a pickup brought
  straight away never blames the player, nor a part they did collect). Where:
  - the Order page's status line («Te la portem a la taula B3.»), or, in parts, the sub-line in place of the
    delivery's «Arriba a la taula B3.» / «T'ho portaran.» («No t'hem vist: te la portem a la taula B3. En preparació:
    Bikini.»); Comandes's row says «Te la portem a la taula B3» as its line;
  - the pill's alert and name (§ 5.2), in place of «T'ho portaran» / «Arriba a la taula B3»;
  - the pill's own info alert `brought` (§ 5.3): «Te la portem», «A la taula B3» / «No t'hem vist: a la taula B3»;
  - a push that rings once (§ 9).
  Once the order is handed over or cancelled the words go (the status line says «Lliurada.» as any delivery's).

### 4.7.1 An order that comes in parts (comandes ADR 0010, 3 Dec)

comandes hands an order over line by line: the beer can be on the table while the bikini is still being made. The
research is `split-orders.md` (3 Dec; Shop's "the rest of your order", Instacart's grouped items, Baymard's contradicting
statuses, NN/g's "latest update first"). The logic is `logic/line-progress.ts` (where each line is),
`logic/parts-view.ts` (the page) and `logic/parts-words.ts` (the stage words the page and the home's pill share).

- **When:** the page groups the lines only while they're at different stages (`showsParts`). An order that moves as
  one block keeps the page above exactly. A card ready from the start (its station prepares nothing) beside the rest
  being made doesn't count: that order still reads «Rebuda», as the corner does. An order handed over in two goes or
  more keeps its sections («Ja ho tens», with ✓ and times) once it's «Lliurada.».
- **Sections, top to bottom** (what the player has to act on first): «Passa a recollir» (a pickup's ready part) or
  «De camí» → «Llest» (a delivery's, waiting for a member) → «En preparació» → «Ja ho tens» (muted, a drawn green ✓ before
  each line and the time it came under its name, «9:41 pm», the clock as the app writes it). Each header has a dot in
  its stage's colour (green, orange, slate; never alone: the words say it) and its units, «Ja ho tens · 2» (read «Ja
  ho tens: 2»). Removed lines stay struck through under the sections. A line handed over straight from «En preparació»
  skips the stages between.
- **The steps stay** and keep following the order's status, which is the rest's (comandes: `placed` until everything
  left is ready). Once something is with the player, «LA RESTA» heads them with a chip of what's still missing beside
  it, in the steps' colour (orange while the rest is made, green once it's ready or on its way), so the page never
  says «Rebuda» alone while the beer is on the table. **(Q13)** The user, 3 Dec: "Instead of "ja tens x de y", i
  preffer to focus on the missing "falten 3 productes" or "falta 1 birra"." In units, over the lines not with the
  player (removed ones never count), gathered by name:

  | Missing | Chip |
  |---|---|
  | One kind, one unit | «Falta 1 Estrella», «Falta 1 Bikini de pernil» |
  | One kind, more units | «Falten 2 Estrelles»; a name with no plural of its own «Falten 2 × Patates xips» |
  | Several kinds | «Falten 3 productes» |

  The names are comandes's line names (ADR 0011, 6aebd48: each line's `lineName = { one, other }`, written by
  `countedLineName` and `lineNameFor`, mirrored in packages/comandes/line-name.ts; logic/line-name.ts `lineNameOf`
  reads it). A line from a comandes before line names is named by its product with no plural of its own, as comandes
  writes such a name: «2 × Birra».
- **The status** becomes a headline (the newest thing) and a sub-line (what's still to come), both in the
  `role="status"`. Colon forms, so nothing agrees with a product's gender (comandes doesn't send it). Line names, not
  counts, each once, the plural for more than one («Llest: Estrella», «De camí: Estrelles», «En preparació: Bikini de
  pernil»); past two, «Estrella i 2 més». The tables below use the product names of before line names; the words
  around them are the same. The payment chip stays as it is.
- **On its way** is per line (comandes ADR 0012, 6aebd48: members take lines, not orders): only a line a member
  carries (its own `taken`) is in «De camí». A line that got ready after the take is in «Llest», waiting at the bar,
  and the order is «De camí» as a whole only while every line still to come is carried. A line handed over keeps its
  `taken` as who brought it: logic/line-progress.ts reads «Ja ho tens» first.
- **«Afegeix el cartró»** shows under the card line in «Ja ho tens» as soon as that line is the player's, while the
  rest is still to come; on an order handed over whole, under its card line too (§ 4.7: a link, no sub-line).
- **Cancel:** once any line is the player's, the link goes and a muted line says «Ja tens una part: ja no es pot
  cancel·lar. Si no vols la resta, digues-ho a un membre.» A cancel refused in a race (a part handed over while the
  Dialog was open) shows the same words in the red Notice. «un membre» is comandes's own word for the volunteers («Un
  membre de Barrakudes te la porta»).

**Delivery** (to table B3; to a typed place, «Arriba ara.»):

| Mix | Headline | Sub-line |
|---|---|---|
| All being made | (as before) | «La barra ja la prepara.» |
| A part ready, the rest being made | Llest: Birra | T'ho portaran. En preparació: Bikini. |
| A part on its way, the rest being made | De camí: Birra | Arriba a la taula B3. En preparació: Bikini. |
| A part with you, the rest being made | Ja tens: Birra | En preparació: Bikini. T'ho portaran després. |
| … 8 min after that part came | Ja tens: Birra | Encara en preparació: Bikini. Si triga massa, digues-ho a un membre. |
| A part with you, the rest ready | Llest: Bikini | T'ho portaran. La resta ja la tens. |
| A part with you, the rest on its way | De camí: Bikini | Arriba a la taula B3. La resta ja la tens. |
| With you + on its way + being made | De camí: Birra | Arriba a la taula B3. En preparació: Bikini. |
| All with you | (as before) | «Lliurada.» |

**Pickup** (number 23):

| Mix | Headline | Sub-line |
|---|---|---|
| A part to collect, the rest being made | Passa a recollir: Birra | A la barra, digues el 23. En preparació: Bikini. |
| A part collected, the rest being made | Ja tens: Birra | En preparació: Bikini. T'avisarem. |
| … 8 min after that part came | Ja tens: Birra | Encara en preparació: Bikini. Si triga massa, digues-ho a un membre. |
| A part collected, the rest to collect | Passa a recollir: Bikini | A la barra, digues el 23. La resta ja la tens. |
| All collected | (as before) | «Recollida.» |

- **No ID line:** a part with alcohol says nothing about an ID; its lines carry the «+18» chip (§ 4.7). The user
  removed «Tingues el DNI a punt.» on 3 Dec (Q14).
- **The late line** comes only while nothing else is on its way or to collect (then that's what the player does), 8 min
  after the first part reached them (`LATE_PART_MS`, the line's `handedOver.at`). No time is ever promised: comandes
  has no ETA.

**Motion, sound and haptics** (one keyed list, so a line keeps its element as it moves; no document view transition:
the bar drawer is a top-layer modal and would be covered):

| Id | Trigger | What moves | Timing | Sound · haptic | Reduced motion |
|---|---|---|---|---|---|
| `part-move` | A line changes stage (the stream) | The line glides from its old section to its new one (Svelte `animate:flip`), the others make room; a header that appears or goes fades | Move 320 ms `cubicOut` (≈ `--ease-out`); headers 200 ms opacity | See below | The line is in its new place at once; headers fade 160 ms |
| `part-check` | A line lands in «Ja ho tens» | Its ✓ draws from the stem to the tip (`stroke-dashoffset` 1 → 0) and the line's text turns muted | Draw 240 ms `cubicOut` at +280 ms; colour 160 ms | — | The ✓ fades in, 160 ms |
| `part-count` | A section's units change | The count rolls (`total-tick`, RollingNumber) | 260 ms `--ease-out` | — | Changes at once |
| `part-headline` | The headline, the sub-line or what's missing («Falta 1 Bikini») change | The new words fade in where they go while the old ones leave the flow at once and fade out over them, so the height changes once; the sub-line keeps two lines' height and the «La resta» row its place (unseen) from the first part, so most steps move nothing | 200 ms opacity | — | 160 ms opacity |
| `status-step` | The rest's status changes | As before | As before | As before | As before |

- **A part handed over while more is to come:** the alert as news («Ja tens: Estrella», § 5.2) with the soft blip
  (`handedOver`), after the game's quiet; no buzz on
  any platform (the phone is often face down while they take the glass; iOS can't anyway). The last part, as a whole
  order's handover, has none.
- **A pickup's part ready:** the ready beat with the shorter doorbell (`partReady`) and Android's **40-80-120**, so a
  part feels apart from the whole order's 40-80-40-80-160; like the whole, it waits open, ringing, until the player
  looks (§ 5.3).
- **A delivery's part ready:** the pill's alert as news (a member brings it: nothing to do yet), with one soft bell
  (`deliveryReady`) and a light 30 ms tap. **Taken:** the alert as news with the rising `onTheWay` chime and 20-60-20,
  part or whole (§ 5.3).
- No confetti: the beer is the celebration, and the game owns big motion.

### 4.8 The table link's arrival (`/26/t/<id>`)

| Case | What the player sees |
|---|---|
| Ordering on, the id is in the table list | The home, with the bar drawer opening on Menú at once **(Q5)**; the table is saved (the Cistella's destination line and Ajustos say it; no chip on Menú since 5 Dec). The `added` cue and the 16-60-24 buzz, as for a card's link |
| Ordering on, the list isn't loaded yet | The drawer opens on Menú; the table is saved once the list says it's one of the event's |
| The id isn't in the list | Nothing is saved; a paper Toast: «No trobem aquesta taula.» The drawer still opens on Menú |
| Ordering off (no comandes event for this Game) | The id is saved silently; a paper Toast: «Taula desada». It's used when ordering turns on |
| A card's QR and a table's QR in a row | Each does its own thing; the table never replaces a card |
| A different table than the saved one | It replaces it (the latest QR wins), with the same chip stamp |

### 4.9 The table in Ajustos, and the table map

Ajustos gains one row, after «Instal·la l'app» and before «Sons»: «La teva taula» with the destination as its value (a
table's label «B3», a typed place cut with an ellipsis at 40 % of the row, or «Cap») and a chevron. Only while
ordering is on. It opens the table map, stacked over Ajustos; the Cistella's destination line opens the same drawer
over the bar drawer.

```
╭──────────────────────────────────────╮
│ ‹      LA TEVA TAULA              ✕  │  ← «On t'ho portem?» from the Cistella
│ ╭──────────────────────────────────╮ │
│ │ 🎁 PREMIS 🎁 │ ♫ ESCENARI ♫      │ │  ← landmark bands, icons quieter
│ │ ┏━━┓ ┏━━┓ ┏━━┓ ┏━━┓ ┏━━┓          │ │
│ │ ┃A1┃ ┃B1┃ ┃C1┃ ┃D1┃ ┃E1┃          │ │  ← five long tables of five
│ │ ┃A2┃ ┃B2┃ ┃C2┃ ┃D2┃ ┃E2┃          │ │
│ │ ┃A3┃ ┃▓▓┃ ┃C3┃ ┃D3┃ ┃E3┃          │ │  ← B3 picked: gold, ink words, no ✓
│ │ ┃A4┃ ┃B4┃ ┃C4┃ ┃D4┃ ┃E4┃          │ │
│ │ ┃A5┃ ┃B5┃ ┃C5┃ ┃D5┃ ┃E5┃          │ │
│ │ ┗━━┛ ┗━━┛ ┗━━┛ ┗━━┛ ┗━━┛          │ │
│ │ 🍸          BARRA            🍸   │ │
│ ╰──────────────────────────────────╯ │
│ UN ALTRE LLOC                        │
│ ┌──────────────────────────────────┐ │
│ │ ◯ Per exemple: vora la porta      │ │  ← the check: a ring, gold ✓ with words
│ └──────────────────────────────────┘ │
│   Treu la taula                      │  ← Ajustos only; space always kept
╰──────────────────────────────────────╯
```

- **The map** is comandes's venue map (the public table list's `map`), drawn by the design system's MapPicker scaled
  to the drawer's width: tables at their place and size, touching tables (the same x and width, not turned, edges
  meeting) joined into one long table with dividers, landmarks with a size as bands (their icon at both ends at about
  45 % opacity, the label alone in the middle; a label too long drops the icons first, then ends in an ellipsis),
  landmarks without a size as a small label at their point, areas as faint dashed rectangles. The icons: `stage` the
  music notes, `prizes` (and «premis») the gift, `bar` the glass, anything else the pin. A table's rectangle (its share
  of the outline and dividers included) is its target and never draws under 44 px: a bigger venue scrolls sideways.
- **A pick** (a tap, or Space or Enter on the focused table) fills the table gold and stamps it (`table-pick`), the
  `pick` haptic and the `tab` sound, saves it as the phone's destination at once, and 300 ms later the drawer closes
  itself (`drawer-close`, silent); taps wait meanwhile. The row or the line behind rolls to the new value as the drawer
  starts to leave (`table-saved`). Picking a table empties the field.
- **The keyboard:** the map is one radio group (one Tab stop). The arrows move the focus where the tables are drawn and
  never pick; ↓ from the bottom row moves into «Un altre lloc» (which then keeps its arrows for the text). A table's
  name for screen readers is «Taula B3» (the label alone when it starts with «Taula»).
- **«Un altre lloc»** is a plain labelled TextField, 40 characters, «Per exemple: vora la porta», with a check on its
  left inside the box: an empty ring while it's empty, gold with a ✓ once it holds words (`place-chosen`); the box
  never changes colour. Typing chooses the field: any table's gold goes at once. The place is saved as typed, 300 ms
  after the last key and when the field is left (and as the drawer leaves); an emptied field leaves nothing chosen.
  Done or Enter closes the drawer.
- **«Treu la taula»** (Ajustos only): a quiet TextLink under the field, shown once a table or a place is chosen. It
  clears either, the destination becomes none, the drawer stays open and the focus rests on it (`table-clear`). Its
  space is always kept: it fades in and out (opacity and visibility), so nothing moves.
- **States:** loading («Carregant les taules…»), error (the red Notice and «Torna-ho a provar» under it), offline (the
  map read earlier in the visit, or the error), empty («Encara no hi ha taules.»: no map yet, or no table on it). The
  field works in each.
- **The map changing while it's open** (comandes's `venue_map.updated`): the picker redraws in place, the gold staying
  on a table that's still there; a saved table that's gone becomes none.

## 5. The home's view of a live order

The user, 3 Dec: "i want the pill to be in between the corner buttons. so we need to use space better, it has too much
text. think of this as apple does with the dynamic island and live activities. we have to show the order updates
clearly and minimal, while keeping our app style." Their two decisions the same day: (1) the «Barra» corner's badge
shows **only the cart's count**; the pill owns the order. (2) While an order is live the pill **replaces «+ Cartró»**
in the centre slot; «+ Cartró» comes back when no order is live. The research is `cards-and-pill.md` › Question 2
(Apple's Live Activities: "a graphic and one value", "alert people only for essential updates", "move existing elements
rather than removing them"; Android 16's Live Updates chip; MDN's live regions). Their review the same night: "the pill
when folded is too small, there's more space to use. and the illustration could be larger. when there's something that
requires attention the phone should vibrate and make sound, and the order pill stay expanded until user acknowledges
(and sound and vibration also stop), so no auto close on important things such as ready to pick up. the other info about
the order, can expand and auto close shortly. different sounds for the events and vibrations are also nice." The logic
is `logic/pill.ts` (pure: the looks, the words, the pick), `logic/pill-alerts.ts` (pure: each change's event, its kind,
its sound and buzz, the ring's schedule, what looking is), `pill.svelte.ts` (the alerts open, the endings' timers),
`ringer.ts` (the repeats) and `PlayerApp.orderMoment` (when, after § 5.4's quiet); the components are
`components/OrderPill.svelte` and `PillSticker.svelte`.

**The user's review of the test game (4 Dec), built the same day:** "It is very empty in the center. We could show the
status" (the status word); "the animated crcle on the product image is a good idea, but i dont like execution. i think
would be better to make a solid color pill and a animated bg, like the hold buttons in console" (the solid fill, R3's
stripes, no ring); "the slight white shade on the bottom of the pill takes space and moves everythig slightly up … that
element should not be part of the layout" (the content centred on the whole face); "when i tap it, the animation to open
the order drawer should not be the same as when i tap the corner button … it should come from the bottom center"
(`drawer-open` out of the bottom's centre); "The pill showuld not hide when a drawer is opened. it should stay there and
keep updating", made clear the same evening: "i literally meant that when a drawer opened the pill did a hide
animation. what i did not mean is that i wanted the pill to overlap the draewer. i want the drawer to cover (so it
becomes hidden) the order pill. so the pill is in the same place when i open the drawer and when i close it (exept if
it expanded, or finished fo course)" (the pill stays on the home under the drawers, with no motion; the drawers' banner
of 3 Dec is back); "thepill should slide up from the bottom of the
screen. and to hide, same, slide under it. use a elastic easing" (`order-pill-in`, `-out`); "when order changes state …
we should have joyful ,and meaningful animations. also using particles or light beams (like the quina celebration bg)
… (the effect should end automatically if user is not required to do an action)" (`order-pill-beat`, `-beams`).

### 5.1 The right corner's badge: the cart only

The badge is a disc on the corner's top-left edge (towards the screen's centre), with an even gap all round its ring
(the DS rule). It shows **the cart's count** («3», a small orange disc, `corner-badge` pops it in and ticks it), or
nothing. An order never shows there: Apple's rule, one surface per update. The corner's accessible name is «Barra» or
«Barra: 3 a la cistella».

### 5.2 The live order pill

**Where.** In «+ Cartró»'s slot, centred between the corner discs (`bottom: safe area + 1.25rem`), on both views
(Historial and Cartrons). The corners are 208 px discs centred 12 px below the screen's bottom corners, with a 4 px
shadow ring; their curve leaves more room higher up, so a stadium as tall as 58 px fits wider than a 44 px one. The
compact pill is **58 px tall and as wide as the room between the discs with a 12 px gap to each** (the column less the
disc and 0.5rem, at most 12rem):

| Screen | Room at the pill's height (8 px gap) | The compact pill | With «+1» |
|---|---|---|---|
| 360 px | 155 px | 144 × 58 | the pill's content (≈ 115) + 6 + the 32 px disc ≈ 153 (gap ≈ 8) |
| 390 px | 185 px | 174 × 58 | 136 + 6 + 32 = 174 |
| 412 px | 207 px | 192 × 58 (the 12rem cap) | 154 + 6 + 32 = 192 |

The sticker's disc is 44 px (the sticker 33 px; it was 32 and 25), 2 px inside the face all round; the number is
Londrina at 1.625rem (its regular cut, 400, since 5 Dec: "the number in bold is hard to read on that font when small";
the same for «+1», the NumberDiscs xs and s and the cart bar's count, tokens.css `--font-weight-display-small`) and the
glyph 1.125rem, at the face's end. It
shows while any order is open (awaiting payment, placed, ready, on its way) or has just ended (the ✓ for 3 s, a cancel
for 60 s), **on the home only, under the drawers** (the user, 4 Dec: "i want the drawer to cover (so it becomes hidden)
the order pill"): a drawer opening covers it with no motion of the pill's (no hide), and closing finds it in the same
place and the same state. While a drawer covers the home the pill keeps the look it had when the first drawer came
(`logic/pill.ts coverPill`, the app's `homePill`); what changed meanwhile (a new order's pill, an alert, its end) plays
with its own transition once the home shows again (`order-pill-in`, `-grow`, `-step`, `-out`), and its beams and confetti
puffs wait too. An order ready while a drawer is open says it in **the drawers' banner** (below). «+ Cartró» follows the
pill the home shows and fades away as the pill rises and comes back as it goes (`add-card-float`); the card hint («↓» to the
card holding the song) sits above whichever is in the slot.

**Compact: a graphic, a word and one value** (4 Dec). Leading, the line's **sticker** (the menu's own art, the line the
moment is about) on a 44 px paper disc; in the middle a **status word** (Nunito 900, 15 px, stepping down to 11 px to
fit at 360 px: `order-pill-word`); trailing, the order's **number in Londrina** (the glyph it had went: the word says
it). **Narrow slots** (the 14rem corners of 4 Dec: 128 px at 360, 158 at 390, 90 px with «+1»): where the word doesn't
fit beside the sticker even at 11 px, a ✓ or ✕ disc stays and the word goes (the disc is the moment at a glance: the
user's solid ✓ and ✕ of 4 Dec); a line's sticker steps out and the word takes its room; where even that doesn't fit the
word, the sticker stays without it, and only where the sticker and the number can't both fit (90 px) does the number
sit alone in the middle (the name still says it all). The fit is worked out, never tried on the page (a hidden probe
as wide as the compact pill, the canvas's text metrics at each step's own size and spacing, `logic/pill-fit.ts`, which
also draws the word with them: the word shown before never changes the fit, the stale fit of 5 Dec), so it never
shifts the layout. The number's own room is
measured the same way, in Londrina (fix round, 4 Dec: a guess of 15 px a figure let «23» and «412» run up to 10 px into
the word; Londrina's figures are 14–19 px), so the number always shows whole, never touching the word, and the pill stays
13 px clear of the corner's cart badge at 360 and 390 px (the matrix of every word × 1-, 2- and 3-digit number × «+1»
on the DS page's home frame). The fill is **solid, in the moment's colour, and pans R3's stripes while the bar works on it** (`order-pill-stripes`,
as the console's hold buttons and the Order page's steps). Its 3D edge (the fill's own dark shade) and its drop are
paint: the content is centred on the whole face. It sinks on a press (R4), and it's a `<button>` that opens that order's
page; from the pill the bar drawer grows out of the bottom's centre, not the corner.

| Moment | Fill | Stripes | Word | Trailing | Alert |
|---|---|---|---|---|---|
| Awaiting payment | Orange | — | Per pagar | the bank card (`card-pay`, outlined as the figures are; no number yet, never a «!»: the user, 5 Dec) | — |
| Being paid on the bank's side (P6: a Bizum request waiting, or a payment being confirmed) | Orange | Panning | Pagant | the bank card | — |
| On hold until it's paid (comandes's `hold`, ADR 0018) | Orange | — (nobody prepares it yet) | Per pagar | «23» | — (named «Comanda 23. Ara passem a cobrar-te. Quan estigui pagada, la preparem. Obre-la.»; a pickup that doesn't say where the player is: «Paga-la a la barra») |
| Paid here, the number on its way | Orange | Panning | En marxa | «··» | — |
| Being made (a part may be the player's already) | Orange | Panning | En marxa | «23» | — |
| Something to collect (pickup: the whole order or a part) | Green | — (the gold beams turn behind it, `order-pill-beams`) | A la barra! | «23» | **Attention:** open until the player looks (§ 5.3) |
| Something ready a member will bring (delivery) | Green | Panning | A punt | «23» | Info, 3 s |
| On its way (a member took it) | Green | Panning | De camí | «23» | Info, 3 s |
| A part handed over, more to come | As the rest's moment | The rest's | The rest's | «23» | Info, 3 s («Ja tens: Estrella») |
| Handed over (all of it) | Green; a solid green ✓ disc takes the sticker's place | — | Gaudeix! | «23» | No alert, silent: the ✓ 3 s, then it sinks away |
| Cancelled or rejected by the bar | Slate; a solid red ✕ disc takes the sticker's place | — | Cancel·lada | «23» | **Attention:** open until seen; then it goes |
| Expired unpaid | Slate; a solid red ✕ disc | — | Caducada | none: it never had a number (a «!» there read as a number cut off, fix round 4 Dec); the word takes the room | Info, 3 s; it stays 60 s or until opened |
| Back to being made (a station undid «ready») | Orange | Panning | En marxa | «23» | Info, 3 s («De nou en preparació: Estrella») |

The words, with the alternatives weighed (4 Dec; the user: "dont use those exact words, think what are the best ones"):
«Per pagar» (the chip's words; «Paga-la»), «En marxa» (short and warm; «En preparació», the steps' word, too long at
360 px; «Preparant»), «A la barra!» (says where to go; «Recull-la!», «Vine!»), «A punt» (ready, coming; «Llesta»,
which has to agree with «comanda»), «De camí» (the app's stage word already), «Gaudeix!» (all yours, enjoy; «Fet!»,
«Tot teu»), «Cancel·lada», «Caducada» (agreeing with «comanda», as the alert's headline does).

**The effects, a ladder** (`logic/pill-alerts.ts` PILL_EFFECT; every one ends by itself; the beams only while the
player has to act): a pickup all ready: the big confetti burst, a pop and a shine, then the gold beams and a puff every
4 s until they look; a part to collect: a small burst, pop, shine, beams; a delivery ready, on its way: a small burst,
pop, shine; brought instead: pop, shine; a part handed over: a small burst and a pop; all handed over: the big burst,
pop, shine, then the ✓; back to being made, the bar's cancel, an expiry: a shake, no confetti. ANIMATIONS.md ›
`order-pill-beat`, `order-pill-beams`.

- **Several orders** (Apple's "minimal"): the pill shows the one to act on first, a pickup ready > on its way > a
  delivery ready > a cancel > the ✓ > being made > awaiting payment (the newest among equals; `logic/orders.ts actRank`,
  `logic/pill.ts pickPill`), and a detached 32 px paper **«+1»** disc 6 px beside it (a 44 px hit area; the other
  open orders: «+2»…), the two centred together in the slot (the pill gives up 38 px, down to its content) and clear of
  the corner's cart badge. The pill opens its order; «+1» opens Comandes. An order whose alert is open leads while it is.
- **Its name** (the whole sentence, colon forms so nothing agrees with a product's gender): «Comanda 23. Llest: Estrella.
  En preparació: Bikini de pernil. Passa a la barra i digues el 23. Obre-la.»; «La teva comanda: per pagar. Obre-la.»; «Comanda 23:
  ja ho tens tot. Obre-la.»; «Comanda 23 cancel·lada. Obre-la.». While an attention alert holds it open, its name is the
  alert's sentence and the action: «Comanda 23. Llest: Estrella. Passa a la barra i digues el 23. Toca per veure-la.»
  (with more waiting: «… Hi ha un altre avís. Toca per veure-la.»). «+1»: «Una comanda més. Obre Comandes.»

**The alert: the same shape, grown** (on the home; under a drawer it waits, the drawer's banner saying a ready one). Each event of an order (`logic/pill-alerts.ts`) opens it, of two kinds (§ 5.3):
**attention** (a pickup ready, whole or a part; the bar's cancel or rejection) stays open until the player looks;
**info** (the rest) folds back after **3 s**. Placed and paid change silently (their own screens say them); the whole
handover is its ✓. The pill grows **upwards above the corner discs** (its bottom 0.5rem over their tops, so the corners
stay visible and tappable) to the column's width less its 1rem insets (328 px at 360) and 84 px tall: the sticker
47 px on its 64 px disc in its ring (5 px inside the face all round), the headline and the sub-line, the number and
glyph at its end. A tap opens the order. Info: a scroll of the home or a drawer opening folds it at once. Attention: a
scroll leaves it open; under a drawer it waits (the drawer's banner says a ready one) and it's open again on the home
until they look; an info alert that comes while a drawer is open waits for the home (played if the drawers go within
1.5 s, as they were leaving). It waits for § 5.4's quiet window (at most 4 s), and while it waits the pill keeps its last look, so the green,
the alert, the sound and the buzz land as one beat.

**The drawers' banner: information, not a button** (the user's 3 Dec choice, back on 4 Dec with the pill under the
drawers). With any drawer open (Info, Ajustos, the pad, the bar drawer on another page), an order ready or on its way
that the player hasn't opened since shows at the top of the top drawer, under its title (the Sheet's `banner` slot; it
slides down out of the title bar). It's the design system's Notice (E4), a subtle green box: the green tint, one even
outline in the dark green, no 3D edge and no press (5 Dec, the user: "the banner has different border colors on each
side. it looks as if it was a unstyled html button … that banner needs to be redesigned to have vetter information
hyerarchy and layout"; its 4 px leading edge in the bright green is gone). Its hierarchy: the order's number on a green
NumberDisc (s) first; then the one thing to do or to expect, big (`--text-lg`, ink): «Passa a la barra i digues el 23»
for a pickup (or a part of it), «T'ho portaran» for a delivery ready, «Arriba a la taula B3» on its way, «Te la portem a
la taula B3» / «No t'hem vist: te la portem a la taula B3» for a pickup a member brings; under it, smaller and in the
dark green, what it's about, «Llest: Estrelles i Patates Ruedas», «De camí: Vi blanc i Bikini»; and **«Veure ›»** at
its end as its only action (named «Veure la comanda 23»), which closes the drawers over it and opens the bar drawer on
that order. With several, the newest ready or on its way shows (`readyNotice`). A cancel never shows here (the pill's
alert and the Comandes list say it). The banner itself takes no taps and no focus and isn't a
live region (the status region speaks). It **never mounts for the order on screen** (`store.viewing`), so a ready or
taken step never pushes that page down. It goes once that order's page has been opened (`seen`), and comes back only for
a part newly ready, never for one already seen.

**Looking is acknowledging.** An attention alert ends, its sound and buzz stop at once and the pill folds, when the
player sees the order: a tap on the pill (it opens the order), that order's page in the bar drawer (the drawers'
banner's «Veure ›», a push), or Comandes's list (it shows every order: the «Barra» corner opens Comandes while an alert
waits, also for a cancelled order, which leaves no order open). The bar drawer on Menú, the Cistella or a product page
isn't looking (the banner is there; the alert keeps ringing). It also **ends by itself** when the order stops asking,
read from the order as it is (`stillAsks`: the handover kind and the lines' stages, never the event's name): a member
takes the ready lines to the player, a member turns the pickup into a delivery (comandes's `order.handover_changed`,
D497), it's handed over, cancelled, or a station undoes «ready». The new state then opens as info («De camí: Estrella»;
a pickup made a delivery opens the `brought` alert, «Te la portem» · «No t'hem vist: a la taula B3», § 5.3).

**Several alerts.** One at a time, the oldest first; the others wait, and a small paper **«+1»** sits on the sticker's
lower end edge (Londrina, 24 px; «+2»…), with «Hi ha un altre avís.» in the name. When the open one ends, the next one
opens and rings from the start. An info alert while an attention one is open only speaks (its sound, its buzz, its
sentence): the pill stays on what asks.

| Moment | Headline | Sub-line |
|---|---|---|
| Something to collect | Llest: Estrella | Passa a la barra i digues el 23 (the number after «el» elided as said, «l’1», «l’11», and kept with it by a no-break space: `theNumber`) |
| Something brought | Llest: Estrella | T'ho portaran · Bikini de pernil, després |
| On its way (only the lines a member carries: each line's own `taken`, comandes ADR 0012) | De camí: Estrella | Arriba a la taula B3 · Bikini de pernil, després («Arriba ara» for a place typed in) |
| Cancelled by the bar | Comanda 23 cancel·lada | La barra diu: … (its reason), else «Toca-la per veure-ho» |
| Expired unpaid | Comanda caducada | No s'ha pagat a temps |
| A part handed over, more to come | Ja tens: Estrella | What's still to come: «Llest: Bikini de pernil · Passa a la barra i digues el 23», «De camí: Bikini de pernil», or «Bikini de pernil, després» |
| Back to being made | De nou en preparació: Estrella | T'avisarem |

Names, not counts (a bar order has 1–4 lines): «Estrella i Bikini de pernil», «Estrella i 2 més»; the plural for more than one, «Llest: Estrelles» (line names, comandes ADR 0011: `partName`, `namesOf`). The words are Nunito in the fill's
contrast colour (ink on green, orange and paper; mist on slate), `text-wrap: balance` on the headline and `pretty` on
the sub-line; Londrina is the number's only.

**The status region.** One visually hidden `role="status"` paragraph (polite, never assertive, never moves focus), in
the app's markup from the start, says one sentence per event: «Comanda 23. Llest: Estrella. Passa a la barra i digues el
23.» An attention alert's repeats say nothing more (the sentence is said once). (`ariaNotify()` is Baseline only since
Sep 2026, so the region stays the base.)

**No layout shift, ever.** The pill's box is anchored by its top-left, which never moves (`left: 50%` and a fixed
`top` in the pill's layer, a fixed layer anchored by the screen's bottom edge alone, so it stays there while Android's
URL bar slides: the user, 7 Dec, "it should be fixed even when android vh changes"; the beams are anchored by the
bottom too); it grows by its own width and height, and `translate` centres it (−50 % of its own width on every frame) and
lifts the alert, with the same easing, so the two agree. Inside, the disc moves by `translate` and `scale`, and the word
and the number sit in one flex row that grows with the pill; the alert's words are laid out at their alert width from
the start, unseen while compact, so they never re-wrap. «+1» is placed by `translate` too. The ordering e2e (`b2-pill.spec.ts`) records every `layout-shift` entry of a
visit and fails if any comes from the pill, «+1», «+ Cartró» or the card hint.

**Motion** (the user: "animations are features"; one beat, then still: the drum owns motion; an attention alert's ring is
the one exception while it sounds). Safari has no `interpolate-size`, so every size is a fixed length: the compact
width is the slot's (or its content's, with «+1»), the alert's is the column's.

| Animation | Trigger | What moves | Timing · easing | Sound · haptic | Reduced motion |
|---|---|---|---|---|---|
| `order-pill-in` | An order becomes live (placed, or the app opens with one) | The pill rises from just under the screen's bottom edge to its place on the bounce spring (about 11 % past it and back); nothing inside it moves; «+ Cartró» fades away under it (`add-card-float` out); «+1» and the beams rise with it. A drawer opening over it and closing never makes it rise again; an order that goes live under a drawer rises once the home shows | 600 ms `--ease-bounce` | None (the tap that ordered has its own) | It fades in, 160 ms |
| `order-pill-grow` | An order's event (§ 5.3), after § 5.4's quiet | The one shape resizes: width and height to the alert's, `translate` lifting it above the corners; the disc scales 44 → 64 px (the sticker 33 → 47 px) and moves from its 2 px inset to its 5 px one; the number and glyph slide to the end and down to the middle; the words fade in after half the grow; «+1» fades out. For a pickup the bell rings once as it lands (±14°, ±12°, ±6°). With more alerts waiting, their «+1» pops onto the sticker (scale 0 → 1) as it lands | 380 ms on `--pill-spring` (a gentle spring, about 3 % past the end); words 180 ms `--ease-out` at +190 ms; bell 520 ms at +380 ms; «+1» 280 ms `--ease-bounce` at +380 ms | The event's own (§ 5.3's table) | No resize in motion: the pill fades in at its new size (160 ms); the sound and the buzz stay; the «+1» is just there |
| `order-pill-ringing` | An attention alert open and still repeating its sound (§ 5.3) | A soft halo leaves the sticker's disc: a 3 px ring in the fill's contrast colour, scale 1 → 1.16 as it fades 0.85 → 0, inside the alert's face; nothing else moves, no layout | 1.6 s `--ease-out`, looping, from the end of the grow until the player looks or the repeats end (5 min) | The repeats' (§ 5.3), not tied to the loop | None: the ring stays still (the alert stays open and the sound and buzz still repeat) |
| `order-pill-fold` | Info: 3 s after the grow; a scroll of the home; a drawer opening. Attention: the player looks, or the order stops asking | The words fade out first, then the reverse of the grow, no overshoot; «+1» fades back. A compact width that changes («+1» coming or going) moves the same way | Words 80 ms linear; then 260 ms `--ease-out` | None (looking stops the sound at once) | It fades in at the compact size (160 ms) |
| `order-pill-step` | A compact change: being made → part ready, ready → on its way, the handover, a lead order swapped | The fill crossfades and its stripes fade in or out (`order-pill-stripes`); the word lifts out as the new one rises in (`order-pill-word`); the solid ✓ or ✕ disc stamps in, in the sticker's place (scale 2 → 1 from −12°; no see-through layer: the user, 4 Dec, "i dont like how it looks because it has transparency"); each event plays its beat (`order-pill-beat`: confetti, a pop or a shake, a shine) | Fill and stripes 300 ms; word 160 + 220 ms; stamp 260 ms `--ease-bounce` | The event's own (§ 5.3) | The colours and the word still change (a 160 ms crossfade); no beat |
| `order-pill-out` | No order live (3 s after the ✓, 60 s after a cancel, or opened) | A small lift, then it drops under the screen's bottom edge (back-in); «+ Cartró» rises back (`add-card-float`) | 360 ms | None | It fades out, 160 ms |
| `order-pill-press` | A finger on the pill or «+1» | It sinks onto its drop (`translateY` drop − 1 px), its 3D edge thins to a third, then springs back | 80 ms down `--ease-out`; 240 ms up `--ease-bounce` | The `floating` touch sound; Android's press 10 ms | No travel; the pressed look still shows |
| `order-pill-beams` | A pickup ready waits for the player | The gold light beams (G3 rays) turn behind the pill, a puff of confetti every 4 s, until they look; not while a drawer covers the home | One turn per 24 s, linear | The alert's repeats | None |
| Under a drawer | A drawer opens over the home | Nothing: the drawer covers the pill (no hide, no sink); on the close it's where it was, and what changed meanwhile plays then (the rows above) | — | — | — |
| Banner in | An order ready while a drawer is open | It slides down out of the drawer's title bar into the `banner` slot | 360 ms `--ease-bounce`; out 220 ms `--ease-in` (`tuckUp`) | The moment's own (above) | It fades in and out, 160 ms |

### 5.3 Events: attention or info, each with its own sound and buzz

The user, 3 Dec: "when there's something that requires attention the phone should vibrate and make sound, and the order
pill stay expanded until user acknowledges (and sound and vibration also stop) … the other info about the order, can
expand and auto close shortly. different sounds for the events and vibrations are also nice." Each change of an order is
one **event** (`logic/pill-alerts.ts pillEventOf`) and one beat, after § 5.4's quiet: the alert grows
(`order-pill-grow`), the event's own sound plays and Android buzzes its own pattern, and the status region says its
sentence. The sound and the buzz come **only with an event**, never on their own.

- **Attention** (the player has to act: go to the bar, or learn their order is off): it stays open until they look
  (§ 5.2), and its sound and buzz **repeat**: right away, then every **10 s for the first minute** (6 times), then
  every **30 s**, and no more after **5 minutes** (14 repeats; the pill stays open, still). The ring pulses while it
  repeats (`order-pill-ringing`). Looking stops everything at once. Why a pickup and not a delivery: a pickup waits on
  the counter until the player comes (the bar calls the number once); a delivery comes to them.
- **Info** (news with nothing to do now): it opens 3 s and folds; one sound and one buzz, no repeats.

| Event | When | Kind | Sound (a cue in `device/sounds.ts`: notes Hz, start s, length s, wave) | Android (ms) |
|---|---|---|---|---|
| `pickupReady` | All of a pickup is ready («Passa a la barra») | Attention | `orderReady`, a doorbell's ding-dong: 988 sine with a triangle an octave up at 20 %, 0, 0.16 · 784 the same, 0.17, 0.22 (390 ms) | 40-80-40-80-160, a doorbell: two knocks and a long one |
| `pickupPartReady` | Part of a pickup is ready, the rest still made | Attention | `partReady`, the same doorbell, shorter: 988, 0, 0.09 · 784, 0.10, 0.10 (200 ms) | 40-80-120, the doorbell, shorter |
| `cancelled` | The bar cancelled or rejected it, or removed every line | Attention | `orderGone`, a low double knock: 392 triangle sagging to 294, 0, 0.06 · the same, 0.11, 0.07 (180 ms) | 60-90-60, a double knock |
| `deliveryReady` | Something ready that a member will bring (the whole or a part) | Info | `deliveryReady`, one soft bell: 1175 with its octave, 0, 0.16 (160 ms) | 30, one light tap |
| `onItsWay` | A member took it (a delivery) | Info | `onTheWay`, a rising two-note chime: 880 with its octave, 0, 0.07 · 1319 the same, 0.07, 0.12 (190 ms) | 20-60-20, two quick taps |
| `brought` | A member turned the pickup into a delivery to the player (D497; with what they took at once, one event). Its alert: «Te la portem», sub «A la taula B3», or «No t'hem vist: a la taula B3» when it had waited ready (§ 4.7) | Info | `pickupBrought`, the chime turned round, it comes to you: 1319 with its octave, 0, 0.06 · 880, 0.06, 0.06 · 1319, 0.12, 0.11 (230 ms) | 30-60-30, two firmer taps |
| `partHandedOver` | A part is the player's, more to come | Info | `handedOver`, the soft blip: 880, 0, 0.04 (40 ms) | None: the phone is often face down while they take the glass (§ 4.7.1) |
| `handedOver` | All of it is the player's | No alert (the ✓ 3 s) | None: the ✓ says it, with the player at the bar (§ 4.7.1) | None |
| `backToMaking` | A station undid «ready» | Info | `backToMaking`, two soft falling notes: 784 triangle, 0, 0.07 · 659 triangle, 0.07, 0.10 (170 ms) | 50-100-20, a longer tap, then a short one |
| `expired` | Not paid in time | Info | `orderExpired`, the Desgraciat fall's notes: 587 → 523, 0, 0.08 · 392 → 330, 0.07, 0.11 (180 ms) | 60, the fall's single beat |

- **Volume:** every cue at the phone's cue level (−24 dBFS peak, `soundPeakGain`); a bell's overtone shares that peak.
  The repeats are the same sound at the same level.
- **The game first:** a repeat waits out § 5.4's windows (a landing's 1.5 s either side, your-song's flash, the Check's
  ribbon, a game cue sounding), up to 10 s, then that repeat is skipped; the first beat waits as § 5.4 says. The
  attention cues may wait 4 s for the quiet, the info ones 1 s (`CUE_PATIENCE_MS`).
- **Sons off** (Ajustos › «Sons», or Admin's default): no sound; the pill still opens and stays, and Android still
  buzzes (the buzz is the silent way to be told; the phone's own vibration settings apply).
- **Hidden** (another app, the screen off): nothing plays or buzzes, and the repeats wait; the push notification says
  it (§ 9). An attention event that comes meanwhile is kept: when the page shows again, the pill is open on it and it
  plays once more (also past its 5 minutes), then its repeats go on if any are left. Info events while hidden are
  dropped (the compact pill shows the state).
- **Reduced motion** (or Data Saver): the alert fades in at its size, the ring doesn't pulse; the sounds, the buzzes and
  the repeats stay (they're not motion).
- **iPhones:** no Vibration API, so sound only (and the motion). The app's audio session is `ambient`
  (`useAmbientAudioSession`), so the ring/silent switch on silent mutes Web Audio: a silenced iPhone gets the pill alone
  (and the push notification when the app is in the background, which follows the phone's own settings).
- **With the bar drawer open:** the first beat plays; if the drawer shows that order (its page, or Comandes) it's seen at
  once and nothing repeats. A cancel or an expiry on its own Order page plays there (`OrderScreen`'s same cue and
  buzz) and opens no alert.

### 5.4 Never fighting the game's moments

The player app's own moments win. The ordering moment waits for a quiet window:

| The game is… | The ordering moment |
|---|---|
| In a landing's window (1.5 s before to 1.5 s after a public `landAtMs`) | Waits until the window ends |
| Showing your-song's flash (its first 600 ms) | Waits; it then plays over the gold |
| Changing the Check's ribbon (its 300 ms rise) | Waits 300 ms |
| Playing a game cue (`busyUntil`) | The sound waits for it; the motion doesn't |
| Hidden (the page isn't visible) | Nothing plays; the push notification says it (§ 9). On return the pill is compact for news; an attention alert that came meanwhile is open and plays once (§ 5.3) |

- **The wait is at most 4 s.** After that, the moment plays anyway, but its sound never plays within 1.5 s of a
  landing.
- **No ordering motion ever touches the drum, the strip, the Check's ribbon or the cards.** The compact pill sits in
  the corners' band, inside the home's bottom room (`--player-corner-space`), so the cards' last row always scrolls
  clear of it. The alert rises above the corners (3 s for news; until the player looks for an attention alert) and may
  cover the bottom of the cards meanwhile; it never reaches the drum or the ribbon.
- **Celebration** (the green «Quina correcta!» ribbon): the alert waits until the ribbon has shown for 3 s.

## 6. Optimistic updates

| Change | At once (on the phone) | Waits for the server | How a correction shows |
|---|---|---|---|
| Add, remove, change a quantity, edit a line | The cart, the cart bar, the corner's count, the totals | Nothing (the cart is local, kept in localStorage per comandes event) | The menu stream may make a line invalid later: the line is red-edged with its fix; the total ticks |
| Handover, name, payment choice, the place | Saved as the phone's defaults | Nothing | — |
| Pick a table | Saved; the chip ticks | Nothing (the list came from the server) | — |
| «Demana» (pay at handover) | The button `busy` | The order and its **number** (never invented) | Refused: `bar-pop` back if it had pushed, the Notice, the button shakes; the cart is untouched |
| «Demanar i pagar» / Apple Pay | The button `busy`, then the Order page as soon as Stripe confirms («Pagada ✓», the number placeholder rolling) | The **number** and «Rebuda» (from comandes's stream, after Stripe's webhook) | If the stream says otherwise (a refund, a cancellation), the page follows it with its animation |
| Cancel | The stamp «CANCEL·LADA», «Cancel·lant…» | The confirmation | Refused: the stamp lifts off (`order-cancel` reversed), a Notice |
| «Avisa'm» | The switch on | The subscription stored (`POST /push/subscriptions` `{ eventId, customerId, customerProof, subscription }`: a phone follows its customer at an event) | Fails: the switch slides back off, «No s'ha pogut activar l'avís.» |
| Menu changes (price, availability) from the stream | Applied at once to the menu and the cart lines | — | The row's chip changes; a price ticks; a cart line shows the change |
| Order status from the stream | Applied at once | — | A `seq` gap reloads the orders (`GET /orders`) |

- **Idempotency:** each order attempt gets one `Idempotency-Key`, made when the Cistella's button is first tapped and
  kept until the order is known (placed, refused, or the cart changed). A retry after a network error reuses it.
- **Prices:** the phone computes totals from the menu for display, and sends `expectedTotalCents`. The server's total
  is the truth (`priceChanged`).
- **The cart lives per comandes event:** a cart from the «Assaig» rehearsal never shows on the night.

## 7. Paying: Stripe, Apple Pay and Google Pay

The flow is comandes's (api.md › Paying from the customer's phone) with Stripe's deferred-intent integration: the
Elements are created with `mode: 'payment'`, the shown `amount` and `currency: 'eur'`, before any order exists.

### 7.1 The wallets: one Express Checkout Element each (Apple Pay, Google Pay)

The player picks the method in «Com pagues?» (§ 4.5) and the footer shows **that method's own button**. Each wallet has
its own Express Checkout Element (ECE), in its own Elements group, with every other method `never`
(`paymentMethods: { applePay: 'always', googlePay: 'never', link: 'never', paypal: 'never', amazonPay: 'never', klarna:
'never' }` for Apple Pay's, and the other way round for Google Pay's), and no `layout` (comandes found on 4 Dec that
`maxRows` with `overflow: 'never'` never gets `ready` and draws nothing; Stripe: "You can't specify both"):

- **Why the brand's own button, and why Stripe's.** Neither brand lets a merchant draw a wallet's button. Apple: "Always
  use the Apple-provided API to display Apple Pay buttons… Don't create custom Apple Pay button designs or try to
  replicate the Apple-provided ones." Google: "Use only the Google Pay buttons provided by Google" and "Don't create
  your own Google Pay buttons or alter the font, color, button radius, or padding within the button". The user asked
  for "the standard pay with google pay button (or apple)", so the bottom button is the wallet's own, drawn by Stripe's
  ECE.
  - Apple would allow a neutral button of our own once the list shows the Apple Pay mark ("When using the Apple Pay
    mark to indicate Apple Pay as the selected payment method, you can create a separate custom button that matches
    your app or website design"), but only through Stripe's Payment Element with its wallet tab chosen and
    `elements.submit()` opening the sheet: the Payment Element draws its own method picker (we have ours), and
    Google's guidelines give no such leave. The ECE has no call that opens its sheet from outside its button, and the
    Payment Request Button's `show()` is deprecated ("only available in Stripe.js `dahlia` and earlier"; we load
    `endive`).
- **`always`, not `auto` (4 Dec: neither wallet showed in the user's test).** Under `auto` Stripe shows a wallet only
  "when we determine it's advantageous for your conversion", which needs the browser to say a card is ready
  (`canMakePayment`); a phone often says no although the player has the wallet (Chrome's «payment methods saved»
  setting, cards in Google Wallet but not in Chrome). With `always` Stripe shows it "when the customer is using a
  supported platform … even when the customer isn't logged in … resulting in a sign-in flow", and the wallet's own
  sheet picks or adds the card; it "still won't force them to appear on unsupported platforms". Checked on 4 Dec with
  Stripe's real test-mode answer for our domain, key and Payment Method Configuration in a Chrome that has no saved
  card: `auto` reported neither wallet, `always` both. What each phone shows (Stripe's supported-browsers table, the
  answer always Stripe's, never our reading of the user agent):

  | Phone and browser | Apple Pay | Google Pay |
  | --- | --- | --- |
  | iPhone, Safari | ✓ | ✓ (Google's own sheet in a pop-up, signed in to Google; from the Home Screen app: not yet tried on a phone) |
  | iPhone, Chrome, Firefox or Edge (iOS 16+) | ✓ | ✓ |
  | Android, Chrome (Samsung Internet and other Chromium browsers as Stripe finds them) | — | ✓ |
  | Android, Firefox | — | ✓ |
  | An app's in-app browser (Instagram, WhatsApp) | iOS: ✓ | only where Google Pay completes without a pop-up (Stripe decides) |
  | A computer's Chrome, Edge or Firefox | ✓ (a code to scan with the iPhone) | ✓ |
- **Each wallet's availability is its own.** Each element reports on `availablepaymentmethodschange` (`paymentMethods`:
  its wallet `{ available }`, or undefined when none works here); `loaderror` or no answer in 5 s counts as not
  working. The `ready` event's `availablePaymentMethods` is deprecated. Apple: "If the device doesn't support Apple
  Pay, don't present Apple Pay as a payment option."
- **Both stay mounted**, one over the other in the footer's action place, hidden (`visibility`, `inert`) until picked,
  so a pick never reloads an element (the ECE's `update()` can't change `paymentMethods`) and the place keeps one
  height. Paying at handover or offline, ours shows over them.
- **The look, within the rules:**
  - `buttonType: { applePay: 'check-out', googlePay: 'pay' }` (D501, Q11): worded, both «Pagar con …» in Spanish
    (Apple has no `pay` type; its `check-out` reads «Pagar con Apple Pay», Google's `pay` «Pagar con Google Pay»).
  - `buttonTheme: 'white'` for both, on the night ground (Apple: white is for "dark-color backgrounds", black "Don't use
    on black or dark backgrounds"; Google: "Use light buttons on dark or colorful backgrounds").
  - `buttonHeight: 55`, Stripe's most (its range is 40–55 px): the nearest to our green order button's 72 px place, so
    the swap doesn't jump. Google: "Ensure that the size of the Google Pay buttons remains equal to or larger than other
    buttons."
  - The corner radius is our order button's (`--radius-lg`, 20 px), through the Appearance API's `borderRadius`, the
    one thing we may set (Apple: "Adjust the corner radius to match the appearance of other buttons"; Google: "Fine-tune
    the button's corner roundness"; Stripe: "The Apple Pay button automatically resizes when border radius increases
    beyond a certain threshold").
  - 8 px of clear space above and below inside the action place, and the sheet's own padding at the sides (Google: "the
    minimum clear space of 8 dp on all sides"; Apple: a tenth of the height). No frame, shadow or stripes of ours round
    it: Stripe says "You can't fully customize the appearance of Express Checkout Element buttons", and a button inside
    a frame of ours would read as a button in a button.
  - What we couldn't adapt: the wallet's colours, its font and words, our hard 3-D drop and pressed motion (it's in
    Stripe's iframe, which our styles never reach), and Catalan words (below).
- **The words.** Stripe passes the wallet its Elements' locale ("You can also specify a locale"; no `buttonLocale`):
  Stripe.js's resolved locale goes to Apple's `<apple-pay-button locale>` and its language to Google's `buttonLocale`.
  Our Elements are `es` (§ 7.2), so the buttons say «Pagar con Apple Pay» / «Pagar con Google Pay» (the user, 4 Dec: "Spanish
  as a fallback if fine"). Catalan («Pagar amb Apple Pay», «Paga amb Google Pay») needs Stripe.js's `ca-ES`, a beta locale
  (`betas: ['stripe_js_beta_locales']`; without it Stripe.js says "Contact Stripe support if you need access" and uses
  `auto`, which on a Catalan phone is English). The wallets' sheets follow the phone's language.
- **`click`:** `event.resolve({ lineItems, business: { name } })` immediately, with no network call ("You must call
  this function within 1 second"; Apple: "The payment sheet must be presented immediately after the user taps the Apple
  Pay button, without any interim screens or pop-ups").
- **`confirm`:** that wallet's group's `elements.submit()`, then place the order (`payNow`, `expectedTotalCents`, the
  idempotency key). A refusal calls `event.paymentFailed({ reason: 'fail' })` and shows § 3.4. Otherwise
  `stripe.confirmPayment({ elements, clientSecret, redirect: 'if_required' })` with that group. Its result decides
  § 3.5 or the success.
- **`cancel`:** nothing to undo (no order yet).
- **The amount:** every group's `elements.update({ amount })` whenever the cart's total changes, so whichever sheet
  opens shows the page's total.
- **Domains:** Stripe offers a wallet only on a payment method domain registered on its account (the sandbox test said
  so for Apple Pay on localhost: "You have not registered or verified the domain"). quina.barrakudesbegur.org must be
  registered on the Stripe account the PaymentIntents belong to (comandes's) for Apple Pay and Google Pay to show.

### 7.2 The card form (the Payment Element)

- Shown in the body under «Com pagues?» while «Targeta» is picked, titled «Dades de la targeta»; it opens with
  `card-form-in` and goes when another method is picked (its details are kept while the Cistella is open).
- `wallets: { applePay: 'never', googlePay: 'never' }` (each has its own element, § 7.1), the card only, and no Link
  prompt (Link off, so the form is just the number, expiry and CVC). `layout: 'tabs'` with one method shows no tabs.
- **Locale:** Stripe.js has no Catalan (its supported locales list it nowhere), so `locale: 'es'`. Our own text around
  it is Catalan, and our own Catalan line replaces Stripe's message for the common errors (§ 3.5).
- **Appearance:** the Appearance API's `night` theme, tuned to the DS tokens: the sheet's colour, the ink outline, the
  DS radius, Nunito for the labels.
- **The button** «Demanar i pagar» · «14,00 € amb targeta»: `elements.submit()`, the order, then `confirmPayment` as above. Disabled while
  working, so a double tap never places two orders (Stripe's sample: "Prevent multiple form submissions").
- The line under the form: «El pagament el fa Stripe. No guardem la targeta.»

### 7.3 Loading Stripe.js

Stripe.js loads from js.stripe.com (never bundled), preloaded once the cart gets its first item or the Cistella
opens, so the wallets have answered and the Apple Pay button is ready when the Cistella shows. The publishable key comes from the event's info
(`stripe.publishableKey`, test or live by environment).

### 7.4 The success

`confirmPayment` resolving with `paymentIntent.status === 'succeeded'` is enough to show «Pagada ✓» at once (§ 6); the
number and «Rebuda» follow from comandes. The `paid` cue and its buzz play at «Pagada ✓», not again at the number.

### 7.5 Redsys (Banc Sabadell) and Bizum (P6)

Who takes paying now is the event's: `redsys` present, Banc Sabadell; else Stripe, exactly as above (`logic/bank-pay.ts`
`payWay`, read at every tap, since a manager can switch it live). The contract is comandes's docs/plan-bizum-rtp.md and
ADR 0017. The texts are its customer app's, approved by the user; that's why they use infinitives («Demanar i pagar», «Canviar a efectiu»).
Stripe.js isn't loaded while the bank takes the payments.

1. **The order first.** Paying now places the order with `paymentProvider: 'redsys'` and `returnUrl` (this page, without
   its hash or an earlier return's parameters). From then on every try pays that same order, never a second one.
2. **With Bizum from this page** (`redsys.bizumRequest`): the order's redirect isn't followed; `POST …/bizum-request`
   asks Bizum for the number typed or kept. `sent`: «Enviada ✓», then the Order page waits (§ 4.7). `redirect` (the
   customer's bank takes no requests, or Bizum is down): Redsys's page on Bizum. `notBizum` and the refusals are said in the
   panel (§ 4.5). The number is kept on the phone for 12 hours once Bizum has seen it, for every order, until «Oblida'l» or
   «Esborrar dades»; it's sent nowhere else.
3. **The bank's page** (the card; or everything, without Bizum from here) opens in this tab (`location.assign`, never a
   frame) behind a veil over everything (`bank-veil`): «Obrint la pàgina del banc…» with a lock, or «Obrint Bizum…» with a
   phone, and the amount. Another try on an order asks `createPaymentRedirect` first. The browser's Back takes the veil off
   and the order waits to be paid: «Falta pagar-la», with every way to pay again and paying later (§ 4.7). A bank's page
   that never opens (no network, or an installed app that stays put) gives up after 15 s, or as soon as the app comes
   back to the front still here: the veil goes and «No s'ha pogut obrir el banc. Torna-ho a provar.» (17 Dec: the veil
   stayed for ever once, a dead end).
4. **Back from it** with `?payment=ok|ko&orderId=…` (logic/router.ts): that order's page opens and the parameters leave the
   address. The outcome is kept with the order for half an hour (a reload still knows), until it's paid or tried again.
   `ok` is only what the page said: the order is paid when comandes says so.
5. **The Order page reads the order again** every 4 s, and at once when the app comes back to the front, while the bank can
   still answer (waiting, not accepted in time, confirming, late): the customer's stream doesn't carry payment tries. Paid, the usual paid
   moment plays (`paid-stamp`, the `paid` cue and buzz, the number's reveal).
6. **The card the bank keeps** (Redsys pay-by-reference). The player follows the event’s `redsys.savedCards` flag in
   production and on staging. Only ticking «Recorda-la per a la propera» sends `saveCard: true` with the order or the try on the
   bank's page; the card is read again once an order turns paid on Redsys. Paying with it places the order for Redsys
   (its redirect not followed), then `POST …/saved-card-payment` from this browser: `paid` is «Pagada ✓»; `confirm` is
   the bank's 3-D Secure behind the veil, as the bank's page; `pending` is ✓ «Enviada», then the Order page's
   «Confirmant el pagament…» (never charged again); `refused` keeps the order waiting with «El banc no ha acceptat la
   targeta desada. Paga a la pàgina del banc.», «Targeta» now the bank's page (`forgotten`: the card gone); `notFound`
   hides the card. «Oblida-la» hides it at once. If Comandes cannot confirm the deletion, the card returns with
   «Una altra targeta» selected, an error and the option to try again.
7. **The card typed on this page** (`redsys.cardForm`; comandes ADR 0021 and its docs/spec/api.md › The card form). The
   fields are Redsys's own frame (`logic/card-frame.ts`), so no card number reaches quina or comandes. A tap on the button asks the
   frame for the card before anything is placed: one with something wrong is said in a red box under it («Repassa el número
   de la targeta.», «Repassa la caducitat.», «Repassa el CVV.», «Omple les dades de la targeta.»), brought into view, and the
   button shakes. Then the order is placed for Redsys (its redirect not followed) and `POST …/card-form-payment` pays it:
   `paid` is «Pagada ✓» on this page; `confirm` is the bank's own check behind the veil, and back as from the bank's page;
   `pending` waits on the Order page, never charged again; `refused` is «La targeta no ha passat. Prova'n una altra.» with
   the box empty again. A form used up says «Torna a escriure la targeta.» The bank's page takes the card by itself when the
   frame doesn't load (8 s) or answer (2.5 s), the bank doesn't list this site, or comandes says the form is off (also after
   too many refused cards: five in an hour for a player, or forty in ten minutes at the event). That lasts for the visit.
   **While a card is being charged** (typed or kept) and nobody knows what became of it (`Payment.confirming`), the Order
   page says «Confirmant el pagament…», with no other way to pay, after a reload too, and never «Encara no ens ha
   arribat»: comandes settles it in a minute and a half, 6 at most. Let go without a word, the order can be paid again: what the
   phone kept about the charge (`BankReturn.charge`) has nothing left to say. Every other way of paying it gets `conflict`, and goes
   to that page. The app waits 70 s for a charge's answer; with none, it asks the order.
8. **The bank can't take it** (`paymentProviderChanged`): Stripe's ways come back in «Com pagues?» on this page, under an
   orange note, «El banc no respon ara. Paga aquí mateix.», brought into view and focused. An order already placed is paid
   with Stripe (`createOnlinePayment`); one refused as it was placed is placed again with a new key. The next order tries the bank
   again. The event is read again when a manager switched it.

| Comandes says | The phone does |
|---|---|
| `rateLimited`, to try again in 20 s or less (another request just after the last) | «Espera uns segons i torna-ho a provar.», until then |
| `rateLimited`, for longer (3 requests per order, and the limits per number and per customer) | «Massa intents. Paga amb targeta.» |
| `validation` | «Revisa el número: un mòbil, o amb el prefix si no és d'Espanya.» |
| `invalidTransition`, `notFound`, `amountChanged` | Reads the order again (paid at the bar, expired, or it owes another amount) |
| `conflict` | The Order page, «Confirmant el pagament…»: a card is being charged for it already |
| No answer, or one it can't use | «No s'ha pogut enviar…» as any payment, and the button tries again |

## 8. The legal lines before paying

**18 Dec (D632, comandes c10bae0; the user: the old block had poor hierarchy and took room; D635: B's total, and the small print moved to the bottom, the user: "the «no hi ha dret a des...» could be moved to the bottom. the total can stay on top"):** under the Cistella's lines, no box (`TotalLine`): a dashed tear rule, then one line, «Total» with «IVA inclòs, 0,23 €» small beside it (comandes's own per-rate split) and the amount large on the right. The small print comes last, after «Com pagues?», right before the button: 13 px in the muted colour the no-withdrawal notice (`notices.noWithdrawal`) and «Ven: name · NIF … · address · phone» (`event.seller`); then «Política de privadesa» and «Qui ven», each opening the legal drawer at that document. An order's «Paga» keeps «Qui ven i condicions». **4 Dec:** they moved behind «Qui ven i condicions» (a drawer over the bar drawer, comandes's `GET …/legal`, c84b762: who sells and the terms, then privacy, as comandes's blocks; only what comandes returns shows). The text below describes the footer they replaced.

Required by comandes's screens.md (› Customer app › Before paying). They sit in the Cistella's footer, right above the
pay area, so they're on screen at the moment of paying, in the body's small type (13 px, `--color-text-muted` on the
sheet, contrast at least 4.5:1):

1. **The total with VAT:** «Total · IVA inclòs» and the amount, in the footer's first row (big).
2. **The seller's identity:** «Ven Associació Juvenil Barrakudes · NIF … · Begur», from the event's info
   (`seller`). «Qui ven» opens the full identity (name, NIF, address, contact) as a Dialog, from the same data.
3. **No right of withdrawal:** «Sense dret de desistiment: és per consumir ara.»
4. **The privacy notice:** «Privadesa», a TextLink that opens comandes's privacy page (the event's `notices` URL) in
   a new tab.

On a 360 × 780 phone the footer's lines take two lines: «Ven Associació Juvenil Barrakudes · Qui ven» and «Sense dret
de desistiment · Privadesa». The +18 notice is on the menu (§ 4.3); an alcohol entry's «+18» chip is on its menu row,
its product page and its lines on the Order page (§ 4.7).

## 9. Push and «Avisa'm»

- **Never on load, never before an order.** The offer appears only on the Order page of an open order (web.dev: "The
  worst thing you can do is to show the permission dialog to users as soon as they land on your site"; ask "at a time
  when the benefit is obvious", right after a purchase).
- **A row that explains first, then the browser's prompt** (the double-permission pattern): «Avisa'm quan sigui
  llesta», sub «Amb una notificació, encara que tanquis l'app», and a Switch. Turning it on calls
  `Notification.requestPermission()` (or `pushManager.subscribe`) **directly in the tap's handler**, since iOS needs
  the gesture, then `POST /push/subscriptions` with `{ eventId, customerId, customerProof, subscription }`: a phone
  follows its customer at an event, so every order of that customer there reaches it (agent C). `customerProof` is
  comandes's proof of the customer id (ids aren't secret); without a good one the cloud answers 403, and the phone asks
  comandes for it again (`GET …/customers/me`) and sends it once more. Off: `DELETE /push/subscriptions` with
  `{ eventId, customerId, customerProof, endpoint }`.
- **Once it's on, the row goes** (4 Dec: "when user accepts getting order notifications, we can move that option to
  settings and clean space on the order page"): the switch shows on («T'avisarem»), then its row folds away
  (`notify-settled`) and never shows again while it's on; **Ajustos › Notificacions** keeps the switch (song pushes and order
  pushes in one section, built by the settings' agent over `push.svelte.ts`: `pushFor(store)`, `start()`, `offer`,
  `on`, `busy`, `failed`, `set(on)`). Turned off there, the Order page offers it again. The install and blocked rows
  stay on the Order page.
- **Where it shows:**

| Browser | Row |
|---|---|
| Android Chrome (a tab or the installed app) | The switch |
| iPhone, the Home Screen app (iOS 16.4+; Declarative Web Push from 18.4) | The switch |
| iPhone, Safari or another browser's tab (Web Push is for Home Screen apps only) | «Instal·la l'app per rebre l'avís ›»: it opens the install steps (`install-steps`); no switch |
| Permission already granted | On by itself for each new order (no question); no row |
| Permission denied | «Les notificacions estan bloquejades. Ho pots canviar a la configuració del navegador.» No switch (the page can't ask again) |
| No push at all (an in-app browser) | No row |

- **The notification** (agent C's payload): the title «La 23 és llesta!», the body «Passa a la barra» or «Te la
  portaran»; «La 23 és de camí» («Arriba ara»); «La 23 s'ha cancel·lat» («Obre-la per veure-ho»: the reason stays in the app). A tap opens `/26/?order=<orderId>` (§ 2.3).
- **While the app is visible,** the in-app moment (§ 5) is the notice; the service worker skips showing a notification
  when a client of this order is focused, where the browser allows it (Chrome; a declarative push on iOS is always
  shown).
- **An order in parts** (comandes ADR 0010, § 4.7.1; built by apps/cloud/src/ordering/order-parts.ts, words in
  packages/protocol/order-push.ts `ORDER_PUSH_STRINGS`): one notification per order (`tag: order-<id>`). A push
  **rings** (`renotify: true`) only when the player has to do something or look up; otherwise it's **quiet**
  (`renotify: false`, `silent: true`) and only brings the notification already shown up to date. Lines named by their
  line names with their counts (comandes ADR 0011, 6aebd48: `countedLineName`, lines with the same name counted
  together: «2 Estrelles», «Estrella i Bikini de pernil», «Estrella i 2 més»; a line from an older comandes by its
  product); with no number yet, «La teva comanda» for «La 23». The tables below use the product names of before line
  names. The cloud decides from the order it reads (with the `csk_`), each webhook's `data.change` routing it
  (`order.payment_updated` alone is skipped), and «De camí» from each line's own `taken` (ADR 0012), never the order's.
- **A pickup a member brings instead** (D497, comandes ADR 0014; the user, 4 Dec: "the actions/notifications to mark
  that we're bringing it"): it rings once, `brought` in packages/protocol/order-push.ts, with the order's tag, so it
  replaces the order's last notification («La 23 és llesta!» on Android). «No t'hem vist» only by comandes's rule
  (packages/comandes `broughtAfterWaiting`): something of it had waited ready a minute or more; read from the order's
  lines, so a webhook the cloud couldn't match with the order never says it. The table or place is the news here, so
  this push names it (no other push does). comandes's own planner skips the take made with the switch in the same
  way.

| Event | Push | Title | Body | Ring |
|---|---|---|---|---|
| Pickup: a part a station made is ready, the rest still made | yes | La 23: passa a recollir | Cervesa. Bikini: t'avisarem. | ring |
| Pickup: another part ready while the first still waits | yes | La 23: passa a recollir | Cervesa i Cafè. Bikini: t'avisarem. | ring |
| Pickup: everything still to collect is ready (the rest, or the whole) | yes | La 23 és llesta! | Passa a la barra | ring |
| Delivery: a part ready, not taken | no | — | — | — |
| Delivery: the whole order ready, nothing brought yet | yes | La 23 és llesta! | Te la portaran | ring |
| Delivery: a member takes a part | yes | La 23: de camí | Cervesa. Bikini: després. | ring |
| Delivery: a member takes everything left | yes | La 23 és de camí | Arriba ara | ring |
| A part handed over, more to come (pickup / delivery) | quiet replace, only if a notification of this order was shown | La 23: ja en tens una part | Bikini: t'avisarem. / Bikini: després. | quiet |
| Pickup: a part collected while another ready part still waits | quiet replace | La 23: passa a recollir | Cafè. Bikini: t'avisarem. | quiet |
| Something a push said was ready or on its way is made again, nothing else ready | yes | La 23 encara no és llesta | T'avisarem quan ho sigui | ring |
| The same, while another part is still ready or with the player | quiet replace with what still holds | (that row's words) | | quiet |
| The last part handed over (the whole order) | **no push**: the page closes the notification | — | — | — |
| Cancelled or rejected | yes | La 23 s'ha cancel·lat | Obre-la per veure-ho | ring |
| A pickup a member brings instead (D497: `order.handover_changed`), brought straight away | yes, once | La 23: te la portem | A la taula B3. (a typed place as typed: «Vora la porta.») | ring |
| The same, after something of it waited ready a minute or more | yes, once | La 23: te la portem | No t'hem vist: a la taula B3. («No t'hem vist. Vora la porta.») | ring |
| What the member took as they switched it (`take`, the same moment) | **no push**: «Te la portem» said it | — | — | — |
| A brought pickup: a part a member takes later | as a delivery's | La 23: de camí | Cervesa. Bikini: després. | ring |
| The order can't be read (comandes down): a delivery taken while only a part is ready | yes | La 23: de camí | Una part arriba ara. La resta, després. | ring |

- **Why no push on the last handover:** every subscription is `userVisibleOnly`, so a push must show something
  (Chrome's generic notice otherwise; Safari counts it towards revoking the subscription), and WebKit ignores `tag`,
  so a «ja ho tens tot» push would only add a notification and a sound while the player holds the tray. Instead, a
  page that sees an order close takes its notification off (`registration.getNotifications({ tag })`, `close()`;
  push.svelte.ts `closesNotification`): handed over always, cancelled or expired only while the page is on screen (in
  the background the push is how they hear it). iOS ignores `close()` for the first ~30 s.
- **Per browser:** Chrome and Android honour `tag`, `renotify` and `silent`, so the table works as written. Safari and
  iOS (Declarative Web Push) ignore `tag` and `renotify` (every push adds a notification) and honour `silent`
  (16.6+), so the cloud sends iPhones **no quiet updates**, only the rings. Firefox honours `tag` and, since 132,
  `silent`, and ignores `renotify`.
- **The same words as the page:** the push and the page both use colon forms and names; the push leads with the number
  («La 23: de camí», «Bikini: després.»), the page with the part («De camí: Birra», «En preparació: Bikini.») since
  its number is on screen.
- **«Activa el so»** (comandes's row): the Quina app's sounds are on by default and the screen stays on while an order
  is open (§ 4.7), so the row shows only when Ajustos › «Sons» is off: «Activa el so», sub «Sonarà quan sigui
  llesta». It turns «Sons» on (the same switch as Ajustos) **(Q7)**.

## 10. Haptics

### 10.1 What the web allows (research, 30 Nov 2026)

- **Android (Chrome):** `navigator.vibrate(pattern)` works once the page has had a tap (sticky user activation, since
  Chrome 60); before that it's blocked with a console warning. After any tap it also works from a timer or a stream
  event, so «ready» can buzz. Guard every call with `navigator.userActivation?.hasBeenActive`.
- **iPhone (Safari):** no Vibration API. The Taptic tick of `<input type="checkbox" switch>` (Safari 17.4+) was
  triggered from scripts by clicking its label, but **iOS 26.5 closed that path**: only a real tap on the switch (or its
  label) ticks now, one tick per tap, with no patterns (flarum/framework #4694; the `@haptics` and Taptics projects).
  So on iPhones a tick is possible only **on the tap itself**, by laying an invisible switch over the control the
  finger lands on. Nothing can tick for an event that arrives by itself (ready, paid).
- **Everywhere else** (desktop, iPad without a Taptic Engine, other browsers): nothing. Haptics are a bonus; every event
  also has its motion and its sound (as D215 and ANIMATIONS.md › Sound map already say for iPhones).

### 10.2 The helper

`apps/player/ordering/haptics.ts`, one function `haptic(kind: HapticKind)` for the async events (Android only), and one
Svelte action `use:tick` that lays the invisible switch over a control (iPhones only, where `'switch' in
HTMLInputElement.prototype` is true and the pointer is coarse). The switch is `aria-hidden`, `tabindex="-1"`, covers
the control exactly (it sits inside the button itself, never on a box around it, which took the tap and left the order
button dead on iPhones until 17 Dec), takes the pointer, and on its `click` runs the control's own click and press look (`data-sunk`
for the press's 80 ms), so the press, the sound and the action still happen once. Keyboard and screen readers use
the real button underneath (the overlay isn't focusable). It's on only the controls marked "iPhone tick" below, to
keep the overlay count small. **(Q9)**: built, then tested on a real iPhone at the rehearsal.

### 10.3 The map

| Event | Android pattern (ms) | iPhone | Notes |
|---|---|---|---|
| Any press (the touch delegate, as today) | 10 | — | Unchanged |
| «+» adds to the cart (menu, product page, «Repeteix») | 12 | tick | At the tap |
| A stepper − or + | 8 | tick | At the tap |
| A choice chip picked | 8 | tick | At the tap |
| A table picked on the map | 8 | tick | At the tap (`pick`, `table-pick`) |
| The order button pressed («Demanar i pagar», «Pagar», «Pagar quan me la portin») | (the press's 10) | tick | At the tap |
| The Apple Pay / Google Pay button | — | — | The wallet's own sheet has its haptics |
| A card picked in «Com pagues?» (a wallet, Bizum, Targeta, Efectiu, Datàfon) on an order's page, a tile tapped in «Amb què pagaràs?» | 8 | tick | A choice chip's (`pick`); the bottom button's swap adds none |
| Order placed (pay at handover) | 16-60-24 | — | `pad-saved`'s, the "it worked" double tick |
| Paid | 16-60-24 | — | Once, at «Pagada ✓» |
| A pickup all ready (`ready`) | 40-80-40-80-160 | — | A doorbell: two knocks and a long one; distinct from your-song's 70-50-70 and near-win's 30-40-30. Repeats while its alert waits (§ 5.3) |
| A pickup's part ready (the rest still made, § 4.7.1; `readyPart`) | 40-80-120 | — | The doorbell, shorter. Repeats while its alert waits |
| Something ready a member will bring (`brought`) | 30 | — | One light tap: nothing to do yet |
| Taken, on its way (`onItsWay`) | 20-60-20 | — | Two quick taps |
| Back to being made (`backToMaking`) | 50-100-20 | — | A longer tap, then a short one |
| Refused, payment failed, a disabled control tapped | 40-30-40 | — | With `refused-tap`'s shake |
| Something to fix before paying, said in place (`warning`: no Bizum on that number, a bad number, too many tries, not accepted in time, the bank that can't take it) | 24-60-24 | — | Softer than a refusal: nothing failed |
| Cancelled (by the player, confirmed) | 24 | — | A single soft knock |
| Cancelled or rejected by the bar (`gone`) | 60-90-60 | — | A double knock. Repeats while its alert waits |
| Expired (`expired`) | 60 | — | The Desgraciat fall's single beat |
| The table saved from its link | 16-60-24 | — | As a card's link |

Async patterns (placed, paid, the live order pill's events) respect the same quiet window as their sounds (§ 5.4), and
never two within 1 s.

## 11. Sounds

All on the existing `Sounds` (apps/player/device/sounds.ts): touch sounds from the recorded sprite for this phone's
taps, game cues synthesised in WebAudio, one switch («Sons»), never while hidden, never on the show laptop. Ordering
adds **cues** (synthesised, no new recording) and reuses the **touch classes** already in the player's sprite.

### 11.1 Touch sounds (taps)

| Control | Touch class (existing) | Recording |
|---|---|---|
| The «Barra» and «Info» corners | `corner` | asus-kbd-hard |
| «+» (add) | `iconPick` | popper-empty: a pop |
| Stepper − and + | `digit` | iidx |
| Choice chips, RadioCards, the tabs, the map's tables | `tab` | heated-blanket |
| The cart bar, «Repeteix» | `big` | asus-kbd-medium |
| «Afegeix», «Demanar i pagar», «Desa» | `submit` | popper-dice |
| ‹, «Canvia», the Cistella's destination line, text links («Treu la taula») | `small` | asus-kbd-soft |
| The «Avisa'm» switch | `switchOn` / `switchOff` | tonal-on / tonal-off |
| A disabled control tapped | `refused` | ps5-dull, bending down |
| Drawers and the table map | `drawerOpen` / `drawerClose` | sd-resonant |

### 11.2 Cues (new `Blip`s in sounds.ts)

| Cue | When | Notes (Hz, start s, length s, wave) | Length |
|---|---|---|---|
| `cartLand` | The flying sticker reaches the cart bar (`add-fly`'s end) | 1320, 0, 0.04, triangle | 40 ms |
| `placed` | An order placed to pay at handover, at its number | 784, 0, 0.07 · 1175, 0.07, 0.11 (`added`'s G5 → D6) | 180 ms |
| `paid` | «Pagada ✓» | 1047, 0, 0.06 · 1319, 0.06, 0.06 · 1568, 0.12, 0.12 (C6 E6 G6, a bright arpeggio) | 240 ms |
| `orderReady` | A pickup all ready (repeats while its alert waits, § 5.3) | 988, 0, 0.16 sine with a soft triangle an octave up at 20 % · 784, 0.17, 0.22 (a ding-dong) | 390 ms, one of two cues allowed over 200 ms (with `celebrate`): it's the one sound a player waits for |
| `partReady` | A pickup's part ready (repeats) | The ding-dong, shorter: 988, 0, 0.09 · 784, 0.10, 0.10 | 200 ms |
| `deliveryReady` | Something ready a member will bring | One soft bell: 1175 with its octave, 0, 0.16 | 160 ms |
| `onTheWay` | Taken, on its way | A rising chime: 880 with its octave, 0, 0.07 · 1319 the same, 0.07, 0.12 | 190 ms |
| `handedOver` | A part handed over, more to come (the whole handover is silent) | `cue` (880, 0, 0.04) | 40 ms |
| `backToMaking` | A station undid «ready» | 784 triangle, 0, 0.07 · 659 triangle, 0.07, 0.10 | 170 ms |
| `orderGone` | Cancelled or rejected by the bar (repeats) | A low double knock: 392 triangle sagging to 294, 0, 0.06 · the same, 0.11, 0.07 | 180 ms |
| `orderExpired` | Expired unpaid | The Desgraciat's `fall` notes | 180 ms |
| `resumed` | Ordering open again after a pause («Ja pots demanar!», `ordering-resumed`) | `cue` (880, 0, 0.04) | 40 ms |

- **Priority:** game cues first. `CUE_PRIORITY` stays as it is; an ordering cue that comes while a game cue plays, or
  inside a landing's window, waits for the quiet window (§ 5.4) rather than being skipped. The attention cues
  (`orderReady`, `partReady`, `orderGone`) wait up to 4 s; the others up to 1 s, then they're dropped.
- **Gain:** the phone's cue level (−24 dBFS peak, `soundPeakGain`).
- **Refused:** the existing `refused` touch thud, as `refused-tap`.

## 12. Accessibility

- **Drawers** are the Sheet: a native modal `<dialog>`, focus kept inside, Esc and the back gesture close or go back,
  a visible ✕ and ‹ (NN/g: "providing a clear Close button"; swiping is never the only way).
- **Pages inside the bar drawer:** on a push, the outgoing page gets `inert` at the start of the slide and the focus
  moves to the new page's heading (`tabindex="-1"`, `focus({ preventScroll: true })`); on a pop, focus returns to the
  control that pushed it. The drawer's title (the `<h2>`) is the page's title. Every page has its ‹ (a gesture is never
  the only way back).
- **Tabs:** SegmentedControl with `semantics='tabs'` and `role="tabpanel"` panels, ← → between tabs.
- **Live regions** (Safari 18 is the floor, and `ariaNotify()` arrived only in Safari 27, so live regions):
  - one `role="status"` per drawer for the cart: «3 coses, 14,00 €», announced 500 ms after the last change;
  - the Order page's status text is `role="status"`: «Llesta! Passa a la barra i digues el 23.»;
  - refusals and payment errors are a Notice with `role="alert"`;
  - the live order pill's alerts are spoken by one visually hidden `role="status"` paragraph in the app's markup from
    the start (polite, never moving focus): «Comanda 23. Llest: Estrella. Passa a la barra i digues el 23.» (§ 5.2),
    once per event (an attention alert's repeats say nothing); the drawers' banner isn't a live region. An attention
    alert never takes the focus either: the pill's name says what a tap does («… Toca per veure-la.»).
- **Names:** the «+» is «Afegir Cervesa»; the stepper's buttons «Treure Cervesa» / «Afegir Cervesa», its value
  an `<output>` («2 a la cistella»); the cart bar «Cistella: 3 coses, 14,00 €. Obre-la»; the corner «Barra», with the
  cart's count («Barra: 3 a la cistella»); the pill its whole sentence («Comanda 23. Llest: Estrella. En preparació: Bikini de pernil.
  Passa a la barra i digues el 23. Obre-la.»), «+1» «Una comanda més. Obre Comandes.»; a chip is part of its row's name («Cervesa, +18, 3,00 €»); the stickers are
  decorative (`alt=""`); the flying clone is `aria-hidden`.
- **Target sizes:** every ordering control is at least 44 × 44 CSS px (Apple's 44 pt; WCAG 2.5.8 asks 24 × 24 at
  least), the stepper's − and + included; the cart bar is 56 px high; rows are 72 px. Spacing keeps neighbours' targets
  apart.
- **Focus:** `:focus-visible` rings only (the DS rule), never on a tap.
- **Text:** prices and totals are text, never images; `text-wrap: balance` on headings and `pretty` on body text;
  everything reflows at 200 % text size (the footer's legal lines wrap; the pay area stays reachable by scrolling the
  footer itself if it grows over 45 % of the screen).
- **Reduced motion** (`prefers-reduced-motion: reduce`, or Data Saver: `data-motion='reduced'`): every ordering
  animation has its still fallback in ANIMATIONS.md › Ordering. Nothing in ordering loops forever except the "on"
  stripes of a preparing step, the pill's running ring, and an attention alert's halo (`order-pill-ringing`: at most
  5 minutes, and it stops the moment the player taps it), and on the way to a bank payment the ringing phone
  (`bizum-ring`: at most Bizum's 4 minutes) and the veil's disc (`bank-veil`), which are all still under reduced motion.
- **Paying on the bank's side** (§ 7.5): the Bizum field's label is visible, its notes and its message describe it
  (`aria-describedby`), and it's `aria-invalid` while the message shows. The Order page's status says each new state once
  (its boxes aren't live regions of their own); the countdown is hidden from screen readers, which hear the minutes left as they change
  («Tens 3 minuts»). The veil is a modal dialog named with its words.
- **Colour is never alone:** a sold-out row says «Esgotat»; an error line has its words; the steps have labels and ✓.
- **Stripe's elements** are Stripe's accessible iframes; our labels sit outside them («Targeta»).

## 13. Every UI string

The ordering strings live in `apps/player/ordering/strings.ts` (`O`), next to the app's `S`. Amounts are formatted with
`Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' })`: «7,50 €». `{n}` is an order number, `{t}` a table
label, `{x}` an amount.

### 13.1 Corners and Info

| Key | Catalan | Where |
|---|---|---|
| `cornerInfo` | Info | The left corner's label; the Info drawer's title |
| `cornerBar` | Barra | The right corner's label; the bar drawer's title |
| `cornersLabel` | Info i barra | The corners' `<nav>` name (replaces «Premis i horari») |
| `cornerBarCart(c)` | Barra: {c} a la cistella | The corner's name with items |
| `infoTabs` | Horari · Premis | The Info drawer's tabs, in that order, with a clock and a trophy (`S.scheduleTitle`, `S.prizesTitle`) |
| `infoTabsLabel` | Què vols veure | The Info tabs' group name |

### 13.2 The bar drawer and the menu

| Key | Catalan | Where |
|---|---|---|
| `barTabs` | Menú · Comandes | The bar drawer's tabs |
| `barTabsLabel` | Menú o comandes | Their group name |
| `ordersOpenCount(c)` | 1 oberta · {c} obertes | The «Comandes» tab's count, for screen readers (the disc shows the number; 5 Dec) |
| `lastOrder` | L'última: | Before the reorder strip's lines |
| `reorder` | Repeteix | The reorder strip; a past order |
| `reorderAgain` | Torna a demanar | An expired or cancelled order |
| `reorderPartial` | Alguna cosa ja no hi és. | A Notice when a reorder skipped lines |
| `adults` | No venem alcohol a menors. | Under the first alcohol section, after the «18» sign (4 Dec) |
| `adultsOnly` | Només per a majors d'edat | The «no one under eighteen» sign's name (AdultsMark: comandes's drawing; replaced the «+18» chip, 4 Dec): its menu row, its product page, its lines on the Order page |
| `from(x)` | des de {x} | A row's price when choices change it |
| `soldOut` | Esgotat | A row's or option's chip |
| `left(c)` | Queden {c} | A limited row's chip; a variant's or an option's chip on the product page (comandes's own words) |
| `unavailable` | Ara no es ven | An unavailable row without a reason |
| `cardBackSoon` | Es torna a vendre quan s'acabi la quina. | The note under a card entry «Durant la quina», on tap |
| `choose` | Tria | Before the name in a row's › name («Tria Refresc»: 4 Dec, the stepper's › replaced «Tria ▸») |
| `addLabel(name)` | Afegir {name} | «+»'s name |
| `lessLabel(name)` | Treure {name} | The stepper's − |
| `moreLabel(name)` | Afegir {name} | The stepper's + (the same words as «+»: one more of it) |
| `inCart(c)` | {c} a la cistella | The stepper's value |
| `menuLoading` | Carregant el menú… | Loading |
| `menuError` | No s'ha pogut carregar el menú. | Error |
| `retry` | Torna-ho a provar | Every retry |
| `menuEmpty` | Ara no hi ha res a la venda. | Empty |

### 13.3 The product page

| Key | Catalan | Where |
|---|---|---|
| `variantTitle` | Quin? | The variant group's heading |
| `quickPicks` | Suggeriments | The quick picks' heading on the product page («Gintònic», «Roncola») |
| `allInCart` | Ja els tens tots a la cistella | A tap on the disabled «Afegeix» when the cart already holds every unit left of what the picks need (the chip keeps the bar's «Queden 2») |
| `pickOne` | tria'n 1 | A group with min = max = 1 |
| `pickUpTo(m)` | tria'n fins a {m} | max > 1, min 0 |
| `pickAtLeast(m)` | tria'n almenys {m} | min ≥ 1, max > 1 or none |
| `optional` | opcional | min 0 |
| `pickFirst` | Tria'n un primer | The missing group's ring note |
| `pickBefore(name)` | Primer tria l'{name} · Primer tria a dalt | A group waiting for the one above (4 Dec, one group at a time): «l'» before a noun starting with a vowel, else «a dalt» |
| `changePick(group, names)` | {group}: {names}. Canvia-ho | A folded group's line, its name for screen readers |
| `noteLabel` | Nota per a la barra | The note field |
| `notePlaceholder` | Per exemple: sense gel | Its placeholder |
| `qty` | Quantitat | The quantity row |
| `add(x)` | Afegeix · {x} | The product page's button |
| `save(x)` | Desa · {x} | Editing a cart line |

### 13.4 The cart bar and the Cistella

| Key | Catalan | Where |
|---|---|---|
| `cart` | Cistella | The cart bar; the Cistella's title |
| `cartLabel(c, x)` | Cistella: {c} coses, {x}. Obre-la | The cart bar's name |
| `cartStatus(c, x)` | {c} coses, {x} | The cart's live region |
| `cartEmpty` | La cistella és buida | Empty |
| `cartEmptyHint` | Tria alguna cosa del menú. | Empty |
| `seeMenu` | Veure el menú | Empty; Comandes empty |
| `edit` | Canvia | A folded group's line; the destination line, beside the chevron |
| `editLabel(name)` | Canvia {name} | A Cistella line's ✎ (4 Dec: replaced the «Canvia» link) |
| `handoverTitle` | Com t'ho donem? | Section |
| `deliver` | Te la portem | Its card, with the waiter's sticker (4 Dec) |
| `atTable(t)` | A la taula {t} | Its destination line, a table saved |
| `pickWhere` | Tria on ets | Its destination line, nowhere saved |
| `atBar` | A la barra | Its card, with the counter's sticker (4 Dec) |
| `whereTitle` | On et trobem? | The location line's section, whichever card (4 Dec: replaced the kicker «Si no vens, te la portem»); the table map's title from the Cistella (was «On t'ho portem?») |
| `placeNeeded` | Digues on ets | The order button with nowhere saved («Te la portem» and «A la barra» alike, D499) |
| `nameTitle` | Com et cridem? | Section |
| `nameOptional` | opcional | After it, quiet: «Com et cridem? · opcional», the label in the sections' caps (4 Dec) |
| `namePlaceholder` | El teu nom | The field |
| `payTitle` | Com pagues? | Section |
| — | Apple Pay · Google Pay | A wallet's card with the brand's mark only (its name for screen readers, in English as both brands require) |
| `payBizum` · `payCard` · `payCash` · `payTerminal` | Bizum · Targeta · Efectiu · Datàfon | «Com pagues?»'s picture cards (18 Dec, comandes's final design): Bizum's mark, card-pay, banknote-coin, pay-terminal |
| `payCardOrBizum` | Targeta o Bizum | The card's name when the bank's page takes Bizum too |
| `whenNow` · `whenBrought` · `whenCollected` | Ara, amb el mòbil · Quan te la portem · Quan la recullis | The groups' labels |
| `payBankLine` · `payBankBothLine` · `payStripeLine` | A la pàgina segura del banc. · Targeta o Bizum, a la pàgina segura del banc. · Apple Pay, Google Pay o targeta, aquí mateix. | «Targeta»'s panel |
| `payTerminalThere` · `payTerminalAtBar` | Et portem el datàfon. · Amb targeta, a la barra. | «Datàfon»'s panel |
| `minimumChip(x)` | Mínim {0,50 €} | The chip on «Bizum» and «Targeta» under the minimum |
| `cashTitle` · `cashOptional` · `cashWhy` | Amb què pagaràs? · Opcional · Així et portem el canvi. | «Efectiu»'s panel, in the Cistella and on a cash order's page |
| `cashExact` | Ho tinc just | Its last tile |
| `cashAdd(x, n)` · `cashRemove(x)` | {20 €}, {cap / 2}. Afegir-ne un · Treure’n un de {20 €} | A tile's name, its «−» (for screen readers) |
| `cashChange(brought, back)` · `cashShort(x)` · `cashJust` | Portes {40 €}: et tornem {7,50 €} · Falten {2,50 €} · Just, sense canvi | The live line |
| `firstBig(next)` · `firstOwed(next)` · `firstAlways(next)`, with `firstWeCollect` or `firstPayAtBar` | És una comanda gran: {passem a cobrar-te i la preparem.} · Ja en tens per pagar: {…} · {Passem a cobrar-te i la preparem.}; «paga-la a la barra i la preparem.» | Under the last card, picked, when it will be collected before it's prepared (`payFirst`) |
| `cardTitle` | Dades de la targeta | The card form's label |
| `stripeNote` | El pagament el fa Stripe. No guardem la targeta. | Under the card form |
| `bizumTitle` | Paga amb Bizum | The Bizum panel's name (for screen readers) |
| `bizumPhone` | El teu mòbil | Its field |
| `bizumChange` (`bizumChangeLabel`) | Canviar (Canviar el número) | Beside the kept number |
| `bizumKeep` · `bizumKept` · `bizumForget` · `bizumForgotten` | El recordarem unes hores en aquest mòbil. · Recordat unes hores en aquest mòbil. · Oblida'l · Número oblidat | Under it; the last is only said |
| `bizumNone` | Aquest número no té Bizum. Revisa'l o paga amb targeta. | In place, red |
| `bizumTooMany` | Massa intents. Paga amb targeta. | In place, red |
| `bizumTooSoon` | Espera uns segons i torna-ho a provar. | In place, orange |
| `bizumBadNumber` | Revisa el número: un mòbil, o amb el prefix si no és d'Espanya. | In place, red |
| `bankOpening` | Obrint el banc… | Busy, on the way to the bank's page |
| `bankLeaving` · `bizumLeaving` | Obrint la pàgina del banc… · Obrint Bizum… | The veil |
| `bankFallback` | El banc no respon ara. Paga aquí mateix. | Over Stripe's ways when the bank can't take it |
| `total` | Total | Under the lines (4 Dec: no longer in the footer) |
| `vatIncluded` · `vatIncludedAmount` | IVA inclòs · IVA inclòs, 0,23 € | Beside «Total», small (D632) |
| `orderPay`, its sub `{x} withBizum` · `{x} withCard` · `{x} onDelivery` · `{x} onPickup` | Demanar i pagar · {12,50 €} amb Bizum · {…} amb targeta · {…} en rebre-la · {…} en recollir-la | The one button and its sub (18 Dec); the amount in the sub so it fits 320 px; «Efectiu» and «Datàfon» alike |
| `payIt(x)` (its sub `withBizum`, `withCard`) | Pagar {x} | The same on an order's page, paying it now |
| `payLaterDelivery` · `payLaterPickup` (the amount under it) | Pagar quan me la portin · Pagar en recollir-la | An order left unpaid: «Efectiu» or «Datàfon»'s panel sends it to the bar |
| `sending` | Enviant | Busy, pay at handover |
| `paying` | Pagant | Busy, pay now |
| `reconnecting` | Reconnectant | Busy, offline retry |
| `noConnection` | Sense connexió | The button offline |
| `cantOrderNow` | Ara no es pot demanar | The button while paused or closed |
| `removeCard` | Treu el cartró per demanar | The button with an unavailable card line |
| `fixCart` | Ajusta la cistella | The button with another problem line |

### 13.5 The legal lines

| Key | Catalan | Where |
|---|---|---|
| `saleInfo` | Qui ven i condicions | The link over an order's «Paga» (info-circle; the Cistella has «Política de privadesa» and «Qui ven» under its small print since D632) |
| `legalTitle` | Condicions | Its drawer's title (the documents keep comandes's titles, «Qui ven», «Privadesa») |
| `legalLoading` · `legalError` | Carregant… · No s'han pogut carregar les condicions. | The drawer's states |
| `opensOutside` | (s'obre fora de l'app) | An `https:` link's words for screen readers |

### 13.6 Refusals and errors

| Key | Catalan | Where |
|---|---|---|
| `priceChanged` | Han canviat els preus. Revisa-ho. | `priceChanged` |
| `cardPriceChanged` | El preu del cartró ha canviat. | A card line's price changed |
| `soldOutLeft(name, c)` | {name}: en queden {c} | `soldOut` with `remaining > 0` |
| `soldOutNone(name)` | {name}: s'ha esgotat | `soldOut` with 0 |
| `keepOnly(c)` | Deixa'n {c} | The line's fix |
| `removeIt` | Treu-ho | The line's fix (neutral, so it fits every product's gender) |
| `notOnSale(name)` | {name} ara no es ven: treu-ho per demanar. | An unavailable line |
| `paused` | La barra està plena. Torna-ho a provar d'aquí a uns minuts. | `orderingPaused` |
| `resumed` | Ja pots demanar! | Ordering resumed |
| `unpaidLimit` | Tens massa comandes per pagar. Paga aquesta ara. | `unpaidLimitReached` (only comandes's ceiling now) |
| `amountTooLow(x)` | Amb el mòbil, mínim {0,50 €}. Tria l'última opció. | `amountTooLow`, and «Targeta»'s reason under 0,50 € |
| `notOpenYet` | La barra encara no ha obert. | `eventNotOpen`, before |
| `closedNow` | La barra ha tancat. Gràcies! | `eventNotOpen`, after |
| `closed` | La barra està tancada. | `eventNotOpen`, unknown which |
| `slowDown` | Espera un moment i torna-ho a provar. | `rateLimited` |
| `checkCart` | Alguna cosa no quadra. Revisa la cistella. | `validation` |
| `blocked` | No pots demanar des d'aquest mòbil. Parla amb la barra. | `forbidden` |
| `failed` | Alguna cosa ha fallat. Torna-ho a provar. | Anything else |
| `notSent` | No s'ha pogut enviar. Torna-ho a provar. | The network retry gave up |
| `cardDeclined` | La targeta no ha passat. Prova'n una altra. | `card_declined` |
| `cardFunds` | No hi ha prou saldo a la targeta. | `insufficient_funds` |
| `cardExpired` | La targeta ha caducat. | `expired_card` |
| `cardCvc` | El CVC no és correcte. | `incorrect_cvc` |
| `payNotDone` | No s'ha completat el pagament. | 3-D Secure failed, `processing_error` |
| `bizumRetry` (its sub the amount and how) | Tornar-ho a provar | The button after a payment failure |
| `retryPay(x)` | Tornar-ho a provar · {x} | The button when Stripe.js didn't load |
| `letItGo` | Deixa-ho estar | Abandon a pending payment (cancels it) |

### 13.7 Orders

| Key | Catalan | Where |
|---|---|---|
| `ordersNow` | Ara | Comandes's first section |
| `ordersBefore` | Abans | Comandes's second section |
| `ordersEmpty` | Encara no has demanat res. | Empty |
| `ordersLoading` | Carregant les comandes… | Loading |
| `ordersThisPhone` | Només hi surten les d'aquest mòbil. | Under the list |
| `orderTitle(n)` | Comanda {n} | The Order page's title |
| `orderTitlePending` | La teva comanda | Before the number |
| `orderNumberLabel` | Número de comanda | Above the number (4 Dec: «El teu número» said number of what?) |
| `waitingNumber` | Esperant el número… | Paid, the number not here yet (also a row's line) |
| `orderRowLabel(…)` | {Comanda 23}: {state}. {line}. Obre-la | A row's name in Comandes (5 Dec) |
| `bizumAccept` · `bizumAcceptHow` | Accepta el Bizum · Obre l'app del teu banc i accepta el pagament. | The Order page while the request waits (§ 7.5) |
| `bizumTimeLeft(c)` · `bizumMinutesLeft(m)` | Tens {3:58} · Tens {m} minuts | The countdown; what a screen reader hears |
| `bizumSentTo(p)` | Enviat al {600 00 00 01} | Under it |
| `bizumMissing` · `bizumMissingHelp` | No m'arriba · Obre l'app del teu banc: el trobaràs a Bizum. Si no hi és, torna-l'hi a enviar o paga amb targeta. | The link and what it opens |
| `bizumResend` · `bizumRetry` | Tornar a enviar · Tornar-ho a provar | Bizum again: while one waits; after one failed |
| `bizumLapsed` · `payFailedTitle` · `payStillWaits` | No s'ha acceptat a temps. · No s'ha pogut pagar. · La comanda encara t'espera. | The boxes |
| `confirming` | Confirmant el pagament… | Back from the bank's page |
| `lateTitle` · `lateDetail` · `bankRef(r)` | Encara no ens ha arribat. · Si t'han cobrat, no tornis a pagar: arribarà en uns minuts. · Ref. {r} | A minute later |
| `rowMaking` | La barra la prepara | A row's line while it's made |
| `rowExpires(m)` | Caduca d'aquí a {m} min | A row's line while it's to pay |
| `rowCancelledByYou` | L'has cancel·lada tu | A cancelled row's line |
| `paid` | Pagada | Payment chip |
| `toPay(x)` | Per pagar · {x} | Payment chip |
| `refunded` | Retornada | Payment chip |
| `partRefunded` | Part retornada | Payment chip |
| `stepPlaced` | Rebuda | Steps |
| `stepPaid` | Pagada | Steps, after «Rebuda», on an order collected first; the status once it's paid |
| `stepReady` | Llesta | Steps |
| `stepOnTheWay` | De camí | Steps (delivery) |
| `stepDelivered` | Lliurada | Steps (delivery) |
| `stepCollected` | Recollida | Steps (pickup) |
| `statusPaying` | Pagant… | `awaitingPayment`, paying now |
| `statusPendingOnly` (under it `rowExpires(m)`) | Falta pagar-la (Caduca d'aquí a {m} min) | `awaitingPayment`, left |
| `statusPending(m)` | Falta pagar-la · Caduca d'aquí a {m} min | The Cistella's note over an order left unpaid |
| `heldThere` · `heldAtBar` (under either `heldThen`) | Ara passem a cobrar-te · Paga-la a la barra (Quan estigui pagada, la preparem.) | `placed` on hold: where the order says the player is, or at the bar; also the row's line and the pill's name |
| `payPlacedStill` | Torna-ho a provar, o paga-la després. | Under a failed try's box on an order placed already |
| `bankNotOpened` | No s'ha pogut obrir el banc. Torna-ho a provar. | The bank's page never opened (15 s) |
| `statusPlaced` | La barra ja la prepara. | `placed` |
| `statusReadyPickup(n)` | Llesta! Passa a la barra i digues el {n}. | `ready`, pickup |
| `statusReadyDelivery` | Llesta! Te la portaran. | `ready`, delivery |
| `statusTakenTable(t)` | De camí: arriba a la taula {t}. | taken, a table |
| `statusTaken` | De camí: arriba ara. | taken, a place |
| `statusDelivered` | Lliurada. | `handedOver`, delivery |
| `statusCollected` | Recollida. | `handedOver`, pickup |
| `statusCancelledByYou` | Cancel·lada. L'has cancel·lada tu. | `cancelled` by the customer |
| `statusRejected(reason)` | Cancel·lada. La barra diu: {reason} | `cancelled` with a reason |
| `statusExpired` | Caducada. No s'ha pagat a temps. No t'hem cobrat res. | `expired` |
| `cancelledStamp` | Cancel·lada | The stamp |
| `cancelling` | Cancel·lant… | Optimistic cancel |
| `whatYouOrdered` | Has demanat | The lines' heading |
| `forName(name)` | A nom de {name} | Under the lines |
| `removedLine` | Treta: no s'ha pogut comprovar l'edat | A line removed by the ID check |
| `cancelOrder` | Cancel·la la comanda | The text link |
| `cancelHint` | Pots fer-ho fins que estigui llesta i abans de rebre'n res. | Under it |
| `cancelTitle(n)` | Cancel·lar la comanda {n}? | The Dialog |
| `cancelTitlePending` | Cancel·lar la comanda? | The Dialog, no number |
| `cancelPaidNote` | Te'l retornem a la targeta. | The Dialog, a paid order (A1, confirmed by comandes-98 on 30 Nov: comandes refunds the Stripe payment by itself) |
| `cancelYes` | Sí, cancel·la-la | The Dialog |
| `cancelNo` | No, la vull | The Dialog |
| `cancelRefused` | Ja és llesta: ja no es pot cancel·lar. | A refused cancel |
| `cancelNeedsBar` | Demana-ho a la barra. | A refused cancel, 409 cancel-needs-bar (the order also has a payment taken at the bar) |
| `cancelPartlyHandedOver` | Ja tens una part: ja no es pot cancel·lar. Si no vols la resta, digues-ho a un membre. | Where the link was once part is the player's; a cancel refused in that race |
| `stageWithYou`, `stageOnItsWay`, `stageReady`, `stagePickup`, `stageMaking` | Ja tens · De camí · Llest · Passa a recollir · En preparació | A part's label before its names (headline, pill, sections) |
| `partOf(stage, names)` | {stage}: {names} | «Llest: Birra» |
| `namesTwo`, `namesMore` | {a} i {b} · {a} i {c} més | The names of a part |
| `sectionWithYou` | Ja ho tens | The last section |
| `sectionLabel(title, c)` | {title}: {c} | A section header's name |
| `partsRest` | La resta | Over the steps while in parts |
| `partsMissingOne(name)` | Falta 1 {name} | The chip beside it: one kind, one unit («Falta 1 Bikini») |
| `partsMissing(counted)` | Falten {counted} | One kind, more units: `countedLineName` («Falten 2 Estrelles», «Falten 2 × Birra») |
| `partsMissingMany(units)` | Falten {units} productes | Several kinds |
| `partArrivesTable(t)`, `partArrives` | Arriba a la taula {t}. · Arriba ara. | A part on its way |
| `partBrought`, `partBroughtLater` | T'ho portaran. · T'ho portaran després. | A delivery's part ready; the rest after a part |
| `partSayNumber(n)`, `partSayNumberNone` | A la barra, digues el {n}. · Passa a la barra. | A pickup's part to collect |
| `partWeTellYou` | T'avisarem. | A pickup's rest after a part |
| `partMaking(names)`, `partStillMaking(names)` | En preparació: {names}. · Encara en preparació: {names}. | What's still made; late |
| `partLate` | Si triga massa, digues-ho a un membre. | Late (8 min) |
| `partRestWithYou` | La resta ja la tens. | The last part to come |
| `addTheCard` | Afegeix el cartró | A handed-over order with a card: a link under the card's line, with no sub-line (the user, 3 Dec) |

### 13.8 Notices, push, sound, the table

| Key | Catalan | Where |
|---|---|---|
| `pillTitle(n)`, `pillTitlePending` | Comanda {n} · La teva comanda | Who the order is, in the pill's name and the status sentence |
| `partOf(stage, names)` | {stage}: {names} | The alert's headline («Llest: Estrella», «De camí: Estrelles»), with `stageReady`, `stageOnItsWay` |
| `theNumber(n)` | el {n} · l’1 · l’11 | The order number after «el» (elided before 1, 11, 11 000–11 999; a no-break space after «el»): every «digues el 23» |
| `pillSayNumber(n)`, `pillSubPickup` | Passa a la barra i digues {theNumber(n)} · Passa a la barra | Something to collect (no number yet: the second) |
| `pillBrought` | T'ho portaran | Something a member will bring |
| `pillArrivesTable(t)`, `pillArrives` | Arriba a la taula {t} · Arriba ara | On its way (a table; a place typed in) |
| `broughtTable(t)`, `broughtPlace(place)` | Te la portem a la taula {t} · Te la portem: {place} | A pickup a member brings (D497): the Order page, «Ara», the banner, the pill's name |
| `missedTable(t)`, `missedPlace(place)` | No t'hem vist: te la portem a la taula {t} · No t'hem vist. Te la portem: {place} | The same after it waited ready a minute (comandes's rule) |
| `broughtTitle` | Te la portem | The `brought` alert's headline |
| `broughtWhereTable(t, missed)`, `broughtWherePlace(place, missed)` | A la taula {t} · No t'hem vist: a la taula {t} · {Place} · No t'hem vist. {Place} | Its sub-line |
| `pillLater(names)` | {names}, després | After the news, what's still made («T'ho portaran · Bikini, després») |
| `pillCancelled(n)`, `pillCancelledPending` | Comanda {n} cancel·lada · Comanda cancel·lada | A cancel's headline |
| `pillBarSays(reason)`, `pillCancelledSub` | La barra diu: {reason} · Toca-la per veure-ho | Its sub-line (with no reason, the second) |
| `pillExpired`, `pillExpiredSub` | Comanda caducada · No s'ha pagat a temps | Expired unpaid |
| `pillBackToMaking` | De nou en preparació | A station undid «ready»: the alert's headline before the names |
| `pillWeTellYou` | T'avisarem | Its sub-line (and a part handed over's when nothing else is said) |
| `pillTapToSee` | Toca per veure-la. | The end of the pill's name while an alert holds it open until the player looks |
| `pillWaiting(c)` | Hi ha un altre avís. · Hi ha {c} avisos més. | Before it, when more alerts wait (the «+1» on the sticker) |
| `pillToPay(title)`, `pillAllYours(title)` | {title}: per pagar · {title}: ja ho tens tot | The pill's name, awaiting payment and handed over |
| `pillName(parts)` | {parts, joined by «. »}. Obre-la. | The pill's accessible name |
| `pillSentence(parts)` | {parts, joined by «. »}. | The status region's sentence |
| `pillMore(c)` | Una comanda més. Obre Comandes. · {c} comandes més. Obre Comandes. | The «+1» disc's name |
| `bannerSeeShort`, `bannerSee(n)`, `bannerSeePending` | Veure › · Veure la comanda {n} · Veure la comanda | The banner's link and its name |
| `pillWordToPay` … `pillWordExpired` | Per pagar · Pagant (§ 7.5) · En marxa · A la barra! · A punt · De camí · Gaudeix! · Cancel·lada · Caducada | The compact pill's status word, per moment (§ 5.2) |
| `notify` | Avisa'm quan sigui llesta | The push row |
| `notifySub` | Amb una notificació, encara que tanquis l'app | Its sub |
| `notifyOn` | T'avisarem | Its sub when on |
| `notifyInstall` | Instal·la l'app per rebre l'avís | iPhone in a tab |
| `notifyBlocked` | Les notificacions estan bloquejades. Ho pots canviar a la configuració del navegador. | Denied |
| `notifyFailed` | No s'ha pogut activar l'avís. | The subscription failed |
| `soundOn` | Activa el so | Only while «Sons» is off |
| `soundOnSub` | Sonarà quan sigui llesta | Its sub |
| `pushReadyTitle(n)` | La {n} és llesta! | The notification's title (agent C's builder) |
| `pushReadyPickup` | Passa a la barra | Its body |
| `pushReadyDelivery` | Te la portaran | Its body (ready means it waits for a waiter; «de camí» comes with `order.taken`) |
| `pushTakenTitle(n)` | La {n} és de camí | Title |
| `pushCancelledTitle(n)` | La {n} s'ha cancel·lat | Title |
| `pushCancelledBody` | Obre-la per veure-ho | Its body (the reason stays in the app, never in a push) |
| `pushTakenBody` | Arriba ara | The «de camí» push's body |
| `pushPreparingTitle(n)` | La {n} encara no és llesta | A «llesta» undone by the bar |
| `pushPreparingBody` | T'avisarem quan ho sigui | Its body |
| `pushBroughtTitle(n)` | La {n}: te la portem | A pickup a member brings (D497), rings once |
| `pushBroughtTable(t, missed)` | A la taula {t}. · No t'hem vist: a la taula {t}. | Its body |
| `pushBroughtPlace(place, missed)` | {Place}. · No t'hem vist. {Place}. | Its body, a typed place |
| `pushBroughtSomewhere` | On ens has dit. | Its body when the cloud can't name where (a destination of a kind it doesn't know) |
| `tableRow` | La teva taula | Ajustos's row |
| `tableNone` | Cap | Its value with no table |
| `tablePickerTitle` | La teva taula | The table map's title from Ajustos |
| `deliverPickerTitle` | On t'ho portem? | The table map's title from the Cistella's destination line |
| `tableName(t)` | Taula {t} | A table's name on the map for screen readers (the label alone when it starts with «Taula») |
| `placeOption` | Un altre lloc | The table map's text field |
| `placePlaceholder` | Per exemple: vora la porta | Its placeholder (short enough beside the check at 360 px) |
| `tableClear` | Treu la taula | Under the field, Ajustos only |
| `tablesLoading` | Carregant les taules… | Loading |
| `tablesError` | No s'han pogut carregar les taules. | Error |
| `tablesEmpty` | Encara no hi ha taules. | Empty |
| `tableUnknown` | No trobem aquesta taula. | A link with an unknown id |
| `tableSaved` | Taula desada | A link while ordering is off |

## 14. Questions for the user

Each is a real choice; the spec uses the recommended answer, marked in the text.

- **Q1 · The right corner's label.** (a) «Barra». (b) «Demana». *Recommended: (a)*, a place everyone knows, one word
  like «Info»; it also titles the drawer.
- **Q2 · The right corner's sticker.** (a) A tall glass with a straw (any drink, also the kids'). (b) A beer mug with
  foam. *Recommended: (a)*, since the Quina is a family night.
- **Q3 · The left corner's sticker for «Info».** (a) Keep the gift (the prizes are the draw). (b) A new one, such as
  a ticket or a programme sheet. *Recommended: (a)*. **Answered 3 Dec:** the alarm clock ("i prefer the clock icon
  instead of the gift"), the family's `alarm-clock` sticker.
- **Q4 · The handover chosen first when the phone has a table.** (a) «A la taula» (they scanned the table's QR to order
  from it). (b) «A la barra». *Recommended: (a)*.
- **Q5 · Scanning a table's QR.** (a) Opens the bar's menu at once, with «Ets a la taula B3» (the chip went on 5 Dec: the Cistella says the table). (b) Shows the home
  with a «Taula desada» toast. *Recommended: (a)*: the QR says "order from the table".
- **Q6 · A round tapped in Horari, inside Info.** (a) Switches to the Premis tab on that round (‹ goes back). (b)
  Stacks a Premis drawer on top, as today. *Recommended: (a)*: no drawers on drawers.
- **Q7 · Keeping the screen on while an order is open.** (a) By itself, while the order page shows; «Activa el so»
  appears only when «Sons» is off. (b) Only after the player taps «Activa el so», as in comandes's own app.
  *Recommended: (a)*.
- **Q8 · After a card bought at the bar is handed over.** (a) The order offers «Afegeix el cartró» (it opens the camera
  to scan it). (b) Nothing. *Recommended: (a)*.
- **Q9 · iPhone haptics.** (a) Build the tap-only tick (an invisible switch under «+», the steppers, the chips and
  «Demana»), and keep it only if it works on a real iPhone at the rehearsal. (b) No haptics on iPhones (sound and
  motion only, as today). *Recommended: (a)*.
- **Q10 · Remembering the way to pay.** **Answered 4 Dec (D500):** saved on the phone like the table and the name: a
  player who chose «Targeta» gets «Targeta» next time, a wallet only where it's still offered (else the default), and
  «Esborrar dades» forgets it (§ 4.5). **Refined 18 Dec** (comandes d857012, the user: "last method used has preference
  to be preselected"): the way *used* last (ordered with, said on an order's page, or a payment started there), not
  only looked at; Bizum on the phone's first order.
- **Q11 · Words on the wallet's button.** **Answered 4 Dec (D501):** the worded button, in Spanish since Stripe has no
  public Catalan ("Spanish as a fallback if fine. or we make the button with our style and in catalan, whatever is
  easier to make"; our own button can't open the wallet's sheet): «Pagar con Apple Pay», «Pagar con Google Pay» (§ 7.1).
- **Q12 · The Cistella's «Com t'ho donem?» with the table map.** (a) «Te la portem» with a destination line that
  opens the table map, and «A la barra». (b) Today's three cards, with «Canviar taula» opening the map. **Answered (a)**
  (the user, 1 Dec; built, § 4.5): one place to say where you are, the same picker as Ajustos.
- **Q13 · The steps of an order in parts (§ 4.7.1).** (a) One row of steps that follows the rest (what's still to
  come), headed «La resta» with what's missing beside it («Falta 1 Bikini»; it said «Ja tens 2 de 3» until the user's
  3 Dec review). (b) A segmented stepper, one short row per line. The
  build uses (a): the agreed board's steps stay, and a bar order has 1–4 lines whose sections already say where each
  is. **Answered (a), as built** (D498; the user, 4 Dec: "q13-17 recommended").
- **Q14 · «Tingues el DNI a punt.» on a whole order.** (a) Only on an order in parts, with the part that has alcohol
  (§ 4.7.1). (b) Also on a whole order with alcohol, on its way or ready to collect. **Answered: neither** (the user, 3
  Dec): the line is gone everywhere, and so is the product page's «Et podem demanar el DNI.»; alcohol lines on the
  Order page carry the «+18» chip instead (§ 4.7). In their words: "it sounds as if we dont trust our customers, and we dont want their DNI. simply they should have the +18 icon in the order screen, and if the waiter thinks is under age, the waiter will ask for it".
- **Q15 · Small button labels.** Every button's label is Londrina capitals (D96), small ones too («TRIA», «AFEGEIX»,
  «REPETEIX»), while the user's 3 Dec rule keeps Londrina off small text (§ 1.8). (a) Buttons keep Londrina (built). (b)
  Small buttons use the text face, which changes button.css in every app. **Answered (a), as built** (D498): D96 stands
  beside D479.
- **Q16 · The two remaining age lines.** The Menú's «+18 · No venem alcohol a menors.» and a removed line's «Treta: no
  s'ha pogut comprovar l'edat». (a) Keep both (built): the first states the law, the second explains a removal that
  already happened. (b) Only «+18» marks: drop the Menú line and word the removal «Treta per la barra». **Answered (a),
  as built** (D498).
- **Q17 · The carried-over card's note.** «El teu cartró ara és des de la Quina 4, i costa menys.» on the Cistella line.
  (a) It stays until the order (built; the highlight fades in 4 s). (b) It fades after a few seconds. **Answered (a), as
  built** (D498).
- **Q18 · Asking where the player is on every order (U294).** (a) Always: the Cistella asks the location on every
  order, pickups included, prefilled from the phone's table or place, required when it has none. (b) Only for «Te la
  portem». **Answered (a)** (D499; the user, 4 Dec: "Always ask"): built in § 4.5 (the location line under the card
  picked; «Si no vens, te la portem a la taula B3» under «A la barra»), sent as the pickup's `destination` (D497).

## 15. Assumptions to confirm with comandes-98

- **A1:** a customer may cancel a **paid** order while it's `placed`, and comandes refunds it by itself. (The spec says
  "the customer can cancel until the order is ready"; the member rules say a paid cancel needs a manager.) If not, the
  phone hides «Cancel·la la comanda» on paid orders and shows «Per cancel·lar-la, parla amb la barra.»
- **A2:** an `awaitingPayment` order carries its expiry time (`expiresAt`, or `placedAt` + the event's 15 min), so the
  phone can show «Caduca d'aquí a 12 min».
- **A3:** the event's info carries the seller's `name`, `nif`, `town`/address, a contact and the privacy URL, and the
  unpaid limits (`maxOpenUnpaid`, `maxUnpaidCents`).
- **A4:** a menu entry says whether it allows a note (`notesAllowed`), and a note's maximum length (the spec uses 60).
- **A5:** the customer stream sends `takenAt` on a ready delivery, and the line removals (`idCheckFailed`) with the
  refund state, so the Order page can show them.
- **A6:** `soldOut` on an option (`soldOutOptions`) refuses with `soldOut` naming the option, not the entry.
- **A7:** `customerName` up to 20 characters; `place` up to 40 (the table map's «Un altre lloc»; comandes takes 80).

## 16. Sources

Read on 30 Nov 2026.

- Stripe: [Accept a payment with the Express Checkout Element](https://docs.stripe.com/elements/express-checkout-element/accept-a-payment)
  (the deferred flow, `cancel`, `availablepaymentmethodschange`, `buttonType`, `buttonHeight`, `redirect:
  'if_required'`); [the `click` event](https://docs.stripe.com/js/elements_object/express_checkout_element_click_event)
  ("You must call this function within 1 second"); [the `confirm` event](https://docs.stripe.com/js/elements_object/express_checkout_element_confirm_event)
  (`paymentFailed`, its `reason`); [Collect payment details before creating an Intent](https://docs.stripe.com/payments/accept-a-payment-deferred.md?platform=web&type=payment)
  (`elements.submit()`, `elements.update()`, preventing double submits);
  [Stripe.js supported locales](https://docs.stripe.com/js/appendix/supported_locales.md) (no Catalan).
- Apple: [Apple Pay › Planning](https://developer.apple.com/apple-pay/planning/) ("Display the Apple Pay button
  prominently and above the fold"; the sheet "must be presented immediately"; guest checkout);
  [HIG › Apple Pay › Checkout and payment](https://developers.apple.com/design/human-interface-guidelines/apple-pay/overview/checkout-and-payment/).
- Google: [Google Pay brand guidelines for the web](https://developers.google.com/pay/api/web/guides/brand-guidelines)
  (equal prominence, 8 dp clear space, light buttons on dark grounds, never alter the button, "Google Pay" in English;
  the mark in a payment-method list, "Use only the Google Pay mark that's provided", its clear space, the default
  option; the acceptance mark from its `Google-Pay-Acceptance.zip`);
  [ButtonOptions](https://developers.google.com/pay/api/web/reference/request-objects#ButtonOptions) (`buttonRadius`,
  `buttonLocale` with `ca`, the button types).
- The method choice and its buttons (read 30 Nov 2026, § 4.5, § 7.1):
  [Apple HIG › Apple Pay](https://developer.apple.com/design/human-interface-guidelines/apple-pay) (button types and
  styles, white on dark, the minimum sizes, the corner radius, "Always use the Apple-provided API", a custom button only
  without the mark, the mark in a payment selection, "make Apple Pay the primary… payment option", "don't present Apple
  Pay" where it can't work); [Apple Pay marketing guidelines](https://developer.apple.com/apple-pay/marketing/) (the
  mark's artwork, `Apple-Pay-Mark.zip`);
  [Apple Pay button locales](https://developer.apple.com/documentation/applepayontheweb/applepaybuttonlocale) (`ca-ES`);
  [Stripe, Express Checkout Element](https://docs.stripe.com/elements/express-checkout-element) and
  [its options](https://docs.stripe.com/js/elements_object/create_express_checkout_element) (`paymentMethods` per
  wallet, `buttonType`, `buttonTheme`, `buttonHeight` 40–55 px, the radius through the Appearance API, the locale passed
  to the wallets, `availablepaymentmethodschange`, `update()`'s options);
  [Stripe, Payment Request Button](https://docs.stripe.com/stripe-js/elements/payment-request-button) (deprecated,
  "only available in Stripe.js `dahlia` and earlier"); [Stripe, finalize payments on the server](https://docs.stripe.com/payments/existing-customers?platform=web&ui=elements)
  (`elements.submit()` "shows the native payment sheet" from the Payment Element). A headless Chrome against comandes
  staging's sandbox key showed no wallet (each element answered "none"), as expected without a signed-in wallet.
- The worded wallet buttons (read 4 Dec 2026, § 7.1): [Stripe, Express Checkout Element › button types](https://docs.stripe.com/elements/express-checkout-element)
  ("We attempt to detect your customer's locale and pass it to Apple … You can also specify a locale"; Apple's types,
  no `pay`; Google's `pay`); [`stripe.elements` › locale](https://docs.stripe.com/js/elements_object/create) (default
  `auto`; the sheets "use the customer's browser or device language"); Stripe.js `endive` itself (its ECE frame sets
  Apple's `locale` to the Elements locale and Google's `buttonLocale` to its language; `ca-ES` is listed only behind
  the `stripe_js_beta_locales` beta). Apple's and Google's own buttons, drawn in Chrome with their SDKs at `es`, `es-ES`,
  `ca-ES`/`ca` and `en`, gave the words above.
- Web Push: [web.dev, Permission UX](https://web.dev/articles/push-notifications-permissions-ux);
  [WebKit, Meet Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) (iOS 18.4, `web_push:
  8030`, the service worker fallback); [OneSignal, iOS web push](https://documentation.onesignal.com/docs/en/web-push-for-ios)
  and [progressivewebapps.com, iOS Web Push](https://progressivewebapps.com/background/ios-web-push/) (Home Screen apps
  only, the gesture rule).
- Haptics: [Chromium 40512244, vibrate needs user activation](https://issues.chromium.org/issues/40512244);
  [flarum/framework #4694](https://github.com/flarum/framework/issues/4694) (iOS 26.5 closed the programmatic switch
  tick); [@haptics, haptics-web.vercel.app](https://haptics-web.vercel.app/) (the direct-tap overlay, single ticks);
  [Taptics](https://wocheslander.com/projects/taptics); [ionic-framework #29942](https://github.com/ionic-team/ionic-framework/issues/29942).
- Ordering UX: [Baymard, Food Delivery & Takeout UX Benchmark 2026](https://baymard.com/research-articles/food-delivery-and-takeout-ux-benchmark-2026)
  (repeat ordering under-supported; orientation and return paths); [Baymard, 3 high-level takeaways](https://baymard.com/blog/food-delivery-takeout-launch)
  (reorder, editing the cart, order tracking); [Black Shag, QR vs tablets vs servers](https://www.blackshag.co.nz/qr-codes-vs-tabletop-tablets-vs-smart-servers-which-order-and-pay-setup-actually-improves-guest-experience/)
  (one-tap reorder, table-specific codes).
- Sheets and accessibility: [NN/g, Bottom sheets](https://www.nngroup.com/articles/bottom-sheet/) (a clear Close,
  Back, no sheets on sheets, swipe is never the only way); [WCAG 2.2, 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html);
  the modern-web-guidance guides `stack-drill-down`, `directional-navigation-transitions`, `persistent-toast-notifications`
  (live regions while `ariaNotify()` isn't on the floor), `switch` (Safari-only `switch` attribute).
- comandes: `docs/spec/{screens,domain,api}.md`, `GLOSSARY.md`, `design/illustrations/README.md`,
  `design/mockups/CustomerApp.dc.html` (its Catalan strings, which § 13 follows where they fit).
