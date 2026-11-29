// The projector page on the relay (D348): its address, `/projector/?screen=N`, serves apps/stage's page (built at
// /stage/), and what a projector socket (role `drum`) hears of the show: only the events it draws, the state redacted
// (packages/protocol/projector.ts). Pure; tested in tests/relay-screens.test.ts.
import { isEvent, projectorEvent } from '@quina/protocol';

/** The page's address on the relay, and where its files are in the build. */
export const PROJECTOR_PATH = '/projector/';
const STAGE_PATH = '/stage/';

/**
 * The request path a projector page's URL is served from: `/projector/…` → `/stage/…` (the same page and its files),
 * with the query kept; null for any other path. `/projector` itself is answered with a redirect (`redirect`).
 */
export function projectorRewrite(url: string): { redirect: string } | { serve: string } | null {
  const [pathname = '', query = ''] = url.split(/\?(.*)/s);
  const search = query ? `?${query}` : '';
  if (pathname === '/projector') return { redirect: `${PROJECTOR_PATH}${search}` };
  if (!pathname.startsWith(PROJECTOR_PATH)) return null;
  return { serve: `${STAGE_PATH}${pathname.slice(PROJECTOR_PATH.length)}${search}` };
}

/**
 * What a projector socket hears of one message from the show page (`text` as it came): the same text, the redacted
 * one, or nothing.
 */
export function forProjector(message: unknown, text: string): string | null {
  if (!isEvent(message)) return null;
  if (message.type === 'relay.clients' || message.type === 'relay.plan' || message.type === 'relay.mode') return text;
  const event = projectorEvent(message);
  if (!event) return null;
  return event === message ? text : JSON.stringify(event);
}
