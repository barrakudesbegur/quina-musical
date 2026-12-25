// A certificate from Let's Encrypt (ACME, RFC 8555) for names proved by DNS (dns-01, RFC 8555 § 8.4): just what the
// laptop's https address needs (lan-https.ts), on node:crypto alone. The certificate's key and the account's are made
// here for this one order. The key leaves this function only in what it returns, never in a request or an error.
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

export const LETS_ENCRYPT = 'https://acme-v02.api.letsencrypt.org/directory';

export interface CertificateOrder {
  directory?: string;
  names: string[];
  /** The `_acme-challenge` TXT record set to `value`, and out in the world, when it resolves. */
  prove: (value: string) => Promise<void>;
  /** From here on a certificate may have been given, whatever happens to it: it counts towards the week's. */
  issuing?: () => void;
  sleep?: (ms: number) => Promise<void>;
  fetcher?: typeof fetch;
}

const POLL_MS = 3000;
const POLLS = 40;
const ANSWER_MS = 20_000;
/** Every ACME request says what sends it (RFC 8555 § 6.1). */
const AGENT = { 'user-agent': 'quina-musical/1 (acme)' };

const b64 = (data: Buffer | string): string => Buffer.from(data).toString('base64url');
const sha256 = (data: string): Buffer => createHash('sha256').update(data).digest();
const newKey = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });

// ---- the certificate request (PKCS #10, RFC 2986): the key and the names, nothing else about us ----
const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 0xff];
  return Buffer.concat([Buffer.from([tag, ...size]), body]);
};
const hex = (s: string): Buffer => Buffer.from(s, 'hex');
const SEQUENCE = 0x30;
const SET = 0x31;
const OID = 0x06;
const EXTENSION_REQUEST = hex('2a864886f70d01090e');
const SUBJECT_ALT_NAME = hex('551d11');
const ECDSA_WITH_SHA256 = hex('2a8648ce3d040302');

export function certificateRequest(names: readonly string[], key: { publicKey: KeyObject; privateKey: KeyObject }): Buffer {
  const san = der(SEQUENCE, ...names.map((name) => der(0x82, Buffer.from(name, 'ascii'))));
  const extensions = der(SEQUENCE, der(SEQUENCE, der(OID, SUBJECT_ALT_NAME), der(0x04, san)));
  const info = der(SEQUENCE, der(0x02, hex('00')), der(SEQUENCE), key.publicKey.export({ type: 'spki', format: 'der' }), der(0xa0, der(SEQUENCE, der(OID, EXTENSION_REQUEST), der(SET, extensions))));
  return der(SEQUENCE, info, der(SEQUENCE, der(OID, ECDSA_WITH_SHA256)), der(0x03, hex('00'), sign('sha256', info, key.privateKey)));
}

interface Answer {
  status: number;
  location: string | null;
  text: string;
  body: Record<string, unknown>;
}

/** The private key and the certificate's chain, as one PEM (relay/secure.ts's tls.pem). Throws with why not. */
export async function orderCertificate({ directory = LETS_ENCRYPT, names, prove, issuing, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), fetcher = fetch }: CertificateOrder): Promise<string> {
  const account = newKey();
  const { crv, kty, x, y } = account.publicKey.export({ format: 'jwk' });
  const jwk = { crv, kty, x, y };
  const found = await fetcher(directory, { headers: AGENT, signal: AbortSignal.timeout(ANSWER_MS) });
  if (!found.ok) throw new Error(`Let's Encrypt: ${found.status}`);
  const urls = (await found.json()) as { newNonce: string; newAccount: string; newOrder: string };
  let kid: string | null = null;
  let nonce: string | null = null;

  /** One signed request; without a payload it only reads (POST-as-GET). A nonce gone stale is simply asked for again. */
  const ask = async (url: string, payload?: object): Promise<Answer> => {
    for (let tries = 1; ; tries++) {
      nonce ??= (await fetcher(urls.newNonce, { method: 'HEAD', headers: AGENT, signal: AbortSignal.timeout(ANSWER_MS) })).headers.get('replay-nonce');
      const head = b64(JSON.stringify({ alg: 'ES256', nonce, url, ...(kid ? { kid } : { jwk }) }));
      const body = payload ? b64(JSON.stringify(payload)) : '';
      const signature = b64(sign('sha256', Buffer.from(`${head}.${body}`), { key: account.privateKey, dsaEncoding: 'ieee-p1363' }));
      const res = await fetcher(url, { method: 'POST', headers: { ...AGENT, 'content-type': 'application/jose+json' }, body: JSON.stringify({ protected: head, payload: body, signature }), signal: AbortSignal.timeout(ANSWER_MS) });
      nonce = res.headers.get('replay-nonce');
      const text = await res.text();
      const json = res.headers.get('content-type')?.includes('json') ? (JSON.parse(text) as Record<string, unknown>) : {};
      if (res.ok) return { status: res.status, location: res.headers.get('location'), text, body: json };
      if (json.type === 'urn:ietf:params:acme:error:badNonce' && tries < 5) continue;
      throw new Error(`Let's Encrypt: ${String(json.type ?? res.status).replace('urn:ietf:params:acme:error:', '')}: ${String(json.detail ?? '').slice(0, 200)}`);
    }
  };
  /** Reads `url` until its status is one of `until`. */
  const settled = async (url: string, until: readonly string[]): Promise<Record<string, unknown>> => {
    for (let n = 0; n < POLLS; n++) {
      const { body } = await ask(url);
      if (until.includes(String(body.status))) return body;
      if (body.status === 'invalid') {
        const why = [body, ...((body.challenges as Record<string, unknown>[] | undefined) ?? [])].map((c) => (c.error as { detail?: string } | undefined)?.detail).find(Boolean);
        throw new Error(`Let's Encrypt refused: ${String(why ?? 'no reason given').slice(0, 200)}`);
      }
      await sleep(POLL_MS);
    }
    throw new Error('Let\'s Encrypt never finished');
  };

  kid = (await ask(urls.newAccount, { termsOfServiceAgreed: true })).location;
  const order = await ask(urls.newOrder, { identifiers: names.map((value) => ({ type: 'dns', value })) });
  const { authorizations, finalize } = order.body as { authorizations: string[]; finalize: string };
  for (const url of authorizations) {
    const { body } = await ask(url);
    if (body.status === 'valid') continue;
    const challenge = (body.challenges as { type: string; url: string; token: string }[]).find((c) => c.type === 'dns-01');
    if (!challenge) throw new Error('Let\'s Encrypt offers no proof by DNS');
    await prove(b64(sha256(`${challenge.token}.${b64(sha256(JSON.stringify(jwk)))}`)));
    await ask(challenge.url, {});
    await settled(url, ['valid']);
  }
  const key = newKey();
  issuing?.();
  await ask(finalize, { csr: b64(certificateRequest(names, key)) });
  const { certificate } = await settled(order.location as string, ['valid']);
  const chain = (await ask(certificate as string)).text;
  return `${key.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string}${chain}`;
}
