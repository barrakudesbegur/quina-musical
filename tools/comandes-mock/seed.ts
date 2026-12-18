// The mock's seeded event: the Quina's real menu as comandes's staging has it (comandes 18b3e12's
// apps/api/src/seed/quina.ts: three categories, D495: «Begudes» with the soft drinks, the beers, the wine, Combinat with
// the spirits and the mixers and their named combinations, and Xarrup; «Menjar» with its variants; «Cartrons» with the
// two card entries, at the «Cartrons» station, which prepares nothing),
// with the line names comandes 6aebd48's seed gives them (ADR 0011: «Estrella» / «Estrelles», «Bikini de pernil»,
// «Gintònic» / «Gintònics»; Crispetes and Palitos with none, so they read as their product's name, as the real ones do),
// the shared stock items (Nestea 25 and Red Bull 48, each sold as a Refresc and as a Combinat's mixer), and the
// Quina's venue map (25 tables A1–E5 in five long tables, the prizes, the stage and the bar), with stable ids (SEED).
// The seller is a placeholder: no real NIF or address.
import type {
  Illustration,
  LegalTexts,
  LineName,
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
  /**
   * The Quina's 25 tables: five-character Crockford ids (D406) with their labels, column by column (A–E, left to
   * right), each from row 1 (the top) to 5. The e2e uses `k7m2q` (B3) and `3hx9d` (D4).
   */
  tables: {
    c2n8w: 'A1', '7fq3k': 'A2', h4s9b: 'A3', x2d6m: 'A4', '5tv8r': 'A5',
    q8w3e: 'B1', m6c9t: 'B2', k7m2q: 'B3', '9zh5n': 'B4', b4r7x: 'B5',
    v6k2s: 'C1', e9p4g: 'C2', '4nw7c': 'C3', t5y3h: 'C4', z8b6q: 'C5',
    '2rm9f': 'D1', g3x5w: 'D2', p7e2v: 'D3', '3hx9d': 'D4', w4t8k: 'D5',
    '8sd3y': 'E1', n5g7a: 'E2', y2q9m: 'E3', f6z4p: 'E4', j3c7d: 'E5',
  },
} as const;

/** The products a secret key's scope names: the two card types (scopes name products, not entries). */
export const SECRET_KEY_PRODUCTS: readonly string[] = [SEED.cards.normal.productId, SEED.cards.special.productId];

/** A variant: its key (stable within its product), its name, its illustration's file name, its line name. */
type VariantSpec = readonly [key: string, name: string, art: string | null, lineName?: LineName];

interface EntrySpec {
  readonly key: string;
  readonly category: (typeof CATEGORIES)[number]['key'];
  readonly name: string;
  /** Its card's colour family, when not its category's. quina reads it and doesn't use it. */
  readonly tone?: Tone;
  readonly priceCents: number;
  readonly description?: string;
  readonly alcohol?: boolean;
  readonly art: string;
  /** What one of it is called on orders when no variant, option or combination names the pick (absent: its name). */
  readonly lineName?: LineName;
  readonly station?: keyof typeof STATIONS;
  readonly variants?: readonly VariantSpec[];
  readonly groups?: readonly {
    readonly key: string;
    readonly name: string;
    readonly min: number;
    readonly max?: number;
    /** Each option's key, name, price change, illustration and line name. */
    readonly options: readonly (readonly [key: string, name: string, deltaCents: number, art: string | null, lineName?: LineName])[];
  }[];
  /**
   * Named combinations, in their order (the default quick picks follow it, labelled with the line name's singular):
   * their options by `group:key`.
   */
  readonly combinations?: readonly { readonly lineName: LineName; readonly options: readonly string[]; readonly art: string }[];
}

/**
 * The menu's three categories, in this order (the organizers, D495; comandes 18b3e12 merged Refrescs, Cerveses,
 * Combinats and Xarrups into «Begudes», whose icon is the glass, which reads as any drink).
 */
const CATEGORIES = [
  { key: 'begudes', name: 'Begudes', tone: 'drink', icon: 'icon-copa' },
  { key: 'menjar', name: 'Menjar', tone: 'food', icon: null },
  { key: 'cartrons', name: 'Cartrons', tone: 'card', icon: null },
] as const;

/** A product's own colour family, when not its category's (comandes's: the beers and the spirits inside «Begudes»). */
type Tone = 'beer' | 'mix';

/**
 * The spirits, one list for Combinat's «Alcohol» (their bottles) and Xarrup's «Què?» (their shots): each one's key,
 * name, and how it reads inside a line name («Combinat de ginebra», «Xarrup de Jäger»).
 */
const SPIRITS = [
  ['ginebra', 'Ginebra', 'ginebra'],
  ['rom', 'Rom', 'rom'],
  ['vodka', 'Vodka', 'vodka'],
  ['jager', 'Jäger', 'Jäger'],
  ['whisky', 'Whisky', 'whisky'],
] as const;

/** A line name and its plural. */
const named = (one: string, other: string): LineName => ({ one, other });
/** A name that reads the same for any count: «2 × Patates Ruedas». */
const same = (name: string): LineName => ({ one: name, other: name });

/** The spirits as one product's options, each named from the product: «Combinat de rom» / «Combinats de rom». */
const spirits = (drawing: 'combinat' | 'xarrup', product: LineName) =>
  SPIRITS.map(
    ([key, name, inName]) =>
      [key, name, 0, `option-${drawing}-${key}`, named(`${product.one} de ${inName}`, `${product.other} de ${inName}`)] as const,
  );

/** Comandes's staging menu, in its order (18b3e12: Vi blanc with the beers, before Combinat). */
const ENTRIES: readonly EntrySpec[] = [
  { key: 'aigua', category: 'begudes', name: 'Aigua', priceCents: 150, art: 'product-aigua', lineName: named('Aigua', 'Aigües') },
  {
    key: 'refresc',
    category: 'begudes',
    name: 'Refresc',
    priceCents: 200,
    art: 'product-refresc',
    lineName: named('Refresc', 'Refrescos'),
    variants: [
      ['fanta-llimona', 'Fanta Llimona', 'variant-refresc-fanta-llimona', named('Fanta de llimona', 'Fantes de llimona')],
      ['fanta-taronja', 'Fanta Taronja', 'variant-refresc-fanta-taronja', named('Fanta de taronja', 'Fantes de taronja')],
      ['coca-cola', 'Coca-Cola', 'variant-refresc-coca-cola', named('Coca-Cola', 'Coca-Coles')],
      ['coca-cola-zero', 'Coca-Cola Zero', 'variant-refresc-coca-cola-zero', named('Coca-Cola Zero', 'Coca-Coles Zero')],
      ['nestea', 'Nestea', 'variant-refresc-nestea', named('Nestea', 'Nestees')],
      ['aquarius', 'Aquarius', 'variant-refresc-aquarius', same('Aquarius')],
      ['red-bull', 'Red Bull', 'variant-refresc-red-bull', named('Red Bull', 'Red Bulls')],
    ],
  },
  {
    key: 'clara',
    category: 'begudes',
    name: 'Clara',
    tone: 'beer',
    priceCents: 250,
    alcohol: true,
    art: 'product-clara',
    lineName: named('Clara', 'Clares'),
  },
  {
    key: 'birra',
    category: 'begudes',
    name: 'Birra',
    tone: 'beer',
    priceCents: 250,
    alcohol: true,
    art: 'product-cervesa',
    lineName: named('Birra', 'Birres'),
    variants: [
      ['estrella', 'Estrella', 'variant-birra-estrella', named('Estrella', 'Estrelles')],
      ['daura', 'Daura', 'variant-birra-daura', named('Daura', 'Daures')],
    ],
  },
  {
    key: 'vi-blanc',
    category: 'begudes',
    name: 'Vi blanc',
    tone: 'beer',
    priceCents: 300,
    alcohol: true,
    art: 'product-vi-blanc',
    lineName: named('Vi blanc', 'Vins blancs'),
  },
  {
    key: 'combinat',
    category: 'begudes',
    name: 'Combinat',
    tone: 'mix',
    priceCents: 500,
    alcohol: true,
    art: 'product-combinat',
    lineName: named('Combinat', 'Combinats'),
    groups: [
      { key: 'alcohol', name: 'Alcohol', min: 1, max: 1, options: spirits('combinat', named('Combinat', 'Combinats')) },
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
      { lineName: named('Gintònic', 'Gintònics'), options: ['alcohol:ginebra', 'amb-que:tonica'], art: 'combination-combinat-gin-tonica' },
      { lineName: named('Roncola', 'Roncoles'), options: ['alcohol:rom', 'amb-que:coca-cola'], art: 'combination-combinat-rom-coca-cola' },
      {
        lineName: named('Vodka llimona', 'Vodkes llimona'),
        options: ['alcohol:vodka', 'amb-que:fanta-llimona'],
        art: 'combination-combinat-vodka-fanta-llimona',
      },
      { lineName: named('Whisky-cola', 'Whisky-coles'), options: ['alcohol:whisky', 'amb-que:coca-cola'], art: 'combination-combinat-whisky-coca-cola' },
      {
        lineName: named('Vodka Red Bull', 'Vodkes Red Bull'),
        options: ['alcohol:vodka', 'amb-que:red-bull'],
        art: 'combination-combinat-vodka-red-bull',
      },
      {
        lineName: named('Jäger Red Bull', 'Jägers Red Bull'),
        options: ['alcohol:jager', 'amb-que:red-bull'],
        art: 'combination-combinat-jager-red-bull',
      },
    ],
  },
  {
    key: 'xarrup',
    category: 'begudes',
    name: 'Xarrup',
    tone: 'mix',
    priceCents: 200,
    alcohol: true,
    art: 'product-xarrup',
    lineName: named('Xarrup', 'Xarrups'),
    groups: [{ key: 'que', name: 'Què?', min: 1, max: 1, options: spirits('xarrup', named('Xarrup', 'Xarrups')) }],
  },
  {
    key: 'patates-xips',
    category: 'menjar',
    name: 'Patates xips',
    priceCents: 150,
    art: 'product-patates-xips',
    lineName: same('Patates xips'),
    variants: [
      ['ruedas', 'Ruedas', 'variant-patates-xips-ruedas', same('Patates Ruedas')],
      ['caseras', 'Caseras', 'product-patates-xips', same('Patates Caseras')],
    ],
  },
  {
    key: 'fruits-secs',
    category: 'menjar',
    name: 'Barreja de fruits secs',
    priceCents: 100,
    art: 'product-fruits-secs',
    lineName: named('Barreja de fruits secs', 'Barreges de fruits secs'),
  },
  // No line name: the product's name, with no plural of its own («2 × Crispetes»), as comandes's same('Crispetes').
  { key: 'crispetes', category: 'menjar', name: 'Crispetes', priceCents: 100, art: 'product-crispetes' },
  {
    key: 'palitos-fuet-formatge',
    category: 'menjar',
    name: 'Palitos, fuet i formatge',
    priceCents: 400,
    art: 'product-palitos-fuet-formatge',
  },
  {
    key: 'bikini',
    category: 'menjar',
    name: 'Bikini',
    priceCents: 350,
    art: 'product-bikini',
    lineName: named('Bikini', 'Bikinis'),
    variants: [
      ['pernil', 'Pernil', 'variant-bikini-pernil', named('Bikini de pernil', 'Bikinis de pernil')],
      ['formatge', 'Formatge', 'variant-bikini-formatge', named('Bikini de formatge', 'Bikinis de formatge')],
      ['nutella', 'Nutella', 'variant-bikini-nutella', named('Bikini de Nutella', 'Bikinis de Nutella')],
      ['pernil-i-formatge', 'Pernil i formatge', 'product-bikini', named('Bikini de pernil i formatge', 'Bikinis de pernil i formatge')],
    ],
  },
  {
    key: 'cartro-normal',
    category: 'cartrons',
    name: 'Cartró normal',
    priceCents: 1500,
    art: 'product-cartro-normal',
    lineName: named('Cartró normal', 'Cartrons normals'),
    station: 'cartrons',
  },
  {
    key: 'cartro-especial',
    category: 'cartrons',
    name: 'Cartró especial',
    priceCents: 500,
    art: 'product-cartro-especial',
    lineName: named('Cartró especial', 'Cartrons especials'),
    station: 'cartrons',
  },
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
  const variants: MenuVariant[] = variantPicks.map(([key, name, art, lineName]) => {
    // A single variant takes the product's key, so the card entries' variant ids read `var_…` of their key.
    const stockLink = stockLinkOf((link) => link.entry === spec.key && 'variant' in link && link.variant === key);
    return {
      id: variantId(spec, key),
      name,
      priceCents: spec.priceCents,
      ...(art === null ? {} : { illustration: illustration(art) }),
      ...(lineName === undefined ? {} : { lineName }),
      ...(stockLink === undefined ? {} : { stockLink }),
    };
  });
  const optionGroups: MenuOptionGroup[] = (spec.groups ?? []).map((group) => ({
    id: seedId('grp', `${spec.key}:${group.key}`),
    name: group.name,
    min: group.min,
    ...(group.max === undefined ? {} : { max: group.max }),
    options: group.options.map(([key, name, delta, art, lineName]) => {
      const stockLink = stockLinkOf((link) => link.entry === spec.key && 'option' in link && link.group === group.key && link.option === key);
      return {
        id: optionId(spec.key, group.key, key),
        name,
        priceDeltaCents: delta,
        soldOut: false,
        ...(art === null ? {} : { illustration: illustration(art) }),
        ...(lineName === undefined ? {} : { lineName }),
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
    ...(spec.tone === undefined ? {} : { tone: spec.tone }),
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
      lineName: combination.lineName,
    })),
    illustration: illustration(spec.art),
    ...(spec.lineName === undefined ? {} : { lineName: spec.lineName }),
    updatedAt: TIME,
  };
}

/** An icon of comandes's design folder (`icons/<name>.svg`), as the mock at `origin` serves it. */
export function iconAt(origin: string, name: string): Illustration {
  return { url: `${origin}/icons/${name}.svg`, mediaType: 'image/svg+xml' };
}

/**
 * The seeded menu as stored, with its illustrations and icons served by the mock at `origin`: the variants' and
 * options' stock links, but not what they show from them (`soldOut`, `remaining`) nor the quick picks, which the
 * event works out as it reads the menu (stock.ts).
 */
export function seedMenu(origin: string): Menu {
  const illustration = (name: string): Illustration => ({ url: `${origin}/illustrations/${name}.svg`, mediaType: 'image/svg+xml' });
  return {
    categories: CATEGORIES.map((category, index) => ({
      id: seedId('cat', category.key),
      name: category.name,
      sortOrder: index,
      tone: category.tone,
      ...(category.icon === null ? {} : { icon: iconAt(origin, category.icon) }),
    })),
    entries: ENTRIES.map((spec, index) => entryOf(spec, index, illustration)),
  };
}

/**
 * The venue map, in map units (from its top-left corner, x to the right and y down): 360 wide, 388 high. A table's
 * `x`, `y` is its centre: column A's is at x 40 and each next column 70 to the right (tables 56 wide, 14 apart); row
 * 1's at y 90 and each next row 52 lower, a table's height, so a column's five tables touch: one long table.
 */
const MAP = { width: 360, height: 388 } as const;
const GRID = { columns: 'ABCDE', firstX: 40, stepX: 70, firstY: 90, stepY: 52 } as const;
const TABLE = { shape: 'rect', width: 56, height: 52, rotation: 0 } as const;

/** The landmarks, each a band (its centre and its size): «Premis» and «Escenari» above the tables, «Barra» below. */
const LANDMARKS = [
  { key: 'premis', label: 'Premis', icon: 'prizes', x: 92, y: 28, width: 168, height: 40 },
  { key: 'escenari', label: 'Escenari', icon: 'stage', x: 268, y: 28, width: 168, height: 40 },
  { key: 'barra', label: 'Barra', icon: 'bar', x: 180, y: 360, width: 344, height: 40 },
] as const;

/** A table's centre from its label: its column's letter and its row's number («B3»: x 110, y 194). */
function centreOf(label: string): { readonly x: number; readonly y: number } {
  const column = GRID.columns.indexOf(label.charAt(0));
  const row = Number(label.slice(1)) - 1;
  return { x: GRID.firstX + GRID.stepX * column, y: GRID.firstY + GRID.stepY * row };
}

/** The table list as comandes serves it (`GET …/tables`): sorted by label, no areas, and the venue map, version 1. */
export function seedTables(): Tables {
  const tables = Object.entries(SEED.tables);
  return {
    tables: tables.map(([id, label]) => ({ id, label })).toSorted((a, b) => a.label.localeCompare(b.label, 'ca')),
    areas: [],
    version: 1,
    map: {
      ...MAP,
      tables: tables.map(([id, label]) => ({ id, ...TABLE, ...centreOf(label) })),
      landmarks: LANDMARKS.map(({ key, ...landmark }) => ({ id: seedId('lmk', key), ...landmark })),
      areas: [],
    },
  };
}

/** The event's public info, as the mock starts: open, ordering not paused. */
/** The placeholder seller: no real NIF or address. */
const MOCK_SELLER = {
  name: 'Associació de prova (mock)',
  taxId: 'G00000000',
  address: 'Carrer de prova 1, 00000 Lloc de prova',
  email: 'comandes@example.org',
  privacyUrl: 'https://example.org/privacitat',
} as const;

/**
 * The event's legal texts as comandes c84b762 serves them (`GET …/legal`): who sells and the terms («sale», the seller's
 * facts first), and the privacy policy («privacy»); the placeholder seller, as the event's.
 */
export function seedLegal(): LegalTexts {
  const seller = MOCK_SELLER;
  return {
    documents: [
      {
        id: 'sale',
        title: 'Qui ven',
        language: 'ca',
        updatedOn: '2026-12-04',
        blocks: [
          {
            type: 'facts',
            items: [
              { label: 'Nom', spans: [{ text: seller.name }] },
              { label: 'NIF', spans: [{ text: seller.taxId }] },
              { label: 'Adreça', spans: [{ text: seller.address }] },
              { label: 'Contacte', spans: [{ text: seller.email, href: `mailto:${seller.email}` }] },
            ],
          },
          { type: 'heading', text: 'Condicions de venda' },
          { type: 'paragraph', spans: [{ text: 'Els preus inclouen l’IVA. ' }, { text: 'No hi ha dret de desistiment:', strong: true }, { text: ' és menjar i beguda per consumir ara.' }] },
          { type: 'list', items: [[{ text: 'Pots pagar amb el mòbil o en rebre-ho.' }], [{ text: 'No venem alcohol a menors de 18 anys.' }]] },
          { type: 'paragraph', spans: [{ text: 'Text de prova del mock: el real el dona comandes.' }], note: true },
        ],
      },
      {
        id: 'privacy',
        title: 'Privadesa',
        language: 'ca',
        updatedOn: '2026-12-04',
        blocks: [
          { type: 'paragraph', spans: [{ text: 'Només guardem el que cal per preparar i lliurar la comanda.' }] },
          { type: 'paragraph', spans: [{ text: 'El text sencer: ' }, { text: 'example.org/privacitat', href: 'https://example.org/privacitat' }] },
        ],
      },
    ],
  };
}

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
    // comandes's default, as on its staging (142fbdc, ADR 0018): what a customer owes past 50 € is collected first.
    payFirst: { mode: 'above', aboveCents: 5000 },
    // comandes 21f4993's default: «Amb què pagaràs?» before ordering and on the order's page.
    askCashAmount: 'always',
    // Only a ceiling since ADR 0018: customers may order anything to pay at the handover (comandes's UNPAID_ORDER_CEILING).
    unpaidOrderLimits: { maxOpenOrders: 10, maxTotalCents: 100_000 },
    seller: MOCK_SELLER,
    notices: {
      ageRestriction: 'No venem alcohol a menors de 18 anys.',
      noWithdrawal: 'No hi ha dret de desistiment.',
      notAnInvoice: 'Això no és una factura.',
    },
    ...(stripe === null ? {} : { stripe: { ...stripe, livemode: false, captureMethod: 'automatic_async' } }),
  };
}
