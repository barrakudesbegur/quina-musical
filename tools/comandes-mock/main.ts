// The mock comandes, from the command line (tools/comandes-mock/README.md):
//   node tools/comandes-mock/main.ts --port 8710 [--webhook-url <url> --webhook-secret <whsec_…>] [--stripe]
//     [--expire-after-sec <n>] [--design-dir <comandes/design>]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { signWebhook } from '../../packages/comandes/webhooks.ts';
import { defaultDesignDir } from './design.ts';
import { MOCK_CLIENT_KEY, MOCK_SECRET_KEY, SEED } from './seed.ts';
import { startMock } from './server.ts';
import { stripeKeysFrom } from './stripe.ts';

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
    'expire-after-sec': { type: 'string', default: '900' },
    'design-dir': { type: 'string' },
  },
});

const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65_535) fail('--port: a port number');
const expireAfterSec = Number(values['expire-after-sec']);
if (!Number.isFinite(expireAfterSec) || expireAfterSec <= 0) fail('--expire-after-sec: seconds, more than 0');
const webhookUrl = values['webhook-url'];
const webhookSecret = values['webhook-secret'];
if ((webhookUrl === undefined) !== (webhookSecret === undefined)) fail('--webhook-url and --webhook-secret go together');
if (webhookSecret !== undefined && !webhookSecret.startsWith('whsec_')) fail('--webhook-secret: whsec_ and base64');
const keys = values.stripe ? stripeKeysFrom(process.env) : 'fake';
if (typeof keys === 'string' && keys !== 'fake') fail(keys);
const designDir = values['design-dir'] ?? defaultDesignDir();
const hasDesign = fs.existsSync(path.join(designDir, 'illustrations'));
if (!hasDesign) console.warn(`No illustrations at ${designDir}: the menu's images will be 404s (pass --design-dir).`);

const mock = await startMock({
  port,
  designDir: hasDesign ? designDir : null,
  payments: keys,
  expireAfterMs: expireAfterSec * 1000,
  ...(webhookUrl === undefined || webhookSecret === undefined ? {} : { webhook: { url: webhookUrl, secret: webhookSecret, sign: signWebhook } }),
});

console.log(`comandes mock on ${mock.origin}/v1 (payments: ${keys === 'fake' ? 'fake, pay with POST /_mock/orders/<id>/pay' : 'Stripe test mode'})`);
console.log(`  event      ${SEED.eventId}`);
console.log(`  client key ${MOCK_CLIENT_KEY}`);
console.log(`  secret key ${MOCK_SECRET_KEY} (may change the card entries)`);
console.log(`  cards      normal ${SEED.cards.normal.entryId} · special ${SEED.cards.special.entryId}`);
if (webhookUrl !== undefined) console.log(`  webhooks → ${webhookUrl}`);

const stop = (): void => {
  void mock.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
