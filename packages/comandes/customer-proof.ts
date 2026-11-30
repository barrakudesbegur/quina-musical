/**
 * comandes's customer proofs (comandes 1c59a49, packages/contract/src/customer-proof.ts): how quina's cloud knows a
 * phone is the comandes customer it names, without ever seeing the phone's customer token (`ct_…`). comandes hands the
 * phone `customerProof` with every issued customer (`POST …/customers`, an order's `customer`, `GET …/customers/me`):
 *
 *   customerProof = base64url_nopad(HMAC-SHA256(proofKey, `${eventId}.${customerId}`))
 *
 * `proofKey` is quina's `cpr_…` key used as it is: the UTF-8 bytes of the whole string, prefix included. A proof never
 * expires and is good for that event and that customer only. WebCrypto only: it runs in the Worker, Node and browsers.
 */

const encoder = new TextEncoder();

/** A proof is 32 bytes of HMAC-SHA256: 43 base64url characters, no padding. */
export const CUSTOMER_PROOF_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

/** What a proof signs. */
const message = (eventId: string, customerId: string): Uint8Array<ArrayBuffer> => new Uint8Array(encoder.encode(`${eventId}.${customerId}`));

function hmacKey(proofKey: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new Uint8Array(encoder.encode(proofKey)), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

function toBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

/** A proof's 32 bytes, or null when it isn't one written the one way (43 characters, the last one's spare bits zero). */
function proofBytes(proof: string): Uint8Array<ArrayBuffer> | null {
  if (!CUSTOMER_PROOF_PATTERN.test(proof)) return null;
  const binary = atob(proof.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return toBase64url(bytes) === proof ? bytes : null;
}

/** The proof that `customerId` is a customer of `eventId`, signed with the `cpr_…` key. */
export async function customerProof(proofKey: string, eventId: string, customerId: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(proofKey, 'sign'), message(eventId, customerId));
  return toBase64url(new Uint8Array(mac));
}

/**
 * Whether `proof` proves that `customerId` is a customer of `eventId` for this key. WebCrypto's HMAC verify compares in
 * constant time; anything malformed is false.
 */
export async function verifyCustomerProof(proofKey: string, eventId: string, customerId: string, proof: string): Promise<boolean> {
  const signature = proofBytes(proof);
  if (signature === null) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(proofKey, 'verify'), signature, message(eventId, customerId));
}
