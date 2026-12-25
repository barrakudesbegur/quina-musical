// Where the soak may send anything: comandes's staging, only its event «quina-prova», and this machine. An allow-list
// that every request goes through (`send`), so no option, menu link or redirect can take it anywhere else.
//
// On staging the phones are comandes's own customer web app (same origin, no key, no sign-in), as in comandes's load
// test. Never quina's client key: comandes sends the orders placed with it to quina's production cloud
// (`/hooks/comandes`), staging's too, and the soak must not reach production, not even through a webhook.

import { Line } from './line.ts';

export const STAGING_ORIGIN = 'https://comandes-staging.barrakudesbegur.org';
export const STAGING_EVENT_ID = 'evt_01m8nk9vsnp1qw05jqbhtzjhn6';
export const STAGING_EVENT_SLUG = 'quina-prova';
/** comandes's client for its own customer web app: what every staging order must say it came from. */
export const CUSTOMER_WEB_CLIENT_ID = 'cli_0000000000000000000000cweb';

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1']);
const STAGING_PATH = `/v1/events/${STAGING_EVENT_ID}`;

/** Why the soak won't call `value`, or null when it may. */
export function refusal(value: string | URL): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'not a URL';
  }
  if (url.username !== '' || url.password !== '') return 'no credentials in URLs';
  if (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)) return null;
  if (url.origin !== STAGING_ORIGIN) return `${url.origin} is neither comandes's staging nor this machine`;
  if (url.pathname === STAGING_PATH || url.pathname.startsWith(`${STAGING_PATH}/`)) return null;
  return `on staging only the event «${STAGING_EVENT_SLUG}»`;
}

/** Calls refused so far. The client library reads a throw as a lost connection, so main.ts looks here, and stops. */
export const refusals: string[] = [];

const OWN = new Line();

/** Every request of the soak, on `line` (a phone's own). A redirect is never followed: it could lead to another host. */
export async function send(input: string | URL, init: RequestInit = {}, line: Line = OWN): Promise<Response> {
  const why = refusal(input);
  if (why !== null) {
    refusals.push(`refused to call ${String(input)}: ${why}`);
    throw new TypeError(why);
  }
  return line.fetch(new URL(input), init);
}

/** What the customer web app's requests carry on staging, in place of the client library's `Comandes-Client`. */
export function asCustomerWeb(headers: Headers): Headers {
  headers.delete('Comandes-Client');
  headers.set('Origin', STAGING_ORIGIN);
  return headers;
}
