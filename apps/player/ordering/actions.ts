// The ordering screens' looks (COMPONENTS.md § 5): each domain state mapped to what a generic component draws (a
// palette, a size, an icon, a pattern, a ring), as apps/player/actions.ts does for the game, so the components never
// hear a domain word. Labels come from strings.ts; a preset's label is the one that never changes (the amounts are the
// caller's). Pure data, tested in apps/show/tests/ui/ds/registry.test.ts.
import type { ChipColor, ChipSize, ChipVariant } from '../../../packages/ui/components/control-types.ts';
import type { ButtonColor, ButtonPreset, IconName, Pattern } from '../../../packages/ui/components/types.ts';
import type { LiveState } from './logic/orders.ts';
import { SHELL_O as O } from './strings-shell.ts';

/** A Button's preset in the ordering screens: a ButtonPreset with its colour set. */
export type OrderButtonPreset = Omit<ButtonPreset, 'color' | 'label'> & { readonly color: ButtonColor; readonly label?: string };

export const ORDER = {
  /** «+» on a row and «Afegeix · 8,00 €» on the product page: the add colour. */
  add: { color: 'orange', size: 'l', icon: 'plus', sound: 'submit' },
  /** «Tria ▸» on a row that needs choices. */
  choose: { color: 'navy', size: 's', icon: 'chevron-right', iconPlacement: 'start', label: O.choose },
  /** «Demana i paga 7,50 €»: green, `busy` while working. */
  pay: { color: 'green', size: 'l', sound: 'submit' },
  /** «Demana · 7,50 €» (pay at handover): the same look. */
  orderLater: { color: 'green', size: 'l', sound: 'submit', sub: O.orderLaterSub },
  /** «Repeteix» on the reorder strip and a past order. */
  reorder: { color: 'navy', size: 's', icon: 'cycle', label: O.reorder },
  /** «Torna a demanar» on an expired or cancelled order. */
  reorderAgain: { color: 'navy', size: 's', icon: 'cycle', label: O.reorderAgain },
  /** The home's ready pill (and the drawers' banner). */
  readyPill: { color: 'green', size: 'm', floating: true, icon: 'check' },
  // ---- Agent H's (the Comandes tab and the Order page) ----
  /** The cancel Dialog's «Sí, cancel·la-la» (red) and «No, la vull» (navy, the safe one), as ConfirmSheet's colours. */
  cancelYes: { color: 'red', size: 'l', sound: 'submit', label: O.cancelYes },
  cancelNo: { color: 'navy', size: 'l', label: O.cancelNo },
  /** «Afegeix el cartró» on a handed-over order with a card (Q8): the camera's pad. */
  addCard: { color: 'orange', size: 'm', icon: 'qr-code', label: O.addTheCard, sub: O.addTheCardSub },
  /** «Veure el menú» on an empty Comandes. */
  seeMenu: { color: 'orange', size: 'm', icon: 'glass', label: O.seeMenu },
  /** «Torna-ho a provar» on a list that didn't load. */
  retry: { color: 'navy', size: 's', icon: 'reload', label: O.retry },
} as const satisfies Record<string, OrderButtonPreset>;

/** The corner's badge (CornerButton's `badge`, a NumberDisc), by what it shows; the text is the caller's. */
export interface OrderBadgeLook {
  readonly color: 'orange' | 'green' | 'snow';
  readonly icon?: IconName | null;
  readonly ring?: 'running' | null;
}

export const ORDER_BADGE = {
  /** The cart's count: a small orange disc. */
  cart: { color: 'orange' },
  /** Placed: paper, ringed by running orange dashes (`corner-live`). */
  placed: { color: 'snow', ring: 'running' },
  /** Ready: green with the white ✓ (`corner-ready`). */
  ready: { color: 'green', icon: 'check' },
  /** Taken, on its way: green with a small arrow. */
  onItsWay: { color: 'green', icon: 'chevron-right' },
  /** Awaiting payment: orange «!». */
  toPay: { color: 'orange' },
} as const satisfies Record<'cart' | LiveState, OrderBadgeLook>;

/** StatusSteps' look by the order's progress (its `color` and the current step's `pattern`). */
export interface OrderStepsLook {
  readonly color: 'green' | 'orange' | 'slate';
  readonly pattern?: Pattern;
}

export const ORDER_STEPS = {
  /** The bar is preparing it: orange, the current segment panning stripes (the "on" state). */
  placed: { color: 'orange', pattern: 'stripes' },
  ready: { color: 'green', pattern: 'stripes' },
  onItsWay: { color: 'green', pattern: 'stripes' },
  handedOver: { color: 'green', pattern: 'none' },
  cancelled: { color: 'slate' },
  expired: { color: 'slate' },
} as const satisfies Record<string, OrderStepsLook>;

/** The payment chip on an order (Chip's `color`). */
export const ORDER_PAYMENT_CHIP = {
  paid: { color: 'green' },
  unpaid: { color: 'orange' },
  refunded: { color: 'slate' },
  partRefunded: { color: 'slate' },
} as const satisfies Record<string, { readonly color: ChipColor }>;

/**
 * A menu row's chips by availability, and the +18 mark. Sold out is a solid slate chip: a grey subtle one would draw its
 * snow text on the sheet's paper (the player defines no `--color-chip`).
 */
export const AVAILABILITY_CHIP = {
  soldOut: { color: 'slate', variant: 'solid', label: O.soldOut },
  limited: { color: 'orange', variant: 'solid' },
  unavailable: { color: 'slate', variant: 'subtle' },
  alcohol: { color: 'purple', variant: 'subtle', label: O.chip18, size: 's' },
} as const satisfies Record<string, { readonly color: ChipColor; readonly variant: ChipVariant; readonly label?: string; readonly size?: ChipSize }>;
