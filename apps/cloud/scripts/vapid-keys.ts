// A new VAPID key pair for the order pushes (D401), made once at deploy:
//   node scripts/vapid-keys.ts | npx wrangler secret put VAPID_PRIVATE_KEY
// The private key goes to stdout only, straight into the Worker's secret, never into a file or the terminal; the public
// key goes to stderr, for wrangler.jsonc's VAPID_PUBLIC_KEY. A new pair invalidates every phone's subscription (they
// were made with the old public key), so it's made once and kept.
import { generateVapidKeys } from '../src/ordering/push-crypto.ts';

const { publicKey, privateKey } = await generateVapidKeys();
process.stderr.write(`VAPID_PUBLIC_KEY (wrangler.jsonc vars): ${publicKey}\n`);
process.stdout.write(privateKey);
