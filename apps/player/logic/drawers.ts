// The player app's drawers (D73, D87, amended by D401): one home screen, and everything else in drawers that stack.
// «Info» (Premis | Horari) grows out of the bottom-left corner and «Barra» (ordering) out of the bottom-right; Ajustos
// (the header's button), "Afegir cartró", a card's edit or remove, the table picker and "Esborrar dades" slide up from
// the bottom. A round tapped in Horari switches Info to that round's prizes (its ‹ goes back to Horari: nothing
// stacks, UX.md Q6); the bar drawer's pages slide inside it (ordering/logic/bar-nav.ts). "‹" and the phone's back
// gesture close the top drawer (or step back inside it); ✕ closes them all. Pure.
import type { BarTab, BarTarget } from '../ordering/logic/bar-nav.ts';
import type { StorageLike } from './storage.ts';

/**
 * Where a drawer comes from (ANIMATIONS.md `drawer-open`): a corner button, the live order pill at the bottom's centre
 * (`center`), or the bottom edge.
 */
export type DrawerOrigin = 'left' | 'right' | 'center' | 'bottom';

/** Info's two views, in the tabs' order: Horari first, and the default (the user, 4 Dec 2026). */
export type InfoTab = 'horari' | 'premis';
export const INFO_TABS = ['horari', 'premis'] as const satisfies readonly InfoTab[];
const isInfoTab = (v: unknown): v is InfoTab => typeof v === 'string' && (INFO_TABS as readonly string[]).includes(v);

/** Where this tab keeps Info's last tab (sessionStorage): opening Info again goes back to it. */
export const INFO_TAB_KEY = 'quina-musical:info-tab';

/** Info's tab when it opens: the one open when it last closed in this tab, else Horari (the user, 4 Dec 2026). */
export function readInfoTab(store: StorageLike | null): InfoTab {
  try {
    const kept = store?.getItem(INFO_TAB_KEY) ?? null;
    return isInfoTab(kept) ? kept : 'horari';
  } catch {
    return 'horari';
  }
}

/** Keep Info's tab for the next opening. A full or blocked store just skips it. */
export function saveInfoTab(store: StorageLike | null, tab: InfoTab): void {
  try {
    store?.setItem(INFO_TAB_KEY, tab);
  } catch {
    // Privacy mode or a full store: the next opening shows Horari.
  }
}

export type Drawer =
  /** «Info»: the schedule and the prizes (one round when `round` is given); without `tab`, the one last open. */
  | { kind: 'info'; tab?: InfoTab; round?: number }
  /** «Barra»: the menu, the cart and checkout, the player's orders (D401); `target`, where it opens; `from: 'pill'`,
   *  opened by the live order pill (it grows out of the bottom's centre instead of the corner). */
  | { kind: 'bar'; target?: BarTarget; from?: 'pill' }
  /** The table map (D406): «La teva taula» over Ajustos, or «On et trobem?» over the Cistella (`delivery`). */
  | { kind: 'taula'; context: 'settings' | 'delivery' }
  /** «Qui ven i condicions» (4 Dec): comandes's legal texts, over the bar drawer from the Cistella or an order's «Paga». */
  | { kind: 'legal' }
  /** The player's cards (rename, reorder, remove, add), sounds, last year's card, "Esborrar dades" (D87: was "Menú"). */
  | { kind: 'ajustos' }
  /** "Afegir cartró": the icon and the number pad; `scan`: the camera already open over it (the empty state's «Escanejar
   *  el QR», D290). */
  | { kind: 'pad'; scan?: true }
  /** Last year's card: what changed and what to do. */
  | { kind: 'anyPassat' }
  /** The iPhone's «Instal·la l'app»: the steps to add it to the Home Screen (D221). */
  | { kind: 'install' }
  | { kind: 'wipe' }
  | { kind: 'rename' | 'remove'; cardId: number };

export type DrawerKind = Drawer['kind'];

/**
 * What a review link may open (`?open=`): Info (on the tab last open, or `&tab=horari|premis`; `premis` and `horari`
 * open it on that tab, as they did when each was its own drawer), the bar (`&tab=comandes` for the orders), Ajustos, the pad, the
 * install steps.
 */
export const OPENABLE = ['info', 'premis', 'horari', 'bar', 'ajustos', 'pad', 'install'] as const;
export type OpenableDrawer = (typeof OPENABLE)[number];
export const isOpenable = (v: unknown): v is OpenableDrawer => typeof v === 'string' && (OPENABLE as readonly string[]).includes(v);

/** The drawer a review link opens: `open` and its `tab`. */
export function hintDrawer(open: OpenableDrawer, tab: string | null): Drawer {
  switch (open) {
    case 'info':
      return isInfoTab(tab) ? { kind: 'info', tab } : { kind: 'info' };
    case 'premis':
    case 'horari':
      return { kind: 'info', tab: open };
    case 'bar': {
      // `&tab=cistella`: the Cistella over Menú (a review link for the checkout).
      if (tab === 'cistella') return { kind: 'bar', target: { kind: 'cart' } };
      const barTab: BarTab = tab === 'comandes' ? 'orders' : 'menu';
      return { kind: 'bar', target: { kind: 'tab', tab: barTab } };
    }
    case 'ajustos':
    case 'pad':
    case 'install':
      return { kind: open };
  }
}

/** The corner (or the pill) it grows out of, else the bottom edge. */
export function drawerOrigin(drawer: Drawer, stacked: boolean): DrawerOrigin {
  if (stacked) return 'bottom';
  if (drawer.kind === 'bar') return drawer.from === 'pill' ? 'center' : 'right';
  return drawer.kind === 'info' ? 'left' : 'bottom';
}

const same = (a: Drawer, b: Drawer): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Open a drawer over the others; the same drawer already on top stays as it is. */
export function pushDrawer(stack: readonly Drawer[], drawer: Drawer): Drawer[] {
  const top = stack.at(-1);
  return top && same(top, drawer) ? [...stack] : [...stack, drawer];
}

/** Close the top drawer ("‹", the back gesture, a swipe down). */
export const popDrawer = (stack: readonly Drawer[]): Drawer[] => stack.slice(0, -1);

/** How many drawers lie over the one at `index` (0: it's the top one). */
export const depthOf = (stack: readonly Drawer[], index: number): number => stack.length - 1 - index;

/** Whether one of `kind` is open, anywhere in the stack. */
export const isOpen = (stack: readonly Drawer[], kind: DrawerKind): boolean => stack.some((d) => d.kind === kind);
