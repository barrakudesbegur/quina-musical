// A copy of this phone's customer tokens (`ct_…`, one per comandes event: D401) in a first-party cookie, for the same
// reason and in the same way as the cards' copy (logic/card-cookie.ts): an app added to an iPhone's Home Screen starts
// with empty storage but a copy of the browser's cookies, so the token, the only way back to the player's orders,
// comes back from here when localStorage holds none. It lives on the app's home path (`/26/`) with SameSite=Strict
// (and Secure on https), so it rides only on the player's own page loads, which quina's Worker serves without reading
// any cookie; the token itself is only ever sent to comandes (packages/comandes's Authorization header), never to
// quina's cloud (push subscriptions name the customer's id and its proof, not the token). The customer's proof rides
// along, so a Home Screen app can subscribe to pushes before it has asked comandes anything. Pure: the cookie string
// in and out.
import { isCustomerToken, type CustomerToken } from '../../../../packages/comandes/index.ts';
import { keptProof } from './persist.ts';
import type { CookieScope } from '../../logic/card-cookie.ts';

export const TOKEN_COOKIE = 'quina_ct';
const FORMAT = '1';
/** As long as a browser keeps a cookie (400 days); only the latest events are kept anyway. */
const MAX_AGE_S = 400 * 24 * 3600;
/** The «Assaig» and the night (D404), and one more. */
export const MAX_TOKEN_EVENTS = 3;

/** A customer at one comandes event, as this phone keeps it. */
export interface SavedCustomer {
  readonly eventId: string;
  readonly token: CustomerToken;
  /** comandes's id for the customer (a push subscription names it); null until an order or comandes has said it. */
  readonly customerId: string | null;
  /** comandes's proof of that id for quina's cloud (persist.ts's KeptCustomer); null until comandes has given it. */
  readonly customerProof: string | null;
}

// `1~evt_x.ct_y.cus_z.proof~…` (a part without the proof, from before proofs, reads with none): each part URI-encoded with its dots and tildes too, so the separators stay unambiguous.
const encodePart = (text: string): string => encodeURIComponent(text).replaceAll('.', '%2E').replaceAll('~', '%7E');

function decodePart(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** The cookie's value: the newest customers first, at most MAX_TOKEN_EVENTS. */
export function tokenCookieValue(customers: readonly SavedCustomer[]): string {
  const parts = customers
    .slice(0, MAX_TOKEN_EVENTS)
    .map((c) => [c.eventId, c.token, c.customerId ?? '', c.customerProof ?? ''].map(encodePart).join('.'));
  return [FORMAT, ...parts].join('~');
}

const attributes = ({ path, secure }: CookieScope): string => `Path=${path}; SameSite=Strict${secure ? '; Secure' : ''}`;

/** The `document.cookie` assignment that keeps these customers (none: it forgets the cookie). */
export function tokenCookieWrite(customers: readonly SavedCustomer[], scope: CookieScope): string {
  if (customers.length === 0) return `${TOKEN_COOKIE}=; Max-Age=0; ${attributes(scope)}`;
  return `${TOKEN_COOKIE}=${tokenCookieValue(customers)}; Max-Age=${String(MAX_AGE_S)}; ${attributes(scope)}`;
}

/** The customers kept in `document.cookie` (all the page's cookies), newest first; bad parts are skipped. */
export function readTokenCookie(cookies: string): SavedCustomer[] {
  const pair = cookies
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${TOKEN_COOKIE}=`));
  if (pair === undefined) return [];
  const [format, ...parts] = pair.slice(TOKEN_COOKIE.length + 1).split('~');
  if (format !== FORMAT) return [];
  const out: SavedCustomer[] = [];
  for (const part of parts) {
    const [eventId, token, customerId, customerProof] = part.split('.').map(decodePart);
    if (eventId === undefined || eventId === null || eventId === '' || token === undefined || token === null || !isCustomerToken(token)) continue;
    if (out.some((c) => c.eventId === eventId)) continue;
    const id = customerId === undefined || customerId === null || customerId === '' ? null : customerId;
    out.push({ eventId, token, customerId: id, customerProof: keptProof(id, customerProof) });
    if (out.length >= MAX_TOKEN_EVENTS) break;
  }
  return out;
}

/** `customer` first, then the others (another event's), at most MAX_TOKEN_EVENTS. */
export function withCustomer(customers: readonly SavedCustomer[], customer: SavedCustomer): SavedCustomer[] {
  return [customer, ...customers.filter((c) => c.eventId !== customer.eventId)].slice(0, MAX_TOKEN_EVENTS);
}
