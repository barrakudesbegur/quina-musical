# Ordering session handoff (quina's side of comandes)

Resume the ordering session from this file. The user's decisions are in docs/decision-log.md: D401, D403–D406, D428–D431, D440, D442, D446–D450 and D477–D502 (next free numbers are the Orchestrator's: docs/HANDOFF.md, line 3; D503 and U302 on 4 Dec). The spec is in [UX.md](UX.md), the components in [COMPONENTS.md](COMPONENTS.md), and the code map in [README.md](README.md). comandes's side is the repo ../comandes; its handover is `docs/ops/status.md` › "What quina needs from comandes".

## Now (30 Nov 2026, evening)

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
  - **For the Orchestrator (not sent):** the user's go above; Q13 and Q14 are open (UX.md § 14).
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
- **For the Orchestrator's decision log (not sent yet: no Orchestrator session was live on 30 Nov, late; quina-musical-29 isn't it):** the user's three asks of 30 Nov, built as above: the sticker crossfade («crossfade opacity quickly, not scale down and up»), the player picking the method with each method's own button, and Admin's «Proves» / «Producció».
- **Also for the Orchestrator (not sent yet): the table map, 30 Nov (late), from session quina-musical-af.**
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

## Waiting on the user
- With an order live the home has no «+ Cartró» (Ajustos and the Order page's link still add cards). (Q13 and Q15–Q17 were answered (a) on 4 Dec, D498; Q18, always asking the location, (a), D499.)
- The go to implement the table map. The design was agreed on 1 Dec, in a page published to the user (5 versions); until the go it stays design only.
- Trying ordering on a real phone: the Apple Pay and Google Pay sheets, the iPhone's tap haptic, «Avisa'm» from the Home Screen app.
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
- **Gates before any push:** root `npm test`, `npm test -w @quina/mac`, `npm run test:e2e` and `npm run test:e2e:ordering` (72 tests, about 4.5 min, not in CI). Rebase on main first, and deploy only from the latest main: `QUINA_REPERTOIRE=2026 npm run deploy` in apps/cloud, from a worktree with a real `npm ci` install and data cloned in. Then run the deploy-plan checks, add the row, and check CI.
- **Never run npm install or ci in a worktree whose node_modules are links.** It wrecked the shared install on 30 Nov.
- **Test environments:**
  - the local comandes is `npm run comandes:mock` (`--stripe` for real sandbox payments through the logged-in Stripe CLI, whose logins last about 2 h);
  - comandes staging's CORS allows http://localhost and 127.0.0.1 on ports 5173, 4173 and 8787.
- **The contract:** packages/comandes is quina's own client, pinned to comandes's contract (`npm run comandes:sync -- --commit <sha>`), at comandes 18b3e12 since 4 Dec (staging and production): `audience`, a pickup's `destination`, `fromPickup` and `order.handover_changed` (above). Before that, 6aebd48: line names with plurals (`lineName`, `otherPicks`; packages/comandes/line-name.ts), per-line `taken` (order-stage.ts `lineStage`: only the lines a member carries read «De camí»), price labels on the card entries («Des de la Quina N», set by the cloud's D403 PATCH; `expectedPriceLabel` at placing, `priceChanged` with `lines`), and the webhooks' `data.change`. Before that, 1cf646e (orders handed over in parts: lines' `readyAt` and `handedOver`; logic/line-progress.ts reads them). `lineName`, `otherPicks` and `data.change` are read as optional until production comandes runs 6aebd48 (packages/comandes/README.md). `Tables.map` and the snapshot's `venueMapVersion` are required, as in the contract: both comandes environments send them since 1 Dec.
