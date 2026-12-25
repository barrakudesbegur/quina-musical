// The DNS of the show laptop's https addresses (D684, @quina/protocol lan-address.ts): /api/lan-dns, for the laptop's
// service token alone. It can do two things and nothing else in the zone:
//   PUT { address }    the name of a private address says that address. Made once, the first time a laptop is there,
//                      and never changed, so every cache may keep it for a day.
//   PUT { challenge }  Let's Encrypt's proof that the names are ours (`_acme-challenge`), beside another laptop's;
//                      DELETE { challenge } takes that one away. The laptop asks for its own certificate with it (apps/mac/supervisor/
//                      lan-https.ts), so no private key ever comes here.
// GET says whether it is set up: without the secret LAN_DNS_TOKEN (a Cloudflare API token of this zone alone, Zone › DNS ›
// Edit and Zone › Zone › Read) nothing here works and the laptop goes on with http.
import { LAN_DOMAIN, LAN_ZONE, isPrivateIPv4, lanName } from '@quina/protocol';

export interface LanDnsEnv {
  LAN_DNS_TOKEN?: string;
}

/** The longest Cloudflare lets a record be kept without its proxy, and the shortest. */
const NAME_TTL = 86_400;
const CHALLENGE_TTL = 60;
/** Every network a laptop has ever been on makes one; the zone has other uses for its records. */
export const MAX_NAMES = 60;
/** A proof is done with in a minute or two: one this old was left by a laptop that went away. */
const LEFT_BEHIND_MS = 3600_000;
const CHALLENGE = `_acme-challenge.${LAN_DOMAIN}`;
/** A SHA-256 in base64url (RFC 8555 § 8.4). */
const CHALLENGE_VALUE = /^[A-Za-z0-9_-]{43}$/;

interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  created_on?: string;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function lanDns(request: Request, env: LanDnsEnv, fetcher: typeof fetch = fetch): Promise<Response> {
  const token = env.LAN_DNS_TOKEN;
  if (request.method === 'GET') return json(200, { ready: Boolean(token) });
  if (!token) return json(503, { ok: false, error: 'not set up' });

  const api = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const res = await fetcher(`https://api.cloudflare.com/client/v4${path}`, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const answer = (await res.json().catch(() => null)) as { success?: boolean; result?: T; errors?: { code?: number }[] } | null;
    // Cloudflare's code says what's wrong; its words might quote the request.
    if (!res.ok || !answer?.success) throw new Error(`Cloudflare DNS ${method}: ${String(res.status)} (${String(answer?.errors?.[0]?.code ?? 'no code')})`);
    return answer.result as T;
  };
  const records = async (): Promise<string> => {
    const zone = (await api<{ id: string }[]>('GET', `/zones?name=${LAN_ZONE}`))[0];
    if (!zone) throw new Error(`Cloudflare DNS: the token can't see ${LAN_ZONE}`);
    return `/zones/${zone.id}/dns_records`;
  };
  /** The proofs that `gone` picks go; both laptops may be asking at once, each with its own. */
  const clearChallenges = async (at: string, gone: (r: DnsRecord) => boolean): Promise<void> => {
    // Its name is read again here: were the filter ever ignored, the answer would be every TXT record of the zone.
    const ours = (await api<DnsRecord[]>('GET', `${at}?type=TXT&name.exact=${CHALLENGE}`)).filter((r) => r.type === 'TXT' && r.name === CHALLENGE && gone(r));
    for (const old of ours) await api('DELETE', `${at}/${old.id}`);
  };

  const asked = (await request.json().catch(() => null)) as { address?: unknown; challenge?: unknown } | null;
  if (typeof asked?.challenge === 'string' && CHALLENGE_VALUE.test(asked.challenge)) {
    const at = await records();
    const content = `"${asked.challenge}"`;
    const own = (r: DnsRecord) => r.content === content || r.content === asked.challenge;
    if (request.method === 'DELETE') {
      await clearChallenges(at, own);
      return json(200, { ok: true });
    }
    await clearChallenges(at, (r) => own(r) || Date.now() - Date.parse(r.created_on ?? '') > LEFT_BEHIND_MS);
    await api('POST', at, { type: 'TXT', name: CHALLENGE, content, ttl: CHALLENGE_TTL, comment: 'quina: a laptop asks for its certificate' });
    return json(200, { ok: true });
  }
  if (request.method === 'PUT' && typeof asked?.address === 'string' && isPrivateIPv4(asked.address)) {
    const { address } = asked;
    const name = lanName(address);
    const at = await records();
    const all = (await api<DnsRecord[]>('GET', `${at}?type=A&name.endswith=.${LAN_DOMAIN}&per_page=100`)).filter((r) => r.name.endsWith(`.${LAN_DOMAIN}`));
    if (all.some((r) => r.name === name && r.content === address)) return json(200, { ok: true, name });
    if (all.length >= MAX_NAMES) return json(409, { ok: false, error: `${String(all.length)} names already: delete old ones in the zone` });
    await api('POST', at, { type: 'A', name, content: address, ttl: NAME_TTL, proxied: false, comment: 'quina: a show laptop on a hotspot' });
    return json(201, { ok: true, name });
  }
  return json(400, { ok: false, error: 'send { "address": "a private IPv4" } or { "challenge": "…" }' });
}
