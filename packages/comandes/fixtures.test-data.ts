// Wire-shaped data for the package's tests, as comandes's contract has it. Not a test file itself.
import type { Illustration, MenuEntry } from './schemas.ts';

export const ART = 'https://comandes.test/illustrations';
export const AT = '2026-12-27T20:00:00.000Z';

export function art(name: string): Illustration {
  return { url: `${ART}/${name}.svg`, mediaType: 'image/svg+xml' };
}

/** The Combinat: two option groups (one spirit, one mixer; Red Bull +1 €), a gin tonic combination. */
export const combinat: MenuEntry = {
  id: 'ent_combinat',
  productId: 'prd_combinat',
  categoryId: 'cat_combinats',
  stationId: 'sta_barra',
  name: 'Combinat',
  description: 'Gin, rom, vodka o whisky',
  alcohol: true,
  vatRate: 10,
  allowNotes: true,
  customerVisible: true,
  sortOrder: 0,
  availability: { kind: 'available' },
  variants: [{ id: 'var_combinat', name: 'Combinat', priceCents: 500 }],
  optionGroups: [
    {
      id: 'grp_spirit',
      name: 'Alcohol',
      min: 1,
      max: 1,
      options: [
        { id: 'opt_gin', name: 'Gin', priceDeltaCents: 0, soldOut: false },
        { id: 'opt_rom', name: 'Rom', priceDeltaCents: 0, soldOut: false },
      ],
    },
    {
      id: 'grp_mixer',
      name: 'Amb què?',
      min: 1,
      max: 1,
      options: [
        { id: 'opt_cola', name: 'Coca-Cola', priceDeltaCents: 0, soldOut: false, illustration: art('option-combinat-coca-cola') },
        { id: 'opt_tonica', name: 'Tònica', priceDeltaCents: 0, soldOut: false, illustration: art('option-combinat-tonica') },
        { id: 'opt_redbull', name: 'Red Bull', priceDeltaCents: 100, soldOut: false, illustration: art('option-combinat-red-bull') },
      ],
    },
  ],
  combinations: [{ id: 'cmb_gintonic', optionIds: ['opt_gin', 'opt_tonica'], illustration: art('combination-combinat-gin-tonica') }],
  illustration: art('product-combinat'),
  updatedAt: AT,
};

/** The Refresc: variants, one with its own can. */
export const refresc: MenuEntry = {
  id: 'ent_refresc',
  productId: 'prd_refresc',
  categoryId: 'cat_refrescs',
  stationId: 'sta_barra',
  name: 'Refresc',
  alcohol: false,
  vatRate: 10,
  allowNotes: false,
  customerVisible: true,
  sortOrder: 1,
  availability: { kind: 'available' },
  variants: [
    { id: 'var_cola', name: 'Coca-Cola', priceCents: 200, illustration: art('variant-refresc-coca-cola') },
    { id: 'var_gasosa', name: 'Gasosa', priceCents: 200 },
  ],
  optionGroups: [],
  combinations: [],
  illustration: art('product-refresc'),
  updatedAt: AT,
};

/** A wire order as its customer reads it. */
export function wireOrder(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'ord_1',
    eventId: 'evt_1',
    number: 12,
    status: 'placed',
    channel: 'customer',
    customerId: 'cus_1',
    customerName: 'Pau',
    handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } },
    paymentChoice: 'atHandover',
    lines: [
      {
        id: 'lin_1',
        kind: 'menuEntry',
        menuEntryId: 'ent_combinat',
        productId: 'prd_combinat',
        productName: 'Combinat',
        variantId: 'var_combinat',
        options: [
          { optionId: 'opt_gin', optionGroupId: 'grp_spirit', name: 'Gin', priceDeltaCents: 0 },
          { optionId: 'opt_tonica', optionGroupId: 'grp_mixer', name: 'Tònica', priceDeltaCents: 0 },
        ],
        lineName: { one: 'Gintònic', other: 'Gintònics' },
        otherPicks: [],
        unitPriceCents: 500,
        quantity: 2,
        totalCents: 1000,
        vatRate: 10,
        alcohol: true,
        stationId: 'sta_barra',
        illustration: art('combination-combinat-gin-tonica'),
      },
    ],
    tickets: [{ stationId: 'sta_barra', status: 'preparing', lineIds: ['lin_1'] }],
    paymentState: 'unpaid',
    refunded: false,
    money: {
      itemsCents: 1000,
      giveAwayCents: 0,
      dueCents: 1000,
      paidCents: 0,
      balanceCents: 1000,
      refundedCents: 0,
      pendingCents: 0,
      vat: [{ vatRate: 10, grossCents: 1000, baseCents: 909, vatCents: 91 }],
    },
    payments: [],
    refunds: [],
    createdAt: AT,
    placedAt: AT,
    autoClosed: false,
    updatedAt: AT,
    seq: 40,
    version: 1,
    ...overrides,
  };
}
