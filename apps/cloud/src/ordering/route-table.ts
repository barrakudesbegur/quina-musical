// The Worker's routes for ordering through comandes (D401, D403, D404), and who may use each: spread into
// domain/routes.ts ROUTES, so the access table stays one. Pure. The handlers are http.ts. `/api/*` is already in
// wrangler.jsonc's run_worker_first; `/ordering.json` and `/card-prices.json` are added there.
import { CARD_PRICES_PATH, ORDERING_CONFIG_PATH } from '@quina/protocol';

/** access.ts's AccessRule: who a route lets in (people with Google, the laptop's service token). */
interface AccessRule {
  people: boolean;
  services: boolean;
}

export type OrderingRouteName = 'orderingConfig' | 'cardPrices' | 'orderingLink' | 'orderingSync' | 'orderingStatus' | 'orderingChoices';

/** A route as domain/routes.ts's Route, with an ordering name. */
interface OrderingRoute {
  name: OrderingRouteName;
  websocket: false;
  access: AccessRule | null;
  methods: readonly string[];
}

const PEOPLE: AccessRule = { people: true, services: false };
/** The laptop's token may read (a preflight check of the night's link); only organizers change anything. */
const ANYONE_SIGNED_IN: AccessRule = { people: true, services: true };

export const ORDERING_ROUTES: Readonly<Record<string, OrderingRoute>> = Object.freeze({
  /** Phones: the current Game's comandes event (protocol ordering-config.ts), cached at the edge. Public. */
  [ORDERING_CONFIG_PATH]: { name: 'orderingConfig', websocket: false, access: null, methods: ['GET'] },
  /** The projectors: what each card costs now on comandes's menu (protocol card-prices.ts), cached at the edge. Public; the laptop's relay forwards its screens' here. */
  [CARD_PRICES_PATH]: { name: 'cardPrices', websocket: false, access: null, methods: ['GET'] },
  /** Admin: the current Game's link, read (GET) or saved (PUT, checked with link.ts). */
  '/api/ordering/link': { name: 'orderingLink', websocket: false, access: PEOPLE, methods: ['GET', 'PUT'] },
  /** Admin's «Sincronitza ara»: both card entries sent again. */
  '/api/ordering/sync': { name: 'orderingSync', websocket: false, access: PEOPLE, methods: ['POST'] },
  /** Admin's pickers: a comandes environment's events by name, and an event's menu entries for the cards. */
  '/api/ordering/choices': { name: 'orderingChoices', websocket: false, access: PEOPLE, methods: ['GET'] },
  /** Admin's panel: the link, the windows now, the last PATCH results. */
  '/api/ordering/status': { name: 'orderingStatus', websocket: false, access: ANYONE_SIGNED_IN, methods: ['GET'] },
});

const NAMES: ReadonlySet<string> = new Set(Object.values(ORDERING_ROUTES).map((r) => r.name));

export function isOrderingRoute(name: string): name is OrderingRouteName {
  return NAMES.has(name);
}
