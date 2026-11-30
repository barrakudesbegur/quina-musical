# comandes mock

A local comandes (D401) for development, UI tests, the e2e and the final verify: the `/v1` operations quina uses, as
comandes's contract has them (packages/comandes's schemas validate what comes in, and its rules price the orders),
both streams, webhooks to quina's cloud, an optional Stripe test mode, and a control API for what members and
managers do. Node only (`node:http`), no packages beyond the repo's.

```sh
npm run comandes:mock -- --port 8710
node tools/comandes-mock/main.ts --port <p> [--webhook-url <url> --webhook-secret <whsec_…>] [--stripe]
  [--expire-after-sec <n>] [--design-dir <comandes/design>]
```

| Flag | |
|---|---|
| `--port` | Default 8710. It listens on localhost only. |
| `--webhook-url`, `--webhook-secret` | Send comandes's webhooks there, signed per Standard Webhooks with that `whsec_` secret (e.g. a local cloud's `http://localhost:8787/hooks/comandes`). |
| `--stripe` | Real Stripe **test-mode** PaymentIntents (below). Without it, payments are fake: the control API pays. |
| `--expire-after-sec` | How long an order paid now waits for its payment (default 900, comandes's 15 minutes). |
| `--design-dir` | comandes's `design` folder, whose `illustrations/` and `icons/` it serves (default: `../comandes/design` beside quina's main checkout). Missing: the images are 404s. |

It prints its keys and ids. The API is `http://localhost:<port>/v1`; the event id, the keys and the seeded ids are
in [seed.ts](seed.ts) (`SEED`, `MOCK_CLIENT_KEY`, `MOCK_SECRET_KEY`) and at `GET /_mock`.

- **Client key** (`Comandes-Client`): `cpk_qv1nam0ckc11entkey00000000000000`.
- **Secret key** (`Authorization: Bearer`): `csk_qv1nam0cksecretkey00000000000000`, scoped like quina's cloud's: it may
  change the prices, availability and sold-out options of the two card products' entries, and read every order.
- **CORS:** `http://localhost:*`, `http://127.0.0.1:*` and `https://quina.barrakudesbegur.org`, preflights cached a
  day (`Access-Control-Max-Age: 86400`).

## What's seeded

One open event, «Quina Musical 2026 (mock)», with a placeholder seller (no real NIF or address), the unpaid limits
(1 order, 30 €), and:

- **Begudes:** Aigua 1,50 €; Refresc 2 € (Coca-Cola, Coca-Cola Zero, Fanta taronja, Fanta llimona, Nestea, Aquarius).
- **Cerveses i vi:** Cervesa 2,50 € (Estrella Damm, Daura), Clara 2 €, Free Damm 2,50 €, Vi blanc 3 €.
- **Combinats:** Combinat 5 € (Alcohol: Gin, Rom, Vodka, Whisky; Amb què?: Coca-Cola, Tònica, Llimona, Taronja,
  Red Bull +1 €; Gin + Tònica has its own illustration; notes allowed), Xarrup 2 €.
- **Menjar:** Patates xips 1,50 €, Crispetes 1 €, Fruits secs 1 €, Olives 1,50 €, Tall de pizza 3 € (Pernil i formatge,
  Formatges; limited to 8), Entrepà 3 € (Formatge i pernil, Nutella). Olives and the sandwich have no 2025 price: theirs
  are placeholders.
- **Cartrons:** Cartró normal 15 €, Cartró especial 5 €, one variant each (`SEED.cards`).
- **Tables** (D406 ids): `k7m2q` 🌵, `3hx9d` 🎺, `p4w8n` 1, `z2c6f` 2, `m9t3r` 3, `8vbkj` 🌽, `a5e7g` Escenari 🎤,
  `h6y2s` 4, in the areas «Carpa» and «Zona descoberta».

Prices are 2025's; categories carry comandes's token icons and tones; entries their sticker illustrations.

## What it does

As comandes's spec and contract say: an order checks the event (open, not paused), the table, the lines (comandes's
rules: variant, options and their groups' min and max, sold-out options, notes), the stock across lines, the expected
total (`priceChanged`), and for paying at handover the unpaid limits. Stock is taken when the order is created and given
back when it's cancelled or expires. Numbers go 1–99 skipping the ones open orders hold (100 up when all are held).
Pay-now orders await their payment and expire. A customer cancels while it's awaiting payment or placed (what they
paid on the phone is refunded; an order also paid at the bar gets `cancelNeedsBar`). Idempotency keys replay, refuse
reuse with another body (`idempotencyKeyReused`) and in-flight duplicates (`idempotencyKeyInUse`); `If-Match` is
required to cancel. Every change appends to the event log: the streams send it (a reconnect with `Last-Event-ID` gets
what it missed, a connection that can't resume starts with a snapshot; a comment every 20 s), and so do the webhooks
(one at a time in seq order, the same `webhook-id` on every retry, retried after 1, 2, 5, 10 and 30 s).

## The control API

| Request | What |
|---|---|
| `GET /_mock` | The API URL, the event id, the keys, the payment mode, the seeded ids. |
| `GET /_mock/orders` | Every order, whole. |
| `POST /_mock/orders/<orderId>/ready` · `/unready` · `/taken` · `/handed-over` | A member's steps (taken: a ready delivery). |
| `POST /_mock/orders/<orderId>/cancel` · `/reject` `{ "reason"?: "…" }` | A member cancels, or the bar rejects (the reason is shown); paid phone payments are refunded. |
| `POST /_mock/orders/<orderId>/pay` | An order awaiting payment: the phone's payment succeeds (fake mode only). A placed or ready one: a member takes the rest in cash. |
| `POST /_mock/entries/<entryId>` `{ "availability"?, "soldOutOptionIds"? }` | A manager's menu change (`availability` as the PATCH takes it). |
| `POST /_mock/event` `{ "open"?, "paused"?, "message"? }` | Open or close the event; pause or resume customer ordering. |
| `POST /_mock/reset` | Back to the seed: the streams end (`event: done`) and reconnect to a snapshot. |
| `GET /_mock/webhooks` | The webhook deliveries: type, seq, attempts, status. |

## Stripe test mode

`--stripe` creates real PaymentIntents in Stripe's sandbox, in the shape comandes promises for the deferred-intent
flow: the order's amount, `eur`, `automatic_payment_methods[enabled]`, `capture_method: automatic_async`, no
`setup_future_usage`, the API pinned to `2026-10-28.endive`. They're cancelled when an order expires or is cancelled,
and refunded when a customer cancels a paid one. `GET /v1/events/<id>` hands out the matching publishable key (fake
mode: `pk_test_mock`, which Stripe.js can't use).

It takes test-mode keys only, from the environment, and refuses anything else; it never prints them:

```sh
export STRIPE_SECRET_KEY=sk_test_…        # or a restricted rk_test_…: the sandbox's Developers › API keys
export STRIPE_PUBLISHABLE_KEY=pk_test_…   # the same page
export STRIPE_WEBHOOK_SECRET=$(stripe listen --print-secret)
stripe listen --forward-to localhost:8710/stripe/webhook &
npm run comandes:mock -- --port 8710 --stripe
```

Stripe CLI 1.55 keeps its own keys out of `stripe config --list`, so take them from the sandbox's dashboard. Never put
them in a file in the repo. `stripe listen` forwards `payment_intent.succeeded` (the order is placed, with its
number), `.payment_failed` (the payment keeps its failure reason; the customer may try again) and `.canceled`; the
mock checks each `Stripe-Signature` against `STRIPE_WEBHOOK_SECRET`. In Stripe mode `POST /_mock/orders/<id>/pay` can't
pay for the phone: confirm with a test card (4242 4242 4242 4242) in the player, or `stripe payment_intents confirm
<pi_…> --payment-method pm_card_visa`.

## Tests

`npm run test:ordering` runs them with packages/comandes's client against a mock on a free port
([mock.test.ts](mock.test.ts)), a local webhook receiver that verifies each signature with packages/comandes/webhooks.ts
([hooks.test.ts](hooks.test.ts)), and a fake Stripe API.
