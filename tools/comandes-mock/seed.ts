// The mock's seeded event: the Quina's bar (2026's items, 2025's prices), the two card entries, the tables and areas,
// with stable ids (SEED). The seller is a placeholder: no real NIF or address. Prices not on 2025's list (olives, the
// sandwich) are placeholders too.
import type { Illustration, Menu, MenuEntry, MenuOptionGroup, MenuVariant, PublicEvent, Tables } from '../../packages/comandes/index.ts';
import { seedId } from './ids.ts';

/** The keys a client of the mock uses (CLI: they can't be changed; they're not secrets). */
export const MOCK_CLIENT_KEY = 'cpk_qv1nam0ckc11entkey00000000000000';
export const MOCK_SECRET_KEY = 'csk_qv1nam0cksecretkey00000000000000';
/** The proof key comandes would hand quina's cloud (`cpr_…`): the mock signs every customer's proof with it. */
export const MOCK_PROOF_KEY = 'cpr_qv1nam0ckpr00fkey000000000000000';
/** The fake mode's Payment Method Configuration (`PublicEvent.stripe.paymentMethodConfiguration`): a placeholder. */
export const MOCK_PAYMENT_METHOD_CONFIGURATION = 'pmc_1QuinaMockCardsOnly';

/** The event's `stripe` block as the mock hands it out (null: card payments off, no block). */
export interface MockStripePublic {
  readonly publishableKey: string;
  readonly paymentMethodConfiguration: string;
}

const TIME = '2026-12-27T16:00:00.000Z';
const STATION = seedId('sta', 'barra');

/** Stable ids of the seeded data, for tests, the e2e and quina's setup data. */
export const SEED = {
  eventId: seedId('evt', 'quina-2026'),
  stationId: STATION,
  cards: {
    normal: { entryId: seedId('ent', 'cartro-normal'), productId: seedId('prd', 'cartro-normal'), variantId: seedId('var', 'cartro-normal') },
    special: { entryId: seedId('ent', 'cartro-especial'), productId: seedId('prd', 'cartro-especial'), variantId: seedId('var', 'cartro-especial') },
  },
  /** Five-character Crockford ids (D406), with their labels. */
  tables: { k7m2q: '🌵', '3hx9d': '🎺', p4w8n: '1', z2c6f: '2', m9t3r: '3', '8vbkj': '🌽', a5e7g: 'Escenari 🎤', h6y2s: '4' },
} as const;

/** The products a secret key's scope names: the two card types (scopes name products, not entries). */
export const SECRET_KEY_PRODUCTS: readonly string[] = [SEED.cards.normal.productId, SEED.cards.special.productId];

interface EntrySpec {
  readonly key: string;
  readonly category: string;
  readonly name: string;
  readonly priceCents: number;
  readonly description?: string;
  readonly alcohol?: boolean;
  readonly allowNotes?: boolean;
  readonly art?: string;
  /** Variants by name, with their own illustration's name when they have one. */
  readonly variants?: readonly (readonly [string, string | null])[];
  readonly groups?: readonly {
    readonly key: string;
    readonly name: string;
    readonly min: number;
    readonly max?: number;
    readonly options: readonly (readonly [string, number, string | null])[];
  }[];
  readonly combinations?: readonly { readonly options: readonly string[]; readonly art: string }[];
  readonly availability?: MenuEntry['availability'];
}

const CATEGORIES = [
  { key: 'begudes', name: 'Begudes', tone: 'drink', icon: 'icon-refresc' },
  { key: 'cerveses', name: 'Cerveses i vi', tone: 'beer', icon: 'icon-cervesa' },
  { key: 'combinats', name: 'Combinats', tone: 'mix', icon: 'icon-combinat' },
  { key: 'menjar', name: 'Menjar', tone: 'food', icon: null },
  { key: 'cartrons', name: 'Cartrons', tone: 'card', icon: null },
] as const;

const ENTRIES: readonly EntrySpec[] = [
  { key: 'aigua', category: 'begudes', name: 'Aigua', priceCents: 150, art: 'product-aigua' },
  {
    key: 'refresc',
    category: 'begudes',
    name: 'Refresc',
    priceCents: 200,
    description: 'Coca-Cola, Fanta i més',
    art: 'product-refresc',
    variants: [
      ['Coca-Cola', 'variant-refresc-coca-cola'],
      ['Coca-Cola Zero', 'variant-refresc-coca-cola-zero'],
      ['Fanta taronja', 'variant-refresc-fanta-taronja'],
      ['Fanta llimona', 'variant-refresc-fanta-llimona'],
      ['Nestea', 'variant-refresc-nestea'],
      ['Aquarius', 'variant-refresc-aquarius'],
    ],
  },
  {
    key: 'cervesa',
    category: 'cerveses',
    name: 'Cervesa',
    priceCents: 250,
    alcohol: true,
    art: 'product-cervesa',
    variants: [
      ['Estrella Damm', null],
      ['Daura', null],
    ],
  },
  { key: 'clara', category: 'cerveses', name: 'Clara', priceCents: 200, alcohol: true, art: 'product-clara' },
  { key: 'free-damm', category: 'cerveses', name: 'Free Damm', description: 'Sense alcohol', priceCents: 250, art: 'product-free-damm' },
  { key: 'vi-blanc', category: 'cerveses', name: 'Vi blanc', priceCents: 300, alcohol: true, art: 'product-vi-blanc' },
  {
    key: 'combinat',
    category: 'combinats',
    name: 'Combinat',
    priceCents: 500,
    description: 'Gin, rom, vodka o whisky',
    alcohol: true,
    allowNotes: true,
    art: 'product-combinat',
    groups: [
      {
        key: 'alcohol',
        name: 'Alcohol',
        min: 1,
        max: 1,
        options: [
          ['Gin', 0, null],
          ['Rom', 0, null],
          ['Vodka', 0, null],
          ['Whisky', 0, null],
        ],
      },
      {
        key: 'mixer',
        name: 'Amb què?',
        min: 1,
        max: 1,
        options: [
          ['Coca-Cola', 0, 'option-combinat-coca-cola'],
          ['Tònica', 0, 'option-combinat-tonica'],
          ['Llimona', 0, 'option-combinat-llimona'],
          ['Taronja', 0, null],
          ['Red Bull', 100, 'option-combinat-red-bull'],
        ],
      },
    ],
    combinations: [{ options: ['alcohol:Gin', 'mixer:Tònica'], art: 'combination-combinat-gin-tonica' }],
  },
  { key: 'xarrup', category: 'combinats', name: 'Xarrup', priceCents: 200, alcohol: true, art: 'product-xarrup' },
  { key: 'patates-xips', category: 'menjar', name: 'Patates xips', priceCents: 150, art: 'product-patates-xips' },
  { key: 'crispetes', category: 'menjar', name: 'Crispetes', priceCents: 100, art: 'product-crispetes' },
  { key: 'fruits-secs', category: 'menjar', name: 'Fruits secs', priceCents: 100, art: 'product-fruits-secs' },
  { key: 'olives', category: 'menjar', name: 'Olives', priceCents: 150 },
  {
    key: 'tall-de-pizza',
    category: 'menjar',
    name: 'Tall de pizza',
    priceCents: 300,
    allowNotes: true,
    art: 'product-tall-de-pizza',
    variants: [
      ['Pernil i formatge', 'variant-pizza-pernil-i-formatge'],
      ['Formatges', 'variant-pizza-formatges'],
    ],
    availability: { kind: 'limited', remaining: 8 },
  },
  {
    key: 'entrepa',
    category: 'menjar',
    name: 'Entrepà',
    priceCents: 300,
    variants: [
      ['Formatge i pernil', null],
      ['Nutella', null],
    ],
  },
  { key: 'cartro-normal', category: 'cartrons', name: 'Cartró normal', priceCents: 1500, art: 'product-cartro-normal' },
  { key: 'cartro-especial', category: 'cartrons', name: 'Cartró especial', priceCents: 500, art: 'product-cartro-especial' },
];

const slug = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/gu, '')
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-|-$/gu, '');

function entryOf(spec: EntrySpec, index: number, illustration: (name: string) => Illustration): MenuEntry {
  const variantNames = spec.variants ?? [[spec.name, null]];
  const variants: MenuVariant[] = variantNames.map(([name, art]) => ({
    // A single variant takes the product's key, so the card entries' variant ids read `var_…` of their key.
    id: seedId('var', spec.variants === undefined ? spec.key : `${spec.key}:${slug(name)}`),
    name,
    priceCents: spec.priceCents,
    ...(art === null ? {} : { illustration: illustration(art) }),
  }));
  const optionId = (group: string, name: string): string => seedId('opt', `${spec.key}:${group}:${slug(name)}`);
  const optionGroups: MenuOptionGroup[] = (spec.groups ?? []).map((group) => ({
    id: seedId('grp', `${spec.key}:${group.key}`),
    name: group.name,
    min: group.min,
    ...(group.max === undefined ? {} : { max: group.max }),
    options: group.options.map(([name, delta, art]) => ({
      id: optionId(group.key, name),
      name,
      priceDeltaCents: delta,
      soldOut: false,
      ...(art === null ? {} : { illustration: illustration(art) }),
    })),
  }));
  return {
    id: seedId('ent', spec.key),
    productId: seedId('prd', spec.key),
    categoryId: seedId('cat', spec.category),
    stationId: STATION,
    name: spec.name,
    ...(spec.description === undefined ? {} : { description: spec.description }),
    alcohol: spec.alcohol ?? false,
    vatRate: 10,
    allowNotes: spec.allowNotes ?? false,
    customerVisible: true,
    sortOrder: index,
    availability: spec.availability ?? { kind: 'available' },
    variants,
    optionGroups,
    combinations: (spec.combinations ?? []).map((combination) => ({
      id: seedId('cmb', `${spec.key}:${combination.art}`),
      optionIds: combination.options.map((pick) => {
        const [group = '', name = ''] = pick.split(':');
        return optionId(group, name);
      }),
      illustration: illustration(combination.art),
    })),
    ...(spec.art === undefined ? {} : { illustration: illustration(spec.art) }),
    updatedAt: TIME,
  };
}

/** The seeded menu, with its illustrations and icons served by the mock at `origin`. */
export function seedMenu(origin: string): Menu {
  const illustration = (name: string): Illustration => ({ url: `${origin}/illustrations/${name}.svg`, mediaType: 'image/svg+xml' });
  const icon = (name: string): Illustration => ({ url: `${origin}/icons/${name}.svg`, mediaType: 'image/svg+xml' });
  return {
    categories: CATEGORIES.map((category, index) => ({
      id: seedId('cat', category.key),
      name: category.name,
      sortOrder: index,
      tone: category.tone,
      ...(category.icon === null ? {} : { icon: icon(category.icon) }),
    })),
    entries: ENTRIES.map((spec, index) => entryOf(spec, index, illustration)),
  };
}

export function seedTables(): Tables {
  const areas = { carpa: seedId('are', 'carpa'), fora: seedId('are', 'fora') };
  const tables = Object.entries(SEED.tables).map(([id, label]) => ({
    id,
    label,
    areaId: id === 'a5e7g' || id === '8vbkj' ? areas.fora : areas.carpa,
  }));
  return {
    tables: tables.toSorted((a, b) => a.label.localeCompare(b.label, 'ca')),
    areas: [
      { id: areas.carpa, label: 'Carpa' },
      { id: areas.fora, label: 'Zona descoberta' },
    ],
    version: 1,
  };
}

/** The event's public info, as the mock starts: open, ordering not paused. */
export function seedEvent(stripe: MockStripePublic | null): Omit<PublicEvent, 'seq'> {
  return {
    id: SEED.eventId,
    slug: 'quina-2026',
    name: 'Quina Musical 2026 (mock)',
    status: 'open',
    startsAt: '2026-12-27T17:00:00.000Z',
    timeZone: 'Europe/Madrid',
    currency: 'eur',
    defaultVatRate: 10,
    customerOrdering: { paused: false },
    unpaidOrderLimits: { maxOpenOrders: 1, maxTotalCents: 3000 },
    seller: {
      name: 'Associació de prova (mock)',
      taxId: 'G00000000',
      address: 'Carrer de prova 1, 00000 Lloc de prova',
      email: 'comandes@example.org',
      privacyUrl: 'https://example.org/privacitat',
    },
    notices: {
      ageRestriction: 'No venem alcohol a menors de 18 anys.',
      noWithdrawal: 'No hi ha dret de desistiment.',
      notAnInvoice: 'Això no és una factura.',
    },
    ...(stripe === null ? {} : { stripe: { ...stripe, livemode: false, captureMethod: 'automatic_async' } }),
  };
}
