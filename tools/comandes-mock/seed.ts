// The mock's seeded event: the Quina's real menu as comandes's staging has it (comandes d31d68b's
// apps/api/src/seed/quina.ts: Refrescs, Cerveses, Combinats with the spirits and the mixers and their named
// combinations, Xarrups, Menjar with its variants, and the two card entries at «Cartrons», which prepares nothing),
// the shared stock items (Nestea 25 and Red Bull 48, each sold as a Refresc and as a Combinat's mixer), the tables and
// areas, with stable ids (SEED). The seller is a placeholder: no real NIF or address.
import type {
  Illustration,
  Menu,
  MenuEntry,
  MenuOptionGroup,
  MenuVariant,
  PublicEvent,
  StockLink,
  Tables,
} from '../../packages/comandes/index.ts';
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
const STATIONS = { barra: seedId('sta', 'barra'), cartrons: seedId('sta', 'cartrons') } as const;

/** Stable ids of the seeded data, for tests, the e2e and quina's setup data. */
export const SEED = {
  eventId: seedId('evt', 'quina-2026'),
  /** Drinks and food; «Cartrons» prepares nothing, so a card's ticket starts ready (comandes d31d68b). */
  stations: STATIONS,
  cards: {
    normal: { entryId: seedId('ent', 'cartro-normal'), productId: seedId('prd', 'cartro-normal'), variantId: seedId('var', 'cartro-normal') },
    special: { entryId: seedId('ent', 'cartro-especial'), productId: seedId('prd', 'cartro-especial'), variantId: seedId('var', 'cartro-especial') },
  },
  /** The shared stock items, each sold as a Refresc's variant and as a Combinat's mixer. */
  stock: { nestea: seedId('sti', 'nestea'), redBull: seedId('sti', 'red-bull') },
  /** Five-character Crockford ids (D406), with their labels. */
  tables: { k7m2q: '🌵', '3hx9d': '🎺', p4w8n: '1', z2c6f: '2', m9t3r: '3', '8vbkj': '🌽', a5e7g: 'Escenari 🎤', h6y2s: '4' },
} as const;

/** The products a secret key's scope names: the two card types (scopes name products, not entries). */
export const SECRET_KEY_PRODUCTS: readonly string[] = [SEED.cards.normal.productId, SEED.cards.special.productId];

/** A variant: its key (stable within its product), its name, its illustration's file name. */
type VariantSpec = readonly [key: string, name: string, art: string | null];

interface EntrySpec {
  readonly key: string;
  readonly category: string;
  readonly name: string;
  readonly priceCents: number;
  readonly description?: string;
  readonly alcohol?: boolean;
  readonly art: string;
  readonly station?: keyof typeof STATIONS;
  readonly variants?: readonly VariantSpec[];
  readonly groups?: readonly {
    readonly key: string;
    readonly name: string;
    readonly min: number;
    readonly max?: number;
    /** Each option's key, name, price change and illustration. */
    readonly options: readonly (readonly [key: string, name: string, deltaCents: number, art: string | null])[];
  }[];
  /** Named combinations, in their order (the default quick picks follow it): their options by `group:key`. */
  readonly combinations?: readonly { readonly name: string; readonly options: readonly string[]; readonly art: string }[];
}

const CATEGORIES = [
  { key: 'refrescs', name: 'Refrescs', tone: 'drink', icon: 'icon-refresc' },
  { key: 'cerveses', name: 'Cerveses', tone: 'beer', icon: 'icon-cervesa' },
  { key: 'combinats', name: 'Combinats', tone: 'mix', icon: 'icon-combinat' },
  { key: 'xarrups', name: 'Xarrups', tone: 'mix', icon: 'icon-xarrup' },
  { key: 'menjar', name: 'Menjar', tone: 'food', icon: null },
  { key: 'cartrons', name: 'Cartrons', tone: 'card', icon: null },
] as const;

/** The spirits, one list for Combinat's «Alcohol» (their bottles) and Xarrup's «Què?» (their shots). */
const SPIRITS = [
  ['ginebra', 'Ginebra'],
  ['rom', 'Rom'],
  ['vodka', 'Vodka'],
  ['jager', 'Jäger'],
  ['whisky', 'Whisky'],
] as const;

const spirits = (drawing: 'combinat' | 'xarrup') =>
  SPIRITS.map(([key, name]) => [key, name, 0, `option-${drawing}-${key}`] as const);

/** Comandes's staging menu, in its order. */
const ENTRIES: readonly EntrySpec[] = [
  { key: 'aigua', category: 'refrescs', name: 'Aigua', priceCents: 150, art: 'product-aigua' },
  {
    key: 'refresc',
    category: 'refrescs',
    name: 'Refresc',
    priceCents: 200,
    art: 'product-refresc',
    variants: [
      ['fanta-llimona', 'Fanta Llimona', 'variant-refresc-fanta-llimona'],
      ['fanta-taronja', 'Fanta Taronja', 'variant-refresc-fanta-taronja'],
      ['coca-cola', 'Coca-Cola', 'variant-refresc-coca-cola'],
      ['coca-cola-zero', 'Coca-Cola Zero', 'variant-refresc-coca-cola-zero'],
      ['nestea', 'Nestea', 'variant-refresc-nestea'],
      ['aquarius', 'Aquarius', 'variant-refresc-aquarius'],
      ['red-bull', 'Red Bull', 'variant-refresc-red-bull'],
    ],
  },
  { key: 'clara', category: 'cerveses', name: 'Clara', description: 'Cervesa amb llimona', priceCents: 250, alcohol: true, art: 'product-clara' },
  {
    key: 'birra',
    category: 'cerveses',
    name: 'Birra',
    priceCents: 250,
    alcohol: true,
    art: 'product-cervesa',
    variants: [
      ['estrella', 'Estrella', 'variant-birra-estrella'],
      ['daura', 'Daura', 'variant-birra-daura'],
    ],
  },
  {
    key: 'combinat',
    category: 'combinats',
    name: 'Combinat',
    priceCents: 500,
    alcohol: true,
    art: 'product-combinat',
    groups: [
      { key: 'alcohol', name: 'Alcohol', min: 1, max: 1, options: spirits('combinat') },
      {
        key: 'amb-que',
        name: 'Amb què?',
        min: 1,
        max: 1,
        options: [
          ['coca-cola', 'Coca-Cola', 0, 'variant-refresc-coca-cola'],
          ['coca-cola-zero', 'Coca-Cola Zero', 0, 'variant-refresc-coca-cola-zero'],
          ['fanta-taronja', 'Fanta Taronja', 0, 'variant-refresc-fanta-taronja'],
          ['fanta-llimona', 'Fanta Llimona', 0, 'variant-refresc-fanta-llimona'],
          ['nestea', 'Nestea', 0, 'variant-refresc-nestea'],
          ['tonica', 'Tònica', 0, 'option-combinat-tonica'],
          ['red-bull', 'Red Bull', 100, 'variant-refresc-red-bull'],
        ],
      },
    ],
    combinations: [
      { name: 'Gintònic', options: ['alcohol:ginebra', 'amb-que:tonica'], art: 'combination-combinat-gin-tonica' },
      { name: 'Roncola', options: ['alcohol:rom', 'amb-que:coca-cola'], art: 'combination-combinat-rom-coca-cola' },
      { name: 'Vodka llimona', options: ['alcohol:vodka', 'amb-que:fanta-llimona'], art: 'combination-combinat-vodka-fanta-llimona' },
      { name: 'Whisky-cola', options: ['alcohol:whisky', 'amb-que:coca-cola'], art: 'combination-combinat-whisky-coca-cola' },
      { name: 'Vodka Red Bull', options: ['alcohol:vodka', 'amb-que:red-bull'], art: 'combination-combinat-vodka-red-bull' },
      { name: 'Jäger Red Bull', options: ['alcohol:jager', 'amb-que:red-bull'], art: 'combination-combinat-jager-red-bull' },
    ],
  },
  {
    key: 'xarrup',
    category: 'xarrups',
    name: 'Xarrup',
    priceCents: 200,
    alcohol: true,
    art: 'product-xarrup',
    groups: [{ key: 'que', name: 'Què?', min: 1, max: 1, options: spirits('xarrup') }],
  },
  { key: 'vi-blanc', category: 'cerveses', name: 'Vi blanc', priceCents: 300, alcohol: true, art: 'product-vi-blanc' },
  {
    key: 'patates-xips',
    category: 'menjar',
    name: 'Patates xips',
    priceCents: 150,
    art: 'product-patates-xips',
    variants: [
      ['ruedas', 'Ruedas', 'variant-patates-xips-ruedas'],
      ['caseras', 'Caseras', 'product-patates-xips'],
    ],
  },
  { key: 'fruits-secs', category: 'menjar', name: 'Barreja de fruits secs', priceCents: 100, art: 'product-fruits-secs' },
  { key: 'crispetes', category: 'menjar', name: 'Crispetes', priceCents: 100, art: 'product-crispetes' },
  {
    key: 'palitos-fuet-formatge',
    category: 'menjar',
    name: 'Palitos, fuet i formatge',
    description: 'Un plat per picar',
    priceCents: 400,
    art: 'product-palitos-fuet-formatge',
  },
  {
    key: 'bikini',
    category: 'menjar',
    name: 'Bikini',
    priceCents: 350,
    art: 'product-bikini',
    variants: [
      ['pernil', 'Pernil', 'variant-bikini-pernil'],
      ['formatge', 'Formatge', 'variant-bikini-formatge'],
      ['nutella', 'Nutella', 'variant-bikini-nutella'],
      ['pernil-i-formatge', 'Pernil i formatge', 'product-bikini'],
    ],
  },
  { key: 'cartro-normal', category: 'cartrons', name: 'Cartró normal', priceCents: 1200, art: 'product-cartro-normal', station: 'cartrons' },
  { key: 'cartro-especial', category: 'cartrons', name: 'Cartró especial', priceCents: 500, art: 'product-cartro-especial', station: 'cartrons' },
];

/** A stock item as the mock keeps it: its count (absent: not counted, it limits nothing). */
export interface MockStockItem {
  readonly id: string;
  readonly name: string;
  readonly remaining?: number;
}

/** What takes from a stock item: a product's variant, or an option of one of its groups (by their keys). */
type StockSpecLink = { readonly entry: string; readonly variant: string } | { readonly entry: string; readonly group: string; readonly option: string };

/** Comandes's staging stock items: Nestea 25 (provisional), Red Bull 48 (the organizers' sheet). */
const STOCK: readonly { readonly key: keyof typeof SEED.stock; readonly name: string; readonly count: number; readonly links: readonly StockSpecLink[] }[] = [
  {
    key: 'nestea',
    name: 'Nestea',
    count: 25,
    links: [
      { entry: 'refresc', variant: 'nestea' },
      { entry: 'combinat', group: 'amb-que', option: 'nestea' },
    ],
  },
  {
    key: 'redBull',
    name: 'Red Bull',
    count: 48,
    links: [
      { entry: 'refresc', variant: 'red-bull' },
      { entry: 'combinat', group: 'amb-que', option: 'red-bull' },
    ],
  },
];

/** The seeded stock items with their starting counts. */
export function seedStock(): MockStockItem[] {
  return STOCK.map((item) => ({ id: SEED.stock[item.key], name: item.name, remaining: item.count }));
}

const variantId = (spec: EntrySpec, key: string): string => seedId('var', spec.variants === undefined ? spec.key : `${spec.key}:${key}`);
const optionId = (entry: string, group: string, key: string): string => seedId('opt', `${entry}:${group}:${key}`);

function stockLinkOf(link: (spec: StockSpecLink) => boolean): StockLink | undefined {
  const item = STOCK.find((candidate) => candidate.links.some(link));
  return item === undefined ? undefined : { stockItemId: SEED.stock[item.key], quantity: 1 };
}

function entryOf(spec: EntrySpec, index: number, illustration: (name: string) => Illustration): MenuEntry {
  const variantPicks: readonly VariantSpec[] = spec.variants ?? [[spec.key, spec.name, null]];
  const variants: MenuVariant[] = variantPicks.map(([key, name, art]) => {
    // A single variant takes the product's key, so the card entries' variant ids read `var_…` of their key.
    const stockLink = stockLinkOf((link) => link.entry === spec.key && 'variant' in link && link.variant === key);
    return {
      id: variantId(spec, key),
      name,
      priceCents: spec.priceCents,
      ...(art === null ? {} : { illustration: illustration(art) }),
      ...(stockLink === undefined ? {} : { stockLink }),
    };
  });
  const optionGroups: MenuOptionGroup[] = (spec.groups ?? []).map((group) => ({
    id: seedId('grp', `${spec.key}:${group.key}`),
    name: group.name,
    min: group.min,
    ...(group.max === undefined ? {} : { max: group.max }),
    options: group.options.map(([key, name, delta, art]) => {
      const stockLink = stockLinkOf((link) => link.entry === spec.key && 'option' in link && link.group === group.key && link.option === key);
      return {
        id: optionId(spec.key, group.key, key),
        name,
        priceDeltaCents: delta,
        soldOut: false,
        ...(art === null ? {} : { illustration: illustration(art) }),
        ...(stockLink === undefined ? {} : { stockLink }),
      };
    }),
  }));
  return {
    id: seedId('ent', spec.key),
    productId: seedId('prd', spec.key),
    categoryId: seedId('cat', spec.category),
    stationId: STATIONS[spec.station ?? 'barra'],
    name: spec.name,
    ...(spec.description === undefined ? {} : { description: spec.description }),
    alcohol: spec.alcohol ?? false,
    vatRate: 10,
    allowNotes: false,
    customerVisible: true,
    sortOrder: index,
    availability: { kind: 'available' },
    variants,
    optionGroups,
    combinations: (spec.combinations ?? []).map((combination) => ({
      id: seedId('cmb', `${spec.key}:${combination.art}`),
      optionIds: combination.options.map((pick) => {
        const [group = '', key = ''] = pick.split(':');
        return optionId(spec.key, group, key);
      }),
      illustration: illustration(combination.art),
      name: combination.name,
    })),
    illustration: illustration(spec.art),
    updatedAt: TIME,
  };
}

/**
 * The seeded menu as stored, with its illustrations and icons served by the mock at `origin`: the variants' and
 * options' stock links, but not what they show from them (`soldOut`, `remaining`) nor the quick picks, which the
 * event works out as it reads the menu (stock.ts).
 */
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
