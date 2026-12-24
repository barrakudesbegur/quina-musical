// The mock comandes, from the command line (tools/comandes-mock/README.md):
//   node tools/comandes-mock/main.ts --port 8710 [--webhook-url <url> --webhook-secret <whsec_…>]
//     [--stripe [--stripe-publishable-key-file <file>] [--stripe-payment-method-configuration <pmc_…>]]
//     [--expire-after-sec <n>] [--design-dir <comandes/design>]
//     [--payment-provider stripe|redsys|redsys-bizum|none] [--card-form] [--saved-cards] [--saved-card-outcome paid|confirm|pending|refused|forgotten]
//     [--bizum-answer-sec <n>] [--bizum-ttl-sec <n>]
//     [--bizum-lapse-sec <n>] [--pay-later-sec <n>] [--pay-first never|always|<cents>] [--ask-cash-amount always|afterOrdering|never]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { signWebhook } from '../../packages/comandes/webhooks.ts';
import { isProviderFlag, isSavedCardOutcome, PROVIDER_FLAGS, SAVED_CARD_OUTCOMES, type BankTiming, type ProviderSetting } from './bank.ts';
import { defaultDesignDir } from './design.ts';
import type { EventChange } from './event.ts';
import { MOCK_CLIENT_KEY, MOCK_PROOF_KEY, MOCK_SECRET_KEY, SEED } from './seed.ts';
import { startMock } from './server.ts';
import { publishableKeyFrom, stripeCli, type StripeMode } from './stripe.ts';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '8710' },
    'webhook-url': { type: 'string' },
    'webhook-secret': { type: 'string' },
    stripe: { type: 'boolean', default: false },
    'stripe-publishable-key-file': { type: 'string' },
    'stripe-payment-method-configuration': { type: 'string' },
    'expire-after-sec': { type: 'string', default: '900' },
    'design-dir': { type: 'string' },
    'payment-provider': { type: 'string', default: 'stripe' },
    'saved-cards': { type: 'boolean', default: false },
    'saved-card-outcome': { type: 'string' },
    'card-form': { type: 'boolean', default: false },
    'pay-first': { type: 'string' },
    'ask-cash-amount': { type: 'string' },
    'bizum-answer-sec': { type: 'string' },
    'bizum-ttl-sec': { type: 'string' },
    'bizum-lapse-sec': { type: 'string' },
    'pay-later-sec': { type: 'string' },
  },
});

const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65_535) fail('--port: a port number');
const expireAfterSec = Number(values['expire-after-sec']);
if (!Number.isFinite(expireAfterSec) || expireAfterSec <= 0) fail('--expire-after-sec: seconds, more than 0');
const providerFlag = values['payment-provider'];
if (!isProviderFlag(providerFlag)) fail(`--payment-provider: one of ${Object.keys(PROVIDER_FLAGS).join(', ')}`);
const providerSet: ProviderSetting = PROVIDER_FLAGS[providerFlag];
if (values['saved-cards'] && providerSet.kind !== 'redsys') fail('--saved-cards goes with --payment-provider redsys or redsys-bizum');
/** Redsys keeps cards for later payments (`PublicEvent.redsys.savedCards`). */
if (values['card-form'] && providerSet.kind !== 'redsys') fail('--card-form goes with --payment-provider redsys or redsys-bizum');
/** With `--card-form`, the card is typed on the app's own page (`PublicEvent.redsys.cardForm`). */
const provider: ProviderSetting = providerSet.kind === 'redsys' ? { ...providerSet, savedCards: values['saved-cards'], cardForm: values['card-form'] } : providerSet;
const savedCardOutcome = values['saved-card-outcome'];
if (savedCardOutcome !== undefined && !isSavedCardOutcome(savedCardOutcome)) fail(`--saved-card-outcome: one of ${SAVED_CARD_OUTCOMES.join(', ')}`);
/** `--pay-first`: never, always, or the cents a customer may owe before an order to pay at the handover is held (default 5000, comandes's). */
function payFirstOf(text: string): NonNullable<EventChange['payFirst']> {
  if (text === 'never' || text === 'always') return { mode: text, aboveCents: 5000 };
  const aboveCents = Number(text);
  if (!Number.isInteger(aboveCents) || aboveCents < 1) fail('--pay-first: never, always, or the cents an order must be over');
  return { mode: 'above', aboveCents };
}
const payFirst = values['pay-first'] === undefined ? undefined : payFirstOf(values['pay-first']);
/** `--ask-cash-amount`: where a customer paying cash is asked which notes and coins (default `always`, comandes's). */
const askCash = values['ask-cash-amount'];
if (askCash !== undefined && askCash !== 'always' && askCash !== 'afterOrdering' && askCash !== 'never') fail('--ask-cash-amount: always, afterOrdering or never');
/** A timing flag in seconds (fractions allowed, for the e2e), as milliseconds; left out, comandes's. */
const seconds = (name: 'bizum-answer-sec' | 'bizum-ttl-sec' | 'bizum-lapse-sec' | 'pay-later-sec'): number | undefined => {
  const text = values[name];
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) fail(`--${name}: seconds, more than 0`);
  return value * 1000;
};
const timing: Partial<Record<keyof BankTiming, number>> = {};
for (const [flag, key] of [
  ['bizum-answer-sec', 'bizumAnswerMs'],
  ['bizum-ttl-sec', 'bizumTtlMs'],
  ['bizum-lapse-sec', 'bizumLapseMs'],
  ['pay-later-sec', 'payLaterMs'],
] as const) {
  const ms = seconds(flag);
  if (ms !== undefined) timing[key] = ms;
}
const webhookUrl = values['webhook-url'];
const webhookSecret = values['webhook-secret'];
if ((webhookUrl === undefined) !== (webhookSecret === undefined)) fail('--webhook-url and --webhook-secret go together');
if (webhookSecret !== undefined && !webhookSecret.startsWith('whsec_')) fail('--webhook-secret: whsec_ and base64');
const keyFile = values['stripe-publishable-key-file'];
if (keyFile !== undefined && !values.stripe) fail('--stripe-publishable-key-file goes with --stripe');
const configuration = values['stripe-payment-method-configuration'];
if (configuration !== undefined && !values.stripe) fail('--stripe-payment-method-configuration goes with --stripe');
if (configuration !== undefined && !/^pmc_[A-Za-z0-9]+$/u.test(configuration)) fail('--stripe-payment-method-configuration: a pmc_… id');
let stripe: StripeMode | null = null;
if (values.stripe) {
  const publishableKey = publishableKeyFrom(keyFile === undefined ? process.env['STRIPE_PUBLISHABLE_KEY'] ?? '' : fs.readFileSync(keyFile, 'utf8'));
  if (publishableKey === null) fail(`${keyFile ?? 'STRIPE_PUBLISHABLE_KEY'}: no test-mode publishable key (pk_test_…)`);
  stripe = {
    cli: stripeCli(),
    publishableKey,
    paymentMethodConfiguration: configuration ?? null,
    onLiveMode: (what) => {
      console.error(`Stripe: ${what}. The mock works in the sandbox only: stopping.`);
      process.exit(1);
    },
  };
}
const designDir = values['design-dir'] ?? defaultDesignDir();
const hasDesign = fs.existsSync(path.join(designDir, 'illustrations'));
if (!hasDesign) console.warn(`No illustrations at ${designDir}: the menu's images will be 404s (pass --design-dir).`);

const mock = await startMock({
  port,
  designDir: hasDesign ? designDir : null,
  payments: stripe ?? 'fake',
  expireAfterMs: expireAfterSec * 1000,
  provider,
  ...(savedCardOutcome === undefined ? {} : { savedCardOutcome }),
  ...(payFirst === undefined ? {} : { payFirst }),
  ...(askCash === undefined ? {} : { askCashAmount: askCash }),
  bank: timing,
  ...(webhookUrl === undefined || webhookSecret === undefined ? {} : { webhook: { url: webhookUrl, secret: webhookSecret, sign: signWebhook } }),
}).catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));

console.log(`comandes mock on ${mock.origin}/v1 (payments: ${stripe === null ? 'fake, pay with POST /_mock/orders/<id>/pay' : 'Stripe test mode, through the Stripe CLI'})`);
console.log(`  event      ${SEED.eventId}`);
console.log(`  client key ${MOCK_CLIENT_KEY}`);
console.log(`  secret key ${MOCK_SECRET_KEY} (may change the card entries)`);
console.log(`  proof key  ${MOCK_PROOF_KEY} (signs the customer proofs)`);
console.log(`  cards      normal ${SEED.cards.normal.entryId} · special ${SEED.cards.special.entryId}`);
console.log(`  provider   ${providerFlag} (switch: POST /_mock/payment-provider; Bizum by the last digit: 1 rejected, 2 unanswered, 3 no requests to pay, 4 Bizum's own confirmation, 9 no Bizum, else approved)`);
if (provider.kind === 'redsys' && provider.savedCards) {
  console.log(`  saved cards on: a card try with saveCard keeps ···1234 once paid; a payment with it answers ${savedCardOutcome ?? 'paid'} (switch: POST /_mock/saved-card-outcome; keep one: POST /_mock/customers/<id>/saved-card)`);
}
if (provider.kind === 'redsys' && provider.cardForm === true) {
  console.log('  card form on: a card typed on our page is paid, by its last digit: 1 refused, 2 pending then paid, 5 pending then failed, 6 pending then let go, 4 the bank’s check, else paid at once');
}
if (webhookUrl !== undefined) console.log(`  webhooks → ${webhookUrl}`);

const stop = (): void => {
  void mock.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
