# Ordering session handoff (quina's side of comandes)

Resume the ordering session from this file. The user's decisions are in docs/decision-log.md: D401, D403–D406, D428–D431, D440, D442 and D446–D450 (next free number: docs/HANDOFF.md, line 3). The spec is in [UX.md](UX.md), the components in [COMPONENTS.md](COMPONENTS.md), and the code map in [README.md](README.md). comandes's side is the repo ../comandes; its handover is `docs/ops/status.md` › "What quina needs from comandes".

## Now (30 Nov 2026, evening)

**Live:** quina main `ea05b2f6`, cloud version `8f189dc6` (deploy-plan.md has every row of the day). The whole player side of ordering is built:
- the corners «Info» (Premis | Horari) and «Barra»;
- Menú with stickers, live availability, shared stock («Queden N», «Esgotat») and the Combinat's quick picks;
- the product page and the cart bar;
- the Cistella: handover, name, pay now (Express Checkout and a card form, comandes's card-only `pmc_`) or at handover, the legal lines;
- Comandes and the Order page, live, with cancel and refund;
- «Avisa'm» Web Push through the cloud, with comandes's customer proof;
- the table link `/26/t/<id>`;
- the cloud's /ordering.json (from D1), the D403 card PATCHes, /hooks/comandes, /push/subscriptions, and Admin › Comandes.

**Players see «Barra» only while the current Game has a comandes link saved.**

**On 30 Nov evening the user saved a link with the wrong API address.** It pointed at production (`https://comandes.barrakudesbegur.org/v1`) with staging's client key and event, so Admin said «HTTP 401 … Unknown `Comandes-Client`». The fix is `https://comandes-staging.barrakudesbegur.org/v1`. Check /ordering.json: if `enabled` is true with the wrong `apiBase`, phones show a broken «Barra». Ask the user to fix it or switch it off.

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

The link's API host picks the environment (D449). D1 `quina-ordering` (EU) has migrations 0001–0003 applied.

## Next (the user's asks of 30 Nov, to build first)
1. **The product page's sticker swap:** «When i change a product options, the images should crossfade opacity quickly, not scale down and up animation.»
   - Replace `sticker-swap`'s scale with a quick opacity crossfade (StickerImage in packages/ui, ANIMATIONS.md › Ordering).
   - comandes's session was told to do the same in comandes's apps.
2. **Paying: let the player pick the method.** The user: «instead of showing the card form directly, we should let the user pick google pay, apple pay, card... by default we pick google pay and apple pay if apple device. and in the bottom we should use the standard pay with google pay button (or apple) (doesnt have to be exact, simply similar adapted to our style, search online) each method has its button».
   - The Cistella shows the methods as a choice: Google Pay, Apple Pay (on Apple devices), Card. The default is Apple Pay on an Apple device, else Google Pay, wherever the wallet is available.
   - The bottom button changes with the method: a «Pay with Google Pay» or Apple Pay–style button (look up both brands' button guidelines online, and adapt the look to quina's DS within them), or «Paga amb targeta» with the card form.
   - Stripe's Express Checkout Element can be told which wallet to show (`paymentMethods`, `paymentMethodOrder`). Check whether our own styled button may trigger the wallet sheet, or whether Stripe's element must be the button.
   - The code is G's `PayArea.svelte`, `pay/flow.svelte.ts` and `pay/stripe-options.ts`.
3. **Admin › Comandes's API field** becomes a choice of «Proves» or «Producció» (it filled in the URL; the 30 Nov mistake above). Use the hosts in `apps/cloud/src/ordering/link.ts` (`COMANDES_HOSTS`).
4. **More UI changes:** the user will try the UI and send them.

## Waiting on the user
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
- **The contract:** packages/comandes is quina's own client, pinned to comandes's contract (`npm run comandes:sync -- --commit <sha>`). comandes's latest additive changes after the pin (the give-away reasons) aren't mirrored yet.
