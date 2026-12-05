// What the page showed, kept for the reload into a new build (logic/update-gate.ts; the user, 5 Dec 2026: "if they have
// to reload the site, they must do it"), so the reload loses nothing the player would miss: the drawers open (Info and
// its tab, the bar drawer, Ajustos, the pad…) and the bar drawer's tab and pages (Menú or Comandes, a product, the
// Cistella, an order). The rest is kept on the phone already: the cards and the player's choices (localStorage), the
// cart, the customer and the order awaiting its payment (ordering's own key), the feed's last state for this tab
// (logic/boot-cache.ts) and Info's last tab. Only for this tab (sessionStorage), only for a reload a moment ago, read
// once. It was written by the build before: anything this build doesn't read as one of its own drawers or pages is
// left, and the app opens on its home. Pure: the store and the clock are passed in.
import type { BarNav, BarPage, BarTab, BarTarget } from '../ordering/logic/bar-nav.ts';
import { INFO_TABS, type Drawer, type InfoTab } from './drawers.ts';
import type { StorageLike } from './storage.ts';

export const afterUpdateKey = (edition: string): string => `quina-musical:${edition}:after-update`;

/** What comes back after the reload. */
export interface AfterUpdate {
  drawers: Drawer[];
  bar: BarNav;
}

interface Saved extends AfterUpdate {
  savedAtMs: number;
}

/** Keep the view for the reload about to happen. A full or blocked store just skips it (the home opens). */
export function saveAfterUpdate(store: StorageLike | null, edition: string, view: AfterUpdate, nowMs: number): void {
  try {
    store?.setItem(afterUpdateKey(edition), JSON.stringify({ ...view, savedAtMs: nowMs } satisfies Saved));
  } catch {
    // Quota or privacy mode: the app opens on its home.
  }
}

/** The view kept for this reload, if recent and all of it is this build's; the key is removed either way. */
export function takeAfterUpdate(store: StorageLike | null, edition: string, nowMs: number, maxAgeMs: number): AfterUpdate | null {
  if (!store) return null;
  try {
    const raw = store.getItem(afterUpdateKey(edition));
    store.removeItem(afterUpdateKey(edition));
    if (!raw) return null;
    const json: unknown = JSON.parse(raw);
    if (!isRecord(json)) return null;
    const savedAtMs = json.savedAtMs;
    if (typeof savedAtMs !== 'number' || nowMs < savedAtMs || nowMs - savedAtMs > maxAgeMs) return null;
    const drawers = Array.isArray(json.drawers) ? json.drawers.map(readDrawer) : null;
    const bar = readBarNav(json.bar);
    if (drawers === null || bar === null || drawers.some((d) => d === null)) return null;
    return { drawers: drawers.filter((d): d is Drawer => d !== null), bar };
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;
const isCardId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isInfoTab = (value: unknown): value is InfoTab => typeof value === 'string' && (INFO_TABS as readonly string[]).includes(value);
const isBarTab = (value: unknown): value is BarTab => value === 'menu' || value === 'orders';

function readTarget(value: unknown): BarTarget | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'auto':
    case 'cart':
      return { kind: value.kind };
    case 'tab':
      return isBarTab(value.tab) ? { kind: 'tab', tab: value.tab } : null;
    case 'order':
      return isId(value.orderId) ? { kind: 'order', orderId: value.orderId } : null;
    default:
      return null;
  }
}

/** One drawer as this build knows it, or null. The pad comes back without its camera (it would ask again). */
function readDrawer(value: unknown): Drawer | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'info': {
      if (value.tab !== undefined && !isInfoTab(value.tab)) return null;
      if (value.round !== undefined && !isCardId(value.round)) return null;
      return { kind: 'info', ...(value.tab !== undefined ? { tab: value.tab } : {}), ...(value.round !== undefined ? { round: value.round } : {}) };
    }
    case 'bar': {
      const target = value.target === undefined ? undefined : readTarget(value.target);
      if (target === null || (value.from !== undefined && value.from !== 'pill')) return null;
      return { kind: 'bar', ...(target ? { target } : {}), ...(value.from === 'pill' ? { from: 'pill' as const } : {}) };
    }
    case 'taula':
      return value.context === 'settings' || value.context === 'delivery' ? { kind: 'taula', context: value.context } : null;
    case 'legal':
    case 'ajustos':
    case 'pad':
    case 'anyPassat':
    case 'install':
    case 'wipe':
      return { kind: value.kind };
    case 'rename':
    case 'remove':
      return isCardId(value.cardId) ? { kind: value.kind, cardId: value.cardId } : null;
    default:
      return null;
  }
}

function readPage(value: unknown): BarPage | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'product':
      return isId(value.entryId) && (value.lineId === null || isId(value.lineId)) ? { kind: 'product', entryId: value.entryId, lineId: value.lineId } : null;
    case 'cart':
      return { kind: 'cart' };
    case 'order':
      return isId(value.orderId) ? { kind: 'order', orderId: value.orderId } : null;
    default:
      return null;
  }
}

function readBarNav(value: unknown): BarNav | null {
  if (!isRecord(value) || !isBarTab(value.tab) || !Array.isArray(value.pages)) return null;
  const pages = value.pages.map(readPage);
  return pages.every((p): p is BarPage => p !== null) ? { tab: value.tab, pages } : null;
}
