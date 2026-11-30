// Whether this Game orders from the bar, and from which comandes event (D401, D404): the cloud's public
// `GET /ordering.json` (@quina/protocol ordering-config.ts), read when the app opens and again when it comes back to
// the foreground, at most once a minute, with the last copy kept on the phone so an app opened offline still shows
// the bar corner. Development has no cloud: the review hint `&comandes=<the mock's /v1 URL>` builds the same config
// from tools/comandes-mock's `GET /_mock` (development and demos only; apps/player/README.md).
// Pure, and free of packages/comandes (whose zod schemas load only once ordering is on: shell.svelte.ts).
import { readOrderingConfig, type OrderingConfig, type OrderingOn } from '../../../../packages/protocol/ordering-config.ts';

/** The review hint's name: `&comandes=http://localhost:8750/v1`. */
export const COMANDES_HINT = 'comandes';

/** How often the config is asked for again at most (a return to the foreground asks, the minute caps it). */
export const CONFIG_MIN_GAP_MS = 60_000;

/** The mock's API from the hint, or null without one (or with anything but an http(s) URL ending in /v1). */
export function comandesHint(search: string): string | null {
  const value = new URLSearchParams(search).get(COMANDES_HINT);
  if (value === null) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const path = url.pathname.replace(/\/+$/u, '');
  return path.endsWith('/v1') ? `${url.origin}${path}` : null;
}

/** The mock's control endpoint for its API: `http://localhost:8750/v1` → `http://localhost:8750/_mock`. */
export function mockControlUrl(apiBase: string): string {
  return `${apiBase.replace(/\/v1$/u, '')}/_mock`;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One field down a path of records, or undefined. */
function at(value: unknown, ...path: readonly string[]): unknown {
  let here = value;
  for (const key of path) {
    if (!isRecord(here)) return undefined;
    here = here[key];
  }
  return here;
}

/**
 * The config the mock stands for, from its `GET /_mock` (its API, event, client key and the two seeded card entries),
 * checked by the same reader as the cloud's; no push (the mock has no cloud to send it). Null for anything else.
 */
export function configFromMock(json: unknown): OrderingOn | null {
  const config = readOrderingConfig({
    enabled: true,
    apiBase: at(json, 'apiUrl'),
    clientKey: at(json, 'clientKey'),
    eventId: at(json, 'eventId'),
    cardEntries: {
      normal: at(json, 'seed', 'cards', 'normal', 'entryId'),
      especial: at(json, 'seed', 'cards', 'special', 'entryId'),
    },
    push: null,
  });
  return config?.enabled === true ? config : null;
}

/** Whether to ask for the config again: never asked, or the last ask is at least `minGapMs` old. */
export function configDue(lastAskMs: number | null, nowMs: number, minGapMs = CONFIG_MIN_GAP_MS): boolean {
  return lastAskMs === null || nowMs - lastAskMs >= minGapMs;
}

/**
 * The config to use after an ask: the answer when there is one (`enabled: false` included), else the last copy (a
 * phone offline keeps ordering from its last good answer, as the cart and the orders are kept).
 */
export function nextConfig(answer: OrderingConfig | null, kept: OrderingConfig | null): OrderingConfig | null {
  return answer ?? kept;
}

/** The comandes event a config names, as one key (the cart, the token and the streams follow it). */
export function eventKey(config: OrderingConfig | null): string | null {
  return config?.enabled === true ? `${config.apiBase} ${config.eventId}` : null;
}

/** The kept copy, read back from its JSON (anything unreadable: none). */
export function readKeptConfig(raw: string | null): OrderingConfig | null {
  if (raw === null) return null;
  try {
    return readOrderingConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}
