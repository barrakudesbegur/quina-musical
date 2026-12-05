// When the player's page may reload itself into the cloud's newer build (D222, made stricter by the user on 5 Dec 2026:
// "if they have to reload the site, they must do it ... ALL phones must get the update as soon as possible, even if the
// players dont refresh the screen"). At once, unless the reload would lose or break what the player is in the middle
// of: a number half typed on the pad, a text field in use (a card's name, the Cistella's name), an order being placed or
// a payment being confirmed (Stripe's sheet, a 3-D Secure step; ordering's store `busy`). Those hold it even in the
// background, until they end. On screen it also waits out a finger down, a product's choices being picked, the Check's
// ribbon showing a result and the your-song moment (a few seconds each), and takes a second and a half without a touch,
// key or scroll, so it never lands mid-gesture. Drawers no longer hold it: the drawers, the bar drawer's tab and pages
// come back after the reload (logic/update-restore.ts), and the cart and the order are kept on the phone already. Pure:
// apps/player/device/updates.ts feeds it.
import { reloadNow, type Activity } from '../../../packages/ui/client/live-update.ts';

/** What the app is doing, for the gate. */
export interface PlayerMoment {
  /** A number is being typed on "Afegir cartró"'s pad. */
  padTyping: boolean;
  /** An order is being placed, or its payment confirmed (ordering's store `busy`). */
  ordering: boolean;
  /** A product's choices are open in the bar drawer: the picks made would go. */
  choosing: boolean;
  /** The Check's ribbon shows a result, or the your-song moment is on screen. */
  bigMoment: boolean;
}

export type ReloadVerdict = 'now' | 'wait';

/** May the page reload into the new build now? `quietMs`: how long without input counts as a pause on screen. */
export function reloadVerdict(moment: PlayerMoment, activity: Activity, quietMs: number): ReloadVerdict {
  const holds = { keep: moment.padTyping || moment.ordering, onScreen: moment.choosing || moment.bigMoment };
  return reloadNow(holds, activity, quietMs) ? 'now' : 'wait';
}
