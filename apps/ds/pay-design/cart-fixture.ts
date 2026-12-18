// The context shots' order (12,50 €), as the gallery's CartLine section builds its lines (apps/ds/sections/OrderingCartLines.svelte).
import type { MenuEntry } from '../../../packages/comandes/index.ts';
import type { CartLine, CartLineView } from '../../player/ordering/logic/cart.ts';
import cervesa from '../stickers/product-cervesa.svg';
import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';

const AT = '2026-12-04T12:00:00.000Z';
const entry = (id: string, name: string, cents: number, alcohol: boolean): MenuEntry => ({
  id,
  productId: `prd_${id}`,
  categoryId: 'cat',
  stationId: 'sta',
  name,
  alcohol,
  sortOrder: 0,
  vatRate: 10,
  allowNotes: false,
  customerVisible: true,
  combinations: [],
  optionGroups: [],
  updatedAt: AT,
  availability: { kind: 'available' },
  variants: [{ id: `var_${id}`, name, priceCents: cents }],
});

const view = (id: string, e: MenuEntry, quantity: number, sticker: string | null, one: string | null, other: string | null): CartLineView => {
  const variant = e.variants[0];
  const cents = variant?.priceCents ?? 0;
  const line: CartLine = { id, menuEntryId: e.id, variantId: variant?.id ?? '', optionIds: [], quantity, note: null, seenUnitCents: cents };
  return {
    line,
    entry: e,
    unitCents: cents,
    totalCents: cents * quantity,
    previousUnitCents: null,
    illustration: sticker === null ? { level: 'placeholder' } : { level: 'product', illustration: { url: sticker, mediaType: 'image/svg+xml' } },
    issue: null,
    card: false,
    lineName: one === null || other === null ? null : { one, other },
    otherPicks: [],
    priceLabel: null,
    relabel: null,
  };
};

export const CTX_LINES: readonly CartLineView[] = [
  view('a', entry('birra', 'Birra', 250, true), 2, cervesa, 'Estrella', 'Estrelles'),
  view('b', entry('combinat', 'Combinat', 600, true), 1, ginTonica, 'Gintònic', 'Gintònics'),
  view('c', entry('aigua', 'Aigua', 150, false), 1, null, null, null),
];
