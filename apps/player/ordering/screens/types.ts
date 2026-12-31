// What every screen of the bar drawer is handed (agents F, G and H fill the screens; apps/player/ordering/README.md
// lists them with their props). A screen draws its page's content; the drawer (BarDrawer.svelte) owns the sheet, the
// tabs, the pages' motion, the title, ‹ and ✕.
import type { Snippet } from 'svelte';
import type { OrderCue, QuietWindow } from '../../device/cue-wait.ts';
import type { BarPage, BarTab } from '../logic/bar-nav.ts';
import type { OrderingStore } from '../model.svelte.ts';

/** Moving inside the bar drawer (ordering/logic/bar-nav.ts). */
export interface BarNavigator {
  /** A page over this one (`bar-push`): a product («Tria», «Canvia»), the Cistella (the cart bar), an order. */
  readonly push: (page: BarPage) => void;
  /** One page back (`bar-pop`): «Afegeix» on the product page goes back to where it came from. */
  readonly back: () => void;
  /** The root on that tab, every page gone («Veure el menú»). */
  readonly showTab: (tab: BarTab) => void;
  /** That order's page over Comandes; from the Cistella, it takes its place (`order-sent`). */
  readonly showOrder: (orderId: string) => void;
  /** The drawer closes. */
  readonly close: () => void;
  /** «Canviar taula» / «A una taula»: the table picker over the drawer. */
  readonly openTablePicker: () => void;
  /** «Qui ven i condicions»: the legal texts over the drawer. */
  readonly openLegal: () => void;
}

/** What the screens use of the player app around them. */
export interface OrderingHost {
  /** Regular cards can be used immediately, even when priced for the next round. */
  readonly activeCardEntryId?: string | null;
  /** An ordering cue (it waits for the game's quiet: device/sounds.ts). */
  readonly cue: (cue: OrderCue) => void;
  /** Ajustos › «Sons». */
  readonly soundsOn: boolean;
  /** «Activa el so» turns «Sons» on (the same switch as Ajustos). */
  readonly toggleSounds: () => void;
  /** The still fallbacks (reduced motion, Data Saver). */
  readonly reducedMotion: boolean;
  /** The install steps (an iPhone's «Instal·la l'app per rebre l'avís»). */
  readonly openInstall: () => void;
  /** «Afegeix el cartró»: «Afegir cartró» with the camera open (UX.md § 3.11, Q8). */
  readonly openCardScan: () => void;
  /** The windows the game keeps for itself, on Date.now(): an ordering moment that starts by itself waits for them. */
  readonly quietWindows: () => readonly QuietWindow[];
}

export interface ScreenProps {
  readonly store: OrderingStore;
  readonly nav: BarNavigator;
  readonly host: OrderingHost;
  /**
   * This page's sticky footer (the sheet's `footer` slot: the cart bar, the product page's button, the pay area),
   * shown while the page is on top; null for none. Call it from an $effect and give null back in its cleanup.
   */
  readonly footer: (footer: Snippet | null) => void;
}

/** The product page: a new line of `entryId`, or the cart line `lineId` edited («Desa»). */
export interface ProductScreenProps extends ScreenProps {
  readonly entryId: string;
  readonly lineId: string | null;
}

/** One order's page. */
export interface OrderScreenProps extends ScreenProps {
  readonly orderId: string;
}
