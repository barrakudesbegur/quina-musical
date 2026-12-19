// A Game's link to comandes (D404): which comandes event its phones order from and its card entries are set in. The
// rehearsal's Game points at comandes's «Assaig» event, the night's at the Quina's; the tech sets it in Admin's «Comandes»
// panel. The secret key (`csk_…`) is never part of it: it is the Worker's secret of the link's comandes environment
// (secrets.ts), which its apiBase's host names (environmentOf), one for both events of an environment (comandes's scopes
// name catalog products, not a single event's entries). Pure: the shape, its check (zod) and where it is kept.
//
// Per Game, the simplest way that stays faithful to D404: the GameRoom keeps one row per Game (`link:<gameId>`), and the
// tech sets the current Game's. Games start on the show laptop (a rehearsal, a `?fresh=1` show: a new id like
// `g-2026-12-22-…`), so the cloud first hears of one when the laptop says hello with it or uploads its journal: that
// Game then starts with a copy of the Game the cloud was on, until the tech changes it (one row written per new Game).
// Admin's manual resume of an older Game brings its own link back. A link saved before any Game (`link:`) is what the
// first Game starts with.
import * as z from 'zod';
import type { CardEntryType } from '@quina/protocol';
import type { ClientKey } from '../../../../packages/comandes/index.ts';
import { COMANDES_ENVIRONMENTS, type ComandesEnvironment } from './secrets.ts';

/**
 * Where comandes may be, since the PATCH carries the secret key there: https on port 443 at exactly comandes's two
 * hosts, one per environment (never any other name under the domain, nor a trailing dot, credentials, a query or a
 * fragment), or, only where ORDERING_DEV_HOSTS is `true` (`wrangler dev`, the tests; never in wrangler.jsonc), plain http
 * on this machine, where the local mock runs (tools/comandes-mock). Checked when a link is saved (the GameRoom, with
 * its env's rule) and again before each PATCH (comandes.ts patchCardEntry), so a stored link can never send the key
 * anywhere else; the PATCH never follows a redirect either.
 */
export const COMANDES_HOSTS = {
  production: 'comandes.barrakudesbegur.org',
  staging: 'comandes-staging.barrakudesbegur.org',
} as const satisfies Record<ComandesEnvironment, string>;

/** comandes's API base in each environment (comandes's README › Servers): what Admin saves for «Proves» and «Producció». */
export const COMANDES_API_BASES = {
  production: `https://${COMANDES_HOSTS.production}/v1`,
  staging: `https://${COMANDES_HOSTS.staging}/v1`,
} as const satisfies Record<ComandesEnvironment, string>;
/**
 * quina's publishable client key (`cpk_…`) in each comandes environment, from comandes's handoffs: public (every phone
 * sends it), one per environment for every event, so Admin never asks for it.
 */
export const COMANDES_CLIENT_KEYS = {
  production: 'cpk_3k5hzg3ezbt9y0a9zwax23cjrgr7nkpz',
  staging: 'cpk_yhr7m60fvg1d033pv0amrcbrkaneq2ck',
} as const satisfies Record<ComandesEnvironment, string>;
const ENVIRONMENT_OF_HOST: ReadonlyMap<string, ComandesEnvironment> = new Map(COMANDES_ENVIRONMENTS.map((environment) => [COMANDES_HOSTS[environment], environment]));
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1']);

/** Whether this env takes comandes on this machine (ORDERING_DEV_HOSTS: `true` in `wrangler dev` and the tests only). */
export const devHostsOf = (env: { ORDERING_DEV_HOSTS?: string }): boolean => env.ORDERING_DEV_HOSTS === 'true';

/** Why a comandes API base can't be used, or null. `devHosts`: plain http on localhost and 127.0.0.1 is taken too. */
export function apiBaseProblem(value: string, devHosts: boolean): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'not a URL';
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') return 'no user, password, query or fragment';
  // URL lowercases the host and drops a default port (https://…:443 has port '').
  if (url.protocol === 'https:' && url.port === '' && ENVIRONMENT_OF_HOST.has(url.hostname)) return null;
  if (devHosts && url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)) return null;
  const hosts = [...ENVIRONMENT_OF_HOST.keys()].join(' or ');
  return devHosts ? `https on ${hosts} only (or http on localhost)` : `https on ${hosts} only`;
}

/**
 * Which comandes environment an API base is (its host: exactly comandes's production or staging one), or null when this
 * cloud can't use it (apiBaseProblem). The local mock (http on localhost, only where `devHosts`) is staging: its keys
 * are staging's names in .dev.vars.
 */
export function environmentOf(apiBase: string, devHosts: boolean): ComandesEnvironment | null {
  if (apiBaseProblem(apiBase, devHosts) !== null) return null;
  const { hostname } = new URL(apiBase);
  return ENVIRONMENT_OF_HOST.get(hostname) ?? (LOCAL_HOSTS.has(hostname) ? 'staging' : null);
}

/** comandes's API base, trimmed, without a trailing slash: `https://comandes.barrakudesbegur.org/v1`. */
export const ApiBase = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .transform((value) => value.replace(/\/+$/, ''))
  .superRefine((value, ctx) => {
    // Any host some cloud takes: the GameRoom checks a saved link against its own env's rule (devHostsOf).
    const problem = apiBaseProblem(value, true);
    if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
  });

/**
 * comandes's ids and keys, as its contract checks them (barrakudesbegur/comandes 044296d, @comandes/domain ids.ts
 * `idPattern` and `tokenPattern`): an id is its prefix and a ULID in lowercase Crockford base32 (26 characters, no i, l,
 * o or u), a key its prefix and 32 of those characters. Checked here so a typo in Admin is caught when it's saved, not
 * at the night's first round.
 */
const CROCKFORD = '[0-9a-hjkmnp-tv-z]';
const prefixed = (prefix: string) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^${prefix}_[0-7]${CROCKFORD}{25}$`, 'u'), `a comandes ${prefix}_ id: ${prefix}_ and 26 lowercase letters and digits`);

/** The client key: `cpk_…` (api.md › Authentication), sent by every phone as `Comandes-Client`. */
const ClientKey = z
  .string()
  .trim()
  .regex(new RegExp(`^cpk_${CROCKFORD}{32}$`, 'u'), 'the client key: cpk_ and 32 lowercase letters and digits (never the secret csk_ key)')
  .transform((key): ClientKey => `cpk_${key.slice('cpk_'.length)}`);

/** comandes's menu entry for each card type (CARD_ENTRY_TYPES): «Cartró normal», «Cartró especial». */
const CardEntriesSchema = z.strictObject({ normal: prefixed('ent'), especial: prefixed('ent') }) satisfies z.ZodType<Record<CardEntryType, string>>;

/** A Game's link, as Admin sends it (PUT /api/ordering/link) and the GameRoom keeps it. */
export const OrderingLinkSchema = z.strictObject({
  /** The switch: off, phones show no bar corner and the card entries aren't touched. */
  enabled: z.boolean(),
  apiBase: ApiBase,
  clientKey: ClientKey,
  eventId: prefixed('evt'),
  cardEntries: CardEntriesSchema,
});

export type OrderingLink = z.output<typeof OrderingLinkSchema>;

/** The GameRoom's row for a Game's link (`link:` before any Game). */
export const linkKey = (gameId: string | null): string => `link:${gameId ?? ''}`;

/** Every problem with a body, one line each («cardEntries.normal: starts with ent_, …»). */
export function linkIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ` : ''}${issue.message}`);
}
