# Ordering session handoff (quina's side of comandes)

Resume the ordering session from this file. The user's decisions are in docs/decision-log.md: D401, D403–D406, D428–D431, D440, D442, D446–D450 and D477–D502 (next free numbers are the Orchestrator's: docs/HANDOFF.md, line 3; D508 and U302 on 4 Dec, evening). The spec is in [UX.md](UX.md), the components in [COMPONENTS.md](COMPONENTS.md), and the code map in [README.md](README.md). comandes's side is the repo ../comandes; its handover is `docs/ops/status.md` › "What quina needs from comandes".

## Now (4 Dec 2026, evening): read this block first

**5 Dec, midday (live in `f8b67ec1` from `ee609eeb`):** the Barra drawer's tabs have icons («Menú» glass, «Comandes» a
new `receipt`) and the open-order count as an orange NumberDisc xs on the «Comandes» tab's corner (SegmentedControl
`badge {count, label}`; «Comandes, 2 obertes» for screen readers; motion `tab-badge`). OrderCard and PastOrderRow are
gone: OrderRow (logic/order-row.ts) is one `<button>` per order (number, state Chip in the pill's words, a what-to-do
line, ≤3 stickers, chevron), «Repeteix» / «Torna a demanar» a separate button under «Abans» rows (`order-row-state`;
presence.ts popIn/shrinkAway/riseIn). Menú's table chip is gone (with `tableHere`/`tableSome`, `arriving`,
`tableStamp`). The user saw two alternatives as mockups (B: pill-like rows; C: the old card with a label); A is live.
UX.md § 4.6 rewritten, § 4.3, § 4.7, § 13 updated. See packages/ui/HANDOFF.md decisions 48–49.

**The batch.** On 4 Dec the user ran a test game in production (the doors at 12:05, round 1 at 1:05 pm, ordering through
staging's «Quina Musical (prova)», so Stripe in test mode) and sent about 75 fixes. Session quina-musical-19 had helpers
build them. In ordering:
- D built the menu, the product page and the Cistella;
- E built the order pill and the Order page;
- I is fixing what the verify found, and building the Cistella's new lines.

The rest of the batch (home, Info, Ajustos, the projector, the console) is in packages/ui/HANDOFF.md.
- **Where it is:** the lead's integration worktree, on origin/main `3434bc86`; head `f4d82c15` when this was written.
  **Not pushed or deployed yet.** The ordering commits are:
  - D: `8bca0a42`, `5a03f44d`, `cca0cd7c`, `ba04a28b`;
  - E: `e2784dca` … `57af1b99`, `52330379`, `8eada455`, `8a367c1f`;
  - shared with the cloud: `c1a9fe42` (canvas-confetti).
- **Still being built, not in `f4d82c15` (I, in its own worktree):**
  - the Cistella's lines as the user's (b) (`c2026c31`);
  - one section-title look across ordering, a new DS SectionTitle B17 (`64945097`): «Un altre lloc» and the legal
    drawer's «Condicions de venda» didn't match;
  - a payment's trouble as a red Notice in «Com pagues?», no longer words drawn over the handover cards (`d1ebd64f`);
  - the blocked «Paga» stays tappable and scrolls to what's wrong, «On et trobem?» included (`26a72e61`; before, a tap
    with no place did nothing);
  - the expired pill's order number cut to «!»;
  - the pill sitting over «Enviada» for a moment while placing.

### Built in this batch
- **The Menú:**
  - the «no one under eighteen» sign (comandes's `sign-18.svg`, `AdultsMark`, «Només per a majors d'edat») replaces «+18»
    on the menu rows, the product page, the Order page's lines and before «No venem alcohol a menors.»;
  - one rule centres it on the text's line everywhere (a strut in its font, `ba04a28b`), with still no ID words;
  - no category chips and no scroll-spy;
  - a row with choices shows the stepper with «›»: «›», «− n ›» (one configuration), «n ›» (several);
  - Clara's and Palitos's sublines are gone (comandes's data; the subline feature stays).
- **The product page, the user's (e):**
  - DS `ChoiceCards`, one group at a time: a done group folds into its pick with «Canvia», and a later one waits
    («Primer tria l'alcohol»);
  - grids of 2, 3, 2×2 or rows of 3 (the last row centred), with 96, 80 or 72 px pictures;
  - the `group-fold` view transition;
  - quick-pick chips with the combination's own sticker;
  - the off-sale Notice wraps instead of being cut.
- **The cart bar:** «Cistella» no longer clipped at its left.
- **The Cistella:**
  - no inner scroll; the footer is the pay button alone over a fade, and the button always shows the amount (a blocked
    button: the reason, then «Demana i paga 7,50 €»; a wallet: the amount beside Stripe's button);
  - the total, with a small muted «IVA inclòs», sits under the lines;
  - «Qui ven i condicions» opens a `LegalDrawer` («Condicions») with comandes's `GET /events/{id}/legal`;
  - «Com t'ho donem?»: two cards side by side, drawn as monocolour line icons in the card's ink (`tray-hand`: a tray on
    an open hand; `pint-hand`: a hand taking the pint at the bar; the beer solid; the user's pick of round 3, R3-S1);
  - «On et trobem?»: the location line in its own section under both cards, no kicker;
  - «COM ET CRIDEM? · opcional» looks like the other titles;
  - a checked RadioCard is gold;
  - «En rebre-ho» has a new `banknote-coin` icon;
  - «Com pagues?» is one slim row of cards. It draws only the methods known to work, and a wallet joins once its
    element says yes, with nothing hinting at a missing wallet;
  - a card error at «Paga» scrolls to Stripe's field and focuses it;
  - the lines as D built them (the generic name under the name, a ✎ beside the stepper, a bigger total) are being
    replaced by I's (b).
- **Dialogs:** every Dialog pops in again, and the Sheet's backdrop fades in.
- **The order pill (E3–E10):**
  - a status word in the middle: «Per pagar», «En marxa», «A la barra!», «A punt», «De camí», «Gaudeix!»,
    «Cancel·lada», «Caducada»;
  - a solid fill in the moment's colour (orange to pay and while made, green once ready, slate when cancelled), panning
    R3's stripes while the bar works on it; the sticker's ring is gone;
  - ✓ and ✕ take the sticker's place in a solid disc (white on green or red);
  - it rises from under the screen's edge on `--ease-bounce` and sinks with a back-in, nothing inside it moving (all by
    translate, no layout shift);
  - in the 14rem corners' narrow slot the sticker steps out first, then the word;
  - an effect per event (`PILL_EFFECT`: big or small confetti, a pop, a shake, a shine). A pickup waiting at the bar
    turns the Celebration's gold beams behind the pill (twice the screen's longer side, on the home only) with a
    confetti puff every 4 s until the player looks;
  - **over the drawers:** it is drawn compact inside the top drawer's sheet and keeps updating. The drawers' ready
    banner is gone (OrderBanner, readyNotice, seen, markSeen, noticeKey, Sheet's banner slot); Sheet has a new
    `--sheet-floor`. **The user questioned this**: see Waiting;
  - a tap opens the bar drawer out of the bottom's centre (Sheet origin `'center'`).
- **The Order page:**
  - the number's confetti is `canvas-confetti` over the whole screen (`packages/ui/motion/confetti-burst.ts`, one canvas
    per place, never hidden, so it never closes a drawer);
  - its lines are simply in place when the drawer opens (the FLIP had read their boxes mid-open);
  - «Avisa'm» folds away once on: the switch lives in Ajustos › Avisos («Comandes»), through the hook in
    push.svelte.ts;
  - «Número de comanda» replaces «El teu número» (the Order page and «Ara»).
- **Fixes on the way:**
  - a drawer's close no longer waits for the pill's looping animations (`top-layer.ts settled()`);
  - the 3D edge is paint, not room, in RadioCard, MiniCard, SummaryBar, ChoiceChips, QuantityStepper and
    DestinationLine.
- **The mock and e2e:**
  - the mock serves the legal texts, drops the two sublines and uses the names without «amb»;
  - b2-pill, h-orders, p-parts and d-brought follow the pill over the drawers.
- **Docs updated by the helpers:** UX.md (§ 4.3, § 4.4, § 4.5, § 5.2, § 8, § 9, § 13.7), COMPONENTS.md, README.md,
  ANIMATIONS.md, and the DS page's sections.

### The wallet finding (D22, corrected in the 4 Dec fix round)
The wallets were hidden by quina's own code, in production too: each wallet's Express Checkout Element had
`paymentMethods: { <wallet>: 'auto' }`. Under `auto` Stripe shows a wallet only when the browser says a card is ready
(`canMakePayment`), and a phone often says no although the player has the wallet (the user's Chrome did, comandes found).
Now `always` (stripe-options.ts `walletOptions`): Stripe shows each wallet wherever the platform supports it, and the
wallet's own sheet picks or adds the card. Checked with Stripe's real test-mode answer for quina.barrakudesbegur.org, the
«prova» key and `pmc_1UhU5…` in a Chrome with no saved card: `auto` neither wallet, `always` both (Android: Google Pay
only, Stripe leaves Apple Pay out). What each phone shows: UX.md § 7.1's table.
- Not causes here: quina sends no Permissions-Policy, CSP or COOP (comandes's `payment=` rule hid its wallets); no
  `layout` on the element (comandes's maxRows + overflow 'never' never got ready); paymentMethodConfiguration and
  captureMethod were already passed (the test-mode Default configuration has google_pay off).
- The account side was right all along: the pmc has card, apple_pay and google_pay on; the domain is active in test and
  live; the Apple association file is served.
- «Com pagues?» is drawn once, when every wallet has answered (`walletsSettled`; 5 s at most), so no card pushes in.
- To try on a real phone: Google Pay from the iPhone's Home Screen app (Google's sheet is a pop-up).

The user then said the players should never see it ("remove the "Perque no surt apple pay..." that was a question i was
making you. the user should nt event know it is an option if he doesnt get it"), so the help line D added is gone.

### comandes (contract pin and what it did today)
- **The pin is comandes `af467bc`** (9 Dec, the Orchestrator: Redsys, a third bank-page provider and the default where it's set up; additive: `PublicEvent.redsys?`, `Payment.redsysOrder?`, `redsys` in PaymentProvider and Refund.route, all in contract.test.ts's PAYCOMET_LATER list, P6's; comandes's Workers tests prove a request without `paymentProvider` still pays with Stripe). Before: comandes `9aa17bc` (from `64e6ac4`, 5 Dec, agent W): `menu.category_updated` on the public stream, applied by id (logic/menu.ts `withCategory`); the PAYCOMET contract vendored but not mirrored (contract.test.ts `NOT_CALLED`, `PAYCOMET_LATER`, `PAYCOMET_PROBLEMS`: P6 takes them off). Before that it was `64e6ac4` (from `18b3e12`): additive, `GET /events/{eventId}/legal` (getLegalTexts, the API
  itself is c84b762) and the LegalTexts / LegalDocument / LegalBlock / LegalSpan schemas. `packages/comandes` skips
  unknown document ids and block types.
- **Live on staging and production today:**
  - the legal endpoint («Qui ven» 7 blocks, «Privadesa» 23);
  - the +18 sign in comandes's own apps;
  - the Xarrup drawings, the user's (a) «Classic shot glass» (`567e44e`; the Jägerbomb combination's glass too; in
    both R2 buckets, max-age 1 day);
  - the names without «amb» (`ca85eca`: «Vodka llimona», «Vodka Red Bull», «Jäger Red Bull» and their plurals; the
    closed «Assaig» keeps the old names);
  - no subline on Clara and «Palitos, fuet i formatge» (`7eb5906`).
- comandes found the same `auto` cause in its own checkout plus two of its own (a6d46b3: a Permissions-Policy `payment=` rule,
  and an ECE layout with maxRows + overflow 'never'); quina had only `auto`. It left the account's test-mode Default
  configuration alone (quina's call; our Elements pass the event's own configuration).

- **PAYCOMET P6 (comandes-4c, 5 Dec; read before starting P6).** A P6 brief written by session quina-musical-ce (ended)
  reaches this session through the user. comandes corrected two points of it:
  1. After `payment=ok`, the 60 s copy is «Encara no ens ha arribat. Si t'han cobrat, no tornis a pagar: arribarà en uns
     minuts.» (not «ensenya la comanda a la barra»: members can't see an order still awaiting payment; comandes polls
     PAYCOMET for 30 minutes and the order updates by itself). If the order's customerPhone payment has `paycometOrder`,
     the phone may show it small («Ref. …») for a manager to find in PAYCOMET's panel.
  2. A paid superseded try counts toward the order; only what goes beyond what the order owes is refunded (`overpaid`):
     the second of two paid tries, or all of a payment after the order expired. createRedirect reuses a valid try for the
     same amount, so «pay again» can't double-charge.
  Additive, not read by quina: Metrics and Report gain `byMethod[].provider`.
  **Pushed 5 Dec: comandes a73387c (ADR 0015), on staging as 194d4fed with PAYCOMET off** (no Sabadell sandbox terminal
  yet: PublicEvent has no `paycomet`, everything pays with Stripe). The pin is at 9aa17bc already; P6 mirrors what PAYCOMET_LATER lists and re-reads the event on `event.updated` (comandes's docs: a manager switched the payment provider). The openapi diff
  (a36df6a → a73387c), additive but one enum widening:
  - new schemas PaymentProvider ('stripe'|'paycomet'), PaycometPublic { livemode }, PaymentRedirect { provider,
    paymentId, url, amountCents, currency, expiresAt }, PaymentRedirectInput { returnUrl? }, OnlinePayments,
    PaymentProviderChangedProblem;
  - `POST /events/{eventId}/orders/{orderId}/payment-redirect` (`client.payments.createRedirect`, in quina's subset);
    the pay-QR route `/pay/{payToken}/payment-redirect` isn't quina's;
  - PublicEvent.paycomet?, OrderCreateInput.paymentProvider? and .returnUrl?, OrderCreated.redirect?, Payment.provider?
    and .paycometOrder?;
  - Refund.route gains 'paycomet' (openEnum reads it as unknown); the Problem union gains paymentProviderChanged (409,
    { provider, reason: 'switched'|'unavailable' }) on createOrder and both payment-redirect routes;
  - member/admin only: Event.onlinePayments, EventPatch.onlinePaymentProvider, Metrics/Report byMethod[].provider, PATCH
    /events 503 union.
  Behaviour: returnUrl's origin must be in the client's allowedOrigins (staging's seed: quina.barrakudesbegur.org and
  http://localhost:5173), else 400; the return adds `payment=ok|ko` and `orderId` to the query; createRedirect reuses a
  pending try only for the same amount, more than 2 min from expiry, not yet returned from, same returnUrl (after `ko`
  always a new one); an OK after a KO wins; PAYCOMET's notification is the truth, and the API polls it at 30 s, 2, 5, 15
  and 30 min. Docs: comandes docs/api/quickstart.md › "7b. Pay on PAYCOMET's page", docs/api/README.md › "Paying on the
  customer's phone"; a local-only fake PAYCOMET page in docs/ops/infra.md › PAYCOMET › "Local development"
  (PUBLIC_ORIGIN=https://localhost:8787, `wrangler dev --local-protocol https`).
  **A design ask for P6 (relayed by comandes-4c, 5 Dec, as the user's after seeing comandes's screens; confirm with the
  user at the design pass):** in the Cistella, «Pagar ara» and pay later sit side by side as two options, like the
  handover's portar / recollir cards, each with its own illustration in the same style (R3-S1's monocolour line). The
  flow stays: «Pagar ara» with `event.paycomet` → one «Pagar X €» button to the bank's page; with only `stripe` →
  Stripe's buttons as today; with neither → only pay later. comandes's own app (approved by the user) for reference:
  stacked radio cards «Pagar ara · Targeta, Apple Pay, Google Pay o Bizum» and «Pagar en recollir-la / Pagar quan
  m'ho portin · En efectiu o amb targeta…»; with PAYCOMET one «Pagar 5,00 €» button under them and «Targeta, Apple
  Pay, Google Pay o Bizum, a la pàgina segura del Banc Sabadell.»; then «Confirmant el pagament…», «Pagada!», or «No
  s'ha pogut pagar · La comanda encara t'espera» with «Tornar-ho a provar». quina's version is designed with the user
  (options as mockups first).
- **comandes's illustrations (5 Dec):** content-hashed keys (`/v1/illustrations/<name>.<12 hex>.svg`, immutable), on
  staging, production pending; a changed drawing reaches open menus as `menu.entry_updated` (quina re-renders it:
  store.test.ts). `menu.category_updated` `{ type, seq, at, category }` replaces the category by id (pin 9aa17bc, store.test.ts; the
  mock's `POST /_mock/categories/<id>`).

### Deploy
The ordering code needs only the cloud deploy (the whole batch's order is in packages/ui/HANDOFF.md: D1 0005, the
cloud, then the Mac app). Phones' service workers learn the new pill and Order page only after it. Deploy well before
the 22 Dec rehearsal.

### Waiting on the user
1. **The pill over drawers, (a) or (b).** The user's words: "why did you change the order pill to be always on top? is
   there a reason? I thought it wasnt that important, and it could be just in the homescreen". Built now: over every
   drawer, from E's reading of "The pill showuld not hide when a drawer is opened. it should stay there and keep
   updating". The options:
   - (a) home only; under a drawer the order's state shows only in Barra › Comandes, and the old banner stays removed;
   - (b) home only, staying put under a drawer instead of hiding and rising again.

   Either way, the e2e specs b2-pill, h-orders, p-parts and d-brought change back.
2. **The pickup drawing, A, B or C** (B is in the code; delivery is the waiter with a tray):
   - A: the glass on the counter with an up arrow;
   - B: a person walking to the bar;
   - C: the glass on the counter with «ready» rays.
3. Seeing I's Cistella lines ((b)) at both phone sizes once merged.
4. The lifecycle page (https://claude.ai/artifact/WToCwRbR7JsDPn3sqCTEPz) after I's fixes: re-shoot c-08 (the expired
   pill) and the placing frames.
5. As before: a real phone (the wallet sheets, haptics, «Avisa'm» from the Home Screen app); the live Stripe keys in
   comandes production before 22 Dec (remind the user); the table map's go.

### What tests can't see
- Stripe's real wallet buttons beside the amount, and a wallet joining late on a real phone.
- `group-fold` and the pill drawn inside a modal sheet on a real Safari 18 (and iOS before 18.3).
- The legal drawer against production's real texts on a phone.
- The confetti's and the beams' cost on a slow Android.

## For the Orchestrator (4 Dec): logged as D538, D540 and D542–D559, 7 Dec

This is the ordering half. The other half (the phone outside ordering, the projector, the console, the engine, the
beat, the 3D-edge rule) is in packages/ui/HANDOFF.md, in a section with the same name. Every decision below is the
user's, from 4 Dec 2026. Number them yourself (next free was **D508**). The shas are the integration's.

### Decisions
| # | The user's words | Built | Amends |
|---|---|---|---|
| 1 | "for the over 18 age items, use No One Under Eighteen circle icon, The number eighteen with a red stroke through it."; then "the 🔞 is vertically missaligned in has demanat, and maybe more places" | comandes's sign in both apps, centred on its text line everywhere; still no ID words | D478 (its «+18» mark) |
| 2 | "we have few itens, so we dont need the shortcut pills at the top. remove them in the player app" | No category chips | UX.md § 4.3 |
| 3 | "i like having the option to add a subline to the items but we can remove some. the clara and palitos are not needed" | comandes data (`7eb5906`); the feature stays | — |
| 4 | "when a item has run out … the esgotat banner looks ugly and is cut" | A wrapping note | — |
| 5 | "I want a button that looks like the other + buttons, but with a > icon instead … the number shows like on the normal [- n +] component, it simply doesnt have the - button." | QuantityStepper with «›» | UX.md § 4.3 («Tria ▸») |
| 6 | "inside the item page, i want to show the ilustrations of the options, so using pills is not suitable", then "I want (e) The grid, one group at a time. but on the suggestion chips: chips with a small illustration." (https://claude.ai/artifact/RTzcBeEwypF9MXYKxFVJi1) | ChoiceCards, one group at a time; illustrated quick picks | UX.md § 4.4 (option chips) |
| 7 | "i dont like the xarrup illustration … just in case you know a xarrup is a shot", then "I want (a) Classic shot glass" (https://claude.ai/artifact/EwBq3mMkTKS5aLqmYHf2Z5) | comandes `567e44e`, live | — |
| 8 | "vodka amb llimona i preffer simply vodka llimona (without amb), same for when redbull" | comandes `ca85eca`, live; the mock and e2e | — |
| 9 | "the cart button, the left of the Cistell atext is cut, may be an overflow hidden." | Fixed | — |
| 10 | "The bottom part with the total and pay, has scroll inside and should not."; "maybe on the bottom part we dont need to thos the total and info about us … the pay button already has the total amount. make sure it alwaysshows the amount … if we just have the button we can use a gradient or nothing under the button." | The footer is the button over a fade; the total under the lines; the amount always on the button | D487 (the footer's total and legal lines) |
| 11 | "iva inclos, i preffer it has lower visual hyerarchy than the title total" | Small, muted | — |
| 12 | "the Qui ven dialog has no ope animation, only close." | Every Dialog's entry fixed | — |
| 13 | "we can simply put a info link button that moves that info to a separate drawer … the legal texts should also be provided via api so we can display them in the quina app without leaving." | «Qui ven i condicions» → LegalDrawer with comandes's `/legal` (pin `64e6ac4`) | UX.md § 8 (the footer's legal lines, the «Qui ven» Dialog) |
| 14 | "the line items are missaligned"; "instead of "canvia" link button, i preffer you put the generic item name under … make a button next to the delete button, that is a pencil and has the same shape."; "prize in line may be a little too small."; then "the cistella items are wrong. they are too high and too much whitespace"; "for the cart items, tell the agent to search online best practices, and maybe we have to do a very diferent approach. i can see the options (as mokups, not code) and decide the best"; then "(b) One row, tap the item to change it" (https://claude.ai/artifact/NpMrX28ua8jEwMLKD4Gtyb) | I's `c2026c31` (merging): one row of about 55 px (sticker, name with the generic name faded under it, stepper, total); sticker, name and a small pencil are one button that opens the product page; − at 1 is the bin; names wrap to 2 lines, then an ellipsis | UX.md § 4.5 |
| 15 | "the selector to pick if we bring it or they come, should be 2 options side to side, each with a better, medium svg … waiter bringing it or you taking it."; then "t'ho portem ilustrations, i like what they display, but i dont like the style nor the hand on the right one. i expected somethign monocolor" | Two cards side by side with monocolour line icons; pickup drawing A/B/C pending | D491 (RadioCards) |
| 16 | "the location now doesnt need to be indented, nor a label for then a la barra is picked. dont present the question as "where you want the order" but rather "where are you sitting" or "where can we find you"" | «On et trobem?» under both cards | D499 (the line under the picked card, `destination-move`); D491 |
| 17 | "the com et cridem title looks diferent from the other titles." | Caps label like the others; I extends it to one SectionTitle | — |
| 18 | "a radio button … have a glitched selected state." | Gold face, ink words, gold edge | — |
| 19 | "the en rebre-ho icon i dotn like. it looks like stop hand gesture." | `banknote-coin` | — |
| 20 | "the com pagues options feel too fat/big. can we use a more elegant UI?" | One slim row of cards | D487 (the stacked list; each method's own button stays) |
| 21 | "i guess apple pay and google pay ar enot shown because they are disabled in the test … check why"; then "remove the "Perque no surt apple pay..." that was a question i was making you. the user should nt event know it is an option if he doesnt get it." | Cause on the phone (above); only methods that work show, with no hint of the others | — |
| 22 | "when i click paga, if there's a mistake it should scroll to the wrong inputs (for example wrong card)" | Scroll and focus, the card field included; I makes the blocked button tappable for it | — |
| 23 | "the order animation confeti looskbad. it is tiny. please use a proper confeti/particle library" | canvas-confetti over the whole screen | — |
| 24 | "we can enable notifications, nice. but we should also show the notifications settings in the settings menu."; "when user accepts getting order notifications, we can move that option to settings and clean space on the order page." | «Avisa'm» folds away once on; «Comandes» in Ajustos › Avisos | D401 / UX.md § 9 |
| 25 | "It is very empty in the center. We could show the status "Preparant", "venint"... (dont use those exact words, think what are the best ones, mine are just an example)" | The status words | D484 (the pill) |
| 26 | "the animated crcle on the product image is a good idea, but i dont like execution. i think would be better to make a solid color pill and a animated bg, like the hold buttons in console." | Solid fill + R3's stripes | D484, D493 |
| 27 | "the slight white shade on the bottom of the pill takes space … this mistake may happen in other components." | The edge is paint in 7 components | — (the DS rule, in packages/ui/HANDOFF.md) |
| 28 | "when i tap it, the animation to open the order drawer should not be the same as when i tap the corner button. in this case it should come from the bottom center" | The drawer opens from the bottom's centre | — |
| 29 | "when the drawer is opened, the list items move from outside the screen, it is glitched" | Lines in place | — |
| 30 | "The pill showuld not hide when a drawer is opened. it should stay there and keep updating." **Questioned since:** "why did you change the order pill to be always on top? … it could be just in the homescreen" | Over every drawer; the drawers' banner removed. Open: (a) or (b) | D484 (the drawers' banner); D493 (where the sticky alert shows). Log after the user answers |
| 31 | "when we show the pill, elements inside should nto move arround (now the order number slides left). thepill should slide up from the bottom of the screen. and to hide, same, slide under it. use a elastic easing" | Rise and sink, nothing inside moving | — |
| 32 | "when order changes state or the pill elements change. we should have joyful ,and meaningful animations. also using particles or light beams … (the effect should end automatically if user is not required to do an action)."; then "a-05-home-part-ready-alert make the beams way longer" | The effect ladder; the pickup's beams until seen, twice the screen's longer side | D493 (adds the beams and confetti to the sticky alert) |
| 33 | "in the order pill when it has a icon such as check or x, i dont like how it looks because it has transparency. think about a diferent method" | A solid disc in the sticker's place | — |
| 34 | "dont say "El teu numero" it is too general, number of what? it should be shorter and clearer" | «Número de comanda» | UX.md § 13.7 |

### Lines for docs/
- **requirements/screens.md, line 138:** replace "alcohol shows only the «+18» mark" with "alcohol shows only comandes's
  «no one under eighteen» sign (the user, 4 Dec)".
- **requirements/screens.md, after line 139:** add "**The 4 Dec test review (D…):** no category chips; a row with
  choices shows the stepper with «›»; the product page picks one option group at a time on picture cards, with
  illustrated quick picks; the Cistella's lines are one row (tap to change); its footer is the pay button alone, always
  with the amount; the total and «IVA inclòs» sit under the lines; «Qui ven i condicions» opens comandes's legal texts
  in a drawer; «Com t'ho donem?» is two cards with line icons, then «On et trobem?»; «Com pagues?» is one slim row of
  the methods that work; a mistake at «Paga» scrolls to it. The order pill shows a status word on a solid colour with
  stripes, rises and sinks on a spring, and plays an effect per event (beams and confetti until a pickup is seen); the
  Order page's confetti fills the screen. The details are in apps/player/ordering/UX.md."
- **decision-log.md:** one entry per row above, "By: the user, 4 Dec test game; Lives in: apps/player/ordering/UX.md".
  Hold row 30 until the user answers (a) or (b).
- **docs/HANDOFF.md, Now:** "Ordering's 4 Dec review is built in quina-musical-19's integration (not pushed at
  `f4d82c15`; I's fixes and the Cistella's (b) still merging). The comandes contract pin was `64e6ac4` (9aa17bc since 5 Dec). comandes's legal
  endpoint, +18 sign, Xarrup (a), names without «amb» and sublines are live on staging and production. Open: the pill
  over drawers (a)/(b), the pickup drawing A/B/C."

### Defaults nobody confirmed (built)
- «Qui ven i condicions» with `info-circle`; the drawer titled «Condicions» (alternatives «Informació», «Condicions de
  compra», «Avís legal»).
- «On et trobem?» (alternative «On seus?», which doesn't fit a typed place or standing players).
- `banknote-coin` for «En rebre-ho» (alternative: a hand with coins).
- The amount beside Stripe's wallet button (it can't carry our words); a blocked button with the reason as its label
  and «Demana i paga 7,50 €» on its second line.
- A waiting group says «Primer tria l'alcohol» for a noun starting with a vowel, else «Primer tria a dalt»; an option
  with no illustration shows the placeholder sticker.
- The pill's words (alternatives weighed: «Preparant», «Recull-la!», «Fet!») and colours; ✓ / ✕ as a solid disc (a
  corner badge was unreadable at 44 px); on a 360 px phone the compact pill shows the disc only in the alert.
- The beams only on the home (over a drawer the pill rings and puffs); a confetti puff every 4 s while a pickup waits.
- «Número de comanda» (the lead had suggested «Comanda»).

## Earlier: Now (30 Nov 2026, evening)

**Live:** quina main `06d1ada9`, cloud version `d84d56ea` (deploy-plan.md has every row of the day). The whole player side of ordering is built:
- the corners «Info» (Premis | Horari) and «Barra»;
- Menú with stickers, live availability, shared stock («Queden N», «Esgotat») and the Combinat's quick picks;
- the product page and the cart bar;
- the Cistella: handover, name, «Com pagues?» (Apple Pay, Google Pay, Targeta, En rebre-ho; each wallet only where Stripe says it works, the default Apple Pay › Google Pay › Targeta; the bottom button follows the pick: Stripe's white wallet button at 55 px and our radius, or our «Demana i paga»), the legal lines;
- Comandes and the Order page, live, with cancel and refund;
- «Avisa'm» Web Push through the cloud, with comandes's customer proof;
- the table link `/26/t/<id>`;
- the cloud's /ordering.json (from D1), the D403 card PATCHes, /hooks/comandes, /push/subscriptions, and Admin › Comandes.

**Players see «Barra» only while the current Game has a comandes link saved.**

**The live link** (checked 30 Nov, late) is staging's «Quina Musical (prova)», enabled. Admin's API address is now a «Proves» / «Producció» choice (a cloud with `ORDERING_DEV_HOSTS` adds «Local»), so the 30 Nov mistake (production's URL with staging's key: HTTP 401 «Unknown `Comandes-Client`») can't be typed any more.

**The staging test link's values** (public; from `../comandes/.secrets/quina-staging.json`, never print its secrets):
- API `https://comandes-staging.barrakudesbegur.org/v1`
- client key `cpk_yhr7m60fvg1d033pv0amrcbrkaneq2ck`
- event `evt_01m8nk9vsnp1qw05jqbhtzjhn6` («Quina Musical (prova)»)
- Cartró normal `ent_01m8p7reqmb5p0yg391xpvgxzs`
- Cartró especial `ent_01m8p7reqmb5p0yg391xpvgxzt`

The test card is 4242 4242 4242 4242. Production's events «Assaig» and «Quina Musical» are drafts; re-read `quina-production.json`'s ids before linking them.

**Secrets on the Worker** (all set 30 Nov, from comandes's handoff files, read in code and never printed):
- `COMANDES_SECRET_KEY`, `COMANDES_WEBHOOK_SECRET`, `COMANDES_PROOF_KEY` hold production's keys;
- `COMANDES_STAGING_SECRET_KEY`, `COMANDES_STAGING_WEBHOOK_SECRET`, `COMANDES_STAGING_PROOF_KEY` hold staging's;
- `VAPID_PRIVATE_KEY`.

The link's API host picks the environment (D449). D1 `quina-ordering` (EU) has migrations 0001–0004 applied (0004 on 3 Dec: `orders.push_seq`, `push_memory`).

## Next
- **Live (4 Dec, 02:51):** quina `341d2fb5`, cloud `2b1370c0` (deploy-plan.md's 4 Dec rows), on comandes `18b3e12` (staging and production). The user's 4 Dec decisions D493–D502 are built; decision numbers are the Orchestrator's (next free D503, U302 on 4 Dec). Verified with the user on 4 Dec: a real staging order (Estrella + Bikini de pernil to E5, pay at handover) handed over in parts from comandes's member web, the live player updating at each step; that order 6 on «prova» is handed over but uncharged (6 €). **Remind the user** about the live Stripe keys in comandes production as 22 Dec gets closer (their 4 Dec ask: "remind me when the date gets closer"). Catalan wallet words need Stripe to enable the `stripe_js_beta_locales` flag on comandes's account (not asked; Spanish is fine for the user).
- **comandes 18b3e12 adopted (4 Dec; staging and production run it), with the user's D495–D499.** Built, not deployed:
  - **The pin** (packages/comandes): `audience?: 'customers'` on `unavailable` (menu and PATCH), `MenuEntry.tone` (read, unused), a pickup's `destination` (input and order), `handover.fromPickup`, `order.handover_changed` in `EVENT_LOG_TYPES`; `broughtAfterWaiting` ported to order-stage.ts with comandes's tests. The members-only `POST …/bring` isn't vendored (no quina operation).
  - **D495 Begudes, Menjar, Cartrons:** the Menú follows comandes's category order (menu-rows.ts no longer puts the cards first). Staging's «Quina Musical (prova)» has exactly those three, in that order (checked 4 Dec).
  - **D496 cards to players only:** the cloud's PATCH sends «Durant la quina» with `audience: 'customers'` while a round of the type is on (Intro to confirmed win), «Ja no es ven» to everyone once no round of it is left or after the night, `available` otherwise. The table per phase is UX.md § 3.11 and apps/cloud/test/node/ordering-sale-windows.test.ts › every phase. In the last round of a type (Quina 10, the Quina Especial) «Durant la quina» goes to everyone, staff included (the lead's call, 4 Dec: a card sold then plays nothing more); no price is sent then, so comandes keeps the last one.
  - **D81 the special card's label:** «Desgraciat i Quina Especial» until the Desgraciat's Intro, «Només la Quina Especial» from it (sale-windows.ts `fixedLabel`: the rounds of its type still to play, by their screen names; ≤ 40 characters, else none).
  - **D499 always ask:** the Cistella's location line sits under the card picked (`destination-move`); under «A la barra» «Si no vens, te la portem a la taula B3 · Canvia ›»; nowhere saved blocks both («Digues on ets»); a pickup goes with `destination`. The `destination-dim` look is gone (DS page E9 too). "One tap to confirm" is read as: prefilled, the order button is the only tap (kept as built, the lead, 4 Dec).
  - **D497 brought pickups:** «Te la portem a la taula B3» / «No t'hem vist: te la portem a la taula B3» (comandes's rule) on the Order page, «Ara», the banner and the pill's name; a new info event `brought` («Te la portem» · «No t'hem vist: a la taula B3», the `pickupBrought` cue, Android 30-60-30) that also follows a «Passa a la barra» the bring ended; the cloud's push `brought` rings once («La 23: te la portem» · «A la taula B3.» / «No t'hem vist: a la taula B3.»), and the take made with the switch sends no «de camí».
  - **The mock:** the three categories (and tones), `audience` (a customer's order refused 409), a pickup's `destination`, `POST /_mock/orders/<id>/bring` `{ tableId?, place?, take?, memberId? }`. e2e: d-brought.spec.ts.
  - **Kept as built (the lead, 4 Dec):** a typed place reads «Te la portem: vora la porta» and the push «Vora la porta.» / «No t'hem vist. Vora la porta.» (comandes says «a: vora la porta»). Admin's card rows say who can't buy: «No es ven als mòbils: la barra sí» while a round is on and the staff sell, «No es ven» in its last round and after.
  - **Not done:** a deploy (the cloud must go before players meet brought pickups, and phones' service workers learn the `brought` status only after it); production's public reads.
- **Built 4 Dec (not pushed or deployed):** D500 the way to pay kept on the phone (`OrderingData.payMethod`, cleared by «Esborrar dades»), D501 the wallets' worded buttons in Spanish («Pagar con Apple Pay» / «Pagar con Google Pay»; Catalan needs Stripe's beta `ca-ES`, UX.md § 7.1), D502 a new comandes link in Admin starts at «Producció».
- **The user's review of orders in parts (3 Dec, evening), all built on `d3aaa2f8`'s line; live since 21:52 as cloud `abbe9dec` from `97481f99` (after a blank-page deploy rolled back: deploy-plan.md's 3 Dec rows; deploys now carry the live version's files and end with `npm run verify-live -- --repeat 4 --every 60`):**
  - **No ID wording** (live 3 Dec as `d3aaa2f8`, cloud `88f1baa4`): "it sounds as if we dont trust our customers, and we dont want their DNI. simply they should have the +18 icon in the order screen, and if the waiter thinks is under age, the waiter will ask for it." Kept and asked: the menu's legal «+18 · No venem alcohol a menors.» and the removed line's «Treta: no s'ha pogut comprovar l'edat».
  - "londrina should not be used in small texts" (UX.md § 1.8); product stickers on every order line; «Falta 1 Estrella» / «Falten 3 productes» instead of «Ja tens 2 de 3»; the add-card button is a TextLink with no «Escaneja'l…» line ("remove that text from all add card buttons").
  - **Line names** (the user: a specific name with plural per thing ordered, "this way the uis that show order items, can be just 1 line"): comandes built them (ADR 0011, `lineName` + `otherPicks`) with per-line `taken` (only what a member carries reads «De camí») and webhooks' `data.change`; quina adopted comandes `6aebd48`. A line is its name + «+18» on one row, the picks or a card's price label on a quiet second row.
  - **Cards per Quina:** comandes decided (ADR 0013) one entry per type, repriced, with a `priceLabel` quina's cloud sends in the same PATCH: «Des de la Quina N» (the user's pick (c)); the special card's is null until U26. A card left in the cart carries on to the next Quinas (the user's (a)), highlighted with «El teu cartró ara és des de la Quina 4, i costa menys.»
  - **The home pill** ("think of this as apple does with the dynamic island and live activities"): components/OrderPill.svelte in «+ Cartró»'s slot between the corners, replacing it while an order is live (the user's (b)); the corner badge is the cart's count only (their (a)); the drawers' banner is flat information with «Veure ›» (their (a): "this is a alert/banner not a clickable button"). «digues l'1» / «l'11» by `theNumber`.
  - The user lifted the no-peer-messages rule for comandes on 3 Dec ("tell the comandes session to implement whatever you need"); comandes-dc has the report and the suggestions.
  - Research files (session 999948f4's scratchpad): research/split-orders.md, research/cards-and-pill.md.
- **Orders in parts (3 Dec; comandes ADR 0010, comandes 1cf646e on staging and production).** The user asked, through comandes-3e, to implement everything the new model needs "with a great user experience", and directly in this session: "also make the flow good when only a part of an order is comming, and more items pending, etc". Built on top of `946ec992`, pushed as `2a172d80` and live as cloud version `def6ba4f` (deploy-plan.md's 3 Dec row):
  - the pin and schemas (lines' `readyAt`, `handedOver`); logic/line-progress.ts; cancel closed once a part is the player's (comandes's `forbidden` read again, refusal `partlyHandedOver`); the streams reconnect at once after 25 s of silence when the page comes back or the network returns;
  - the Order page groups lines only while they differ (UX.md § 4.7.1: copy tables, motion), «Afegeix el cartró» per card line, the «Ara» card, the corner and the pill per part; no banner over the order already on screen (it shifted the page 108 px, on main too);
  - pushes per part (UX.md § 9): one notification per order (`tag`), ringing only for a pickup part ready and a delivery part taken, a quiet replace when a part is handed over, none on the last handover; the cloud reads the order with the secret key for the names; D1 migration **0004** (`orders.push_memory`);
  - the mock speaks parts (`POST /_mock/orders/<id>/{ready|unready|handed-over}` with `{ lineIds }`); e2e `p-parts.spec.ts`, `h-push.spec.ts`.
  - The research behind the design (sources, copy per mix): session 999948f4's scratchpad research/split-orders.md. The review page for the user has the screenshots, Q13, Q14, the push table and the report for comandes.
  - **For comandes (not sent: no peer messages; the user decides):** (1) `Taken` gains `lineIds`, so «De camí» names only what the member carries; (2) webhooks carry line progress and a `change` on `order.updated`; (3) docs/api/webhooks.md still describes the old `order.updated`. The comandes session asked for a short report; it's on the review page.
  - **For the Orchestrator (logged as D477; Q13 as D498, Q14 as D478):** the user's go above; Q13 and Q14 are open (UX.md § 14).
  - **Not checked:** production's public reads (the auto-mode classifier refused reading comandes's production key file) and a staging order in parts with a real member; real phones (Android doorbell 40-80-120, iOS ignoring `tag`). Phones whose service worker is older than this deploy don't know the part pushes: deploy well before 22 Dec.
  - Pre-existing, not ours: `npm run test:e2e`'s show.spec.ts:168 («two Spins ask for no cover again», /covers/17.jpg and 31.jpg fetched again) and `derived_inert` console errors on the console page fail on clean `946ec992` too.
- **The table map is live (1 Dec, early morning; session quina-musical-af).**
  - quina: `32db2e50`, cloud `355242da`. comandes: `2a89b89`, staging API `97193807`, production API `d43f1604`, member web `baa5664d` / `ad20c7f9`, OTA updates on preview and production.
  - The venue (A1–E5, «Premis» and «Escenari» across the top, «Barra» along the bottom) was saved by comandes's `apps/api/scripts/quina-venue.ts`:
    - production «Quina Musical» (`quina-2026`): map version 2, B3 is `s0gmy`;
    - staging «Quina Musical (prova)»: version 3, B3 is `mvk5q`. Its old test tables 1–12 and 🌵 and the «Carpa» area are retired, so the mock's `k7m2q` is only the mock's B3 now.
  - Production «Assaig» was closed on 1 Dec at the user's choice; the deploy guard refuses while any event is open. Before the 22 Dec rehearsal: reopen it («Tornar-lo a obrir»), then copy the map from «Quina Musical» in its «Mapa del recinte», so both events share the table ids.
  - Done the same morning: `Tables.map` and the snapshot's `venueMapVersion` are required in packages/comandes, as in the contract (the looser `SENT_SINCE_PIN` reading is gone).
- **The user is trying the UI** and will send more changes. Built on 30 Nov, late (`06d1ada9`): the sticker's 160 ms crossfade, «Com pagues?» with the method's own button, Admin's «Entorn».
- **For the Orchestrator's decision log (logged as D486–D488):** the user's three asks of 30 Nov, built as above: the sticker crossfade («crossfade opacity quickly, not scale down and up»), the player picking the method with each method's own button, and Admin's «Proves» / «Producció».
- **Also for the Orchestrator (logged as D489–D492): the table map, 30 Nov (late), from session quina-musical-af.**
  - The venue, for event.md, in the user's words: "on the top (full width) the stage, on bottom (full width) the bar. on the center 3 vertical long rectangles that have 4 segments each, each segment is a table" (12 tables).
  - The table names, for event.md: "a matrix naming system: ABC (left, center, right) for columns and 1234 for rows, examples: A4 B1 C3". Row 1 being nearest the stage is my default; the user hasn't confirmed it.
  - Decisions (design only; nothing is built until the user says implement):
    - The table picker becomes a map drawn from comandes's venue map.
    - «Un altre lloc» is a text field in the picker, saved as typed, with no save button.
    - No table is offered only in Ajustos, as a subtle «Treu la taula», never when ordering.
    - The picked table has no ✓ ("he may be sitting left. and we dont care").
    - Landmark icons sit on both sides of the label and are quieter; the stage's icon isn't a studio mic.
    - The map also goes into comandes: "it is the one we'll use".
    - Later on 30 Nov: «Un altre lloc» shows a check on its left (empty while the field is empty, marked once it holds words) instead of changing colour; no hint line under the picker's title; «Treu la taula» keeps its space and fades in (no layout shift); «Escenari»'s icon is the design system's `music`.
  - The user's answers (1 Dec, "1234 yes"):
    - «Treu la taula» also clears a typed place.
    - A place saves as it's typed, so ✕ doesn't undo it, and one typed while ordering becomes the phone's default too.
    - Q12 is (a): the Cistella offers «Te la portem», with a destination line that opens the picker, and «A la barra». «En un altre lloc», «A una taula» and «Canviar taula» go.
    - This session also builds comandes's side, in its repo, once the user says implement:
      - the venue map drawn with A1–C4;
      - a landmark's optional width and height;
      - a public read of the map's geometry;
      - `venue_map.updated` on the public stream, checked first against customer apps already open;
      - the staff map's landmark icons on both sides.
  - comandes-35 declined the asks I'd sent it (the user told it it isn't in charge of the venue map) and changed nothing. The user then said not to message other sessions, so nothing more was sent.
- **Questions put to the user on 30 Nov (late), built with the first answer until they say:**
  - UX.md § 14 Q10: remember the way to pay (a) only while the app is open (built) or (b) on the phone like the name and table (Y recommended (b));
  - Q11: the wallet button (a) the mark only (built; Stripe has no Catalan, so a worded button may come out Spanish or English) or (b) worded («Pay with GPay», the user's words asked for it);
  - a brand-new link starts at (a) «Proves» (built) or (b) «Producció»;
  - «Com pagues?» is one flat list with «En rebre-ho» as the fourth option (it replaced «Ara» / «En rebre-ho»).
- The brands forbid restyling their buttons beyond height, radius and the white theme; our own button can't open the wallet sheet (only Stripe's element can, or the deprecated `paymentRequest.show()`).
- quina.barrakudesbegur.org is a payment-method domain with Apple Pay and Google Pay active in the sandbox too (checked with the CLI, 30 Nov).
- Flaky on 30 Nov: the Mac suite's show-hang.test.ts (passed alone 3/3 and in a rerun, 179/179) and h-push.spec.ts's «Avisa'm» (its own comment says so; passed alone).

## Waiting on the user (before 4 Dec, evening)
- With an order live the home has no «+ Cartró» (Ajustos and the Order page's link still add cards). (Q13 and Q15–Q17 were answered (a) on 4 Dec, D498; Q18, always asking the location, (a), D499.)
- The go to implement the table map. The design was agreed on 1 Dec, in a page published to the user (5 versions); until the go it stays design only.
- Trying ordering on a real phone: the Apple Pay and Google Pay sheets, Google Pay from the iPhone Home Screen app, the iPhone's tap haptic, «Avisa'm» from the Home Screen app.
- The live Stripe keys in comandes production, done with comandes's session, before the 22 Dec rehearsal. comandes messages quina when production cards are on.
- About 15 design defaults, built with the recommended answer:
  - UX.md § 14, Q1–Q9;
  - card sales stopping at a round's Intro and restarting at its confirmed win;
  - the order number's badge at 40 px;
  - the ready push saying «Passa a la barra» / «Te la portaran»;
  - «Esborrar dades» clearing ordering too;
  - an unknown table link opening the bar with «No trobem aquesta taula»;
  - the product page's footer holding only «Afegeix»;
  - the iPhone Safari tab's «Instal·la l'app per rebre l'avís»;
  - long titles shrinking at 360 px;
  - the entry chunk's +6.8 kB gzip.

  Offer them as one side-by-side screenshot page (memory: design questions as an image page).

## How to work here
- **Gates before any push:** `npm run gate` (since 4 Dec: the show's, cloud's, tools', ordering's and Mac app's tests, the lint, pytest and the e2e side by side, about 250 s), plus `npm run test:e2e:ordering` (about 5 min, not in the gate or CI). Rebase on main first, and deploy only from the latest main: `QUINA_REPERTOIRE=2026 npm run deploy` in apps/cloud, from a worktree with a real `npm ci` install and data cloned in. Then run the deploy-plan checks, add the row, and check CI.
- **Never run npm install or ci in a worktree whose node_modules are links.** It wrecked the shared install on 30 Nov.
- **Test environments:**
  - the local comandes is `npm run comandes:mock` (`--stripe` for real sandbox payments through the logged-in Stripe CLI, whose logins last about 2 h);
  - comandes staging's CORS allows http://localhost and 127.0.0.1 on ports 5173, 4173 and 8787.
- **The contract:** packages/comandes is quina's own client, pinned to comandes's contract (`npm run comandes:sync -- --commit <sha>`), at comandes 9aa17bc since 5 Dec (64e6ac4 from 4 Dec, evening) (additive: `GET /events/{eventId}/legal`, getLegalTexts). Before that 18b3e12 (staging and production): `audience`, a pickup's `destination`, `fromPickup` and `order.handover_changed` (above). Before that, 6aebd48: line names with plurals (`lineName`, `otherPicks`; packages/comandes/line-name.ts), per-line `taken` (order-stage.ts `lineStage`: only the lines a member carries read «De camí»), price labels on the card entries («Des de la Quina N», set by the cloud's D403 PATCH; `expectedPriceLabel` at placing, `priceChanged` with `lines`), and the webhooks' `data.change`. Before that, 1cf646e (orders handed over in parts: lines' `readyAt` and `handedOver`; logic/line-progress.ts reads them). `lineName`, `otherPicks` and `data.change` are read as optional until production comandes runs 6aebd48 (packages/comandes/README.md). `Tables.map` and the snapshot's `venueMapVersion` are required, as in the contract: both comandes environments send them since 1 Dec.
