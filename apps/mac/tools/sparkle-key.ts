// Sparkle's EdDSA key pair (D379): the release workflow checks that the private key it signs the appcast with
// (SPARKLE_EDDSA_PRIVATE_KEY, read on stdin, never written anywhere) is the pair of the public key every app carries
// (apps/mac/Resources/sparkle-public-key.txt, Info.plist SUPublicEDKey), so a release never publishes an update the
// apps already out there would refuse.
//   printf '%s' "$SPARKLE_EDDSA_PRIVATE_KEY" | node apps/mac/tools/sparkle-key.ts --check apps/mac/Resources/sparkle-public-key.txt
// The private key is what `generate_keys -x` exports: its 32-byte Ed25519 seed, base64. Node's own modules only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { readSparkleKey } from './bundle.ts';

/** PKCS#8's DER header for an Ed25519 private key, before its 32-byte seed. */
const ED25519_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');

/** The public key (base64, as SUPublicEDKey has it) of a private key as `generate_keys -x` exports it. */
export function publicKeyOf(privateKey: string): string {
  const seed = Buffer.from(privateKey.trim(), 'base64');
  if (seed.length !== 32) throw new Error(`the private key is ${seed.length} bytes, not the 32-byte seed generate_keys -x exports`);
  const key = crypto.createPrivateKey({ key: Buffer.concat([ED25519_PKCS8, seed]), format: 'der', type: 'pkcs8' });
  const x = crypto.createPublicKey(key).export({ format: 'jwk' }).x;
  if (!x) throw new Error('no public key');
  return Buffer.from(x, 'base64url').toString('base64');
}

function main(args: string[]): void {
  const file = args[0] === '--check' ? args[1] : undefined;
  if (!file || args.length !== 2) throw new Error('usage: sparkle-key.ts --check <public key file> (the private key on stdin)');
  const expected = readSparkleKey(file);
  const got = publicKeyOf(fs.readFileSync(0, 'utf8'));
  if (got !== expected) throw new Error(`the private key's public half is ${got}, not ${file}'s ${expected}: the apps would refuse this update`);
  console.log(`sparkle-key: the private key is the pair of ${file}`);
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`sparkle-key: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
