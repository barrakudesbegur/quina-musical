// What a customer picks from the menu as it is now, and what it must cost: worked out here from the menu's prices, apart
// from quina's and comandes's own pricing, so the soak checks both.
import type { Menu, MenuEntry, OrderLineInput } from '../../../packages/comandes/index.ts';
import { between, pick, type Random } from './plan.ts';

export interface Cart {
  readonly lines: readonly OrderLineInput[];
  readonly totalCents: number;
  /** Units of each shared stock item it takes. */
  readonly units: ReadonlyMap<string, number>;
  /** Only bingo cards: nobody prepares anything. */
  readonly cardsOnly: boolean;
  /** For the report: product → units and money. */
  readonly sold: readonly { readonly product: string; readonly quantity: number; readonly cents: number }[];
}

export type CartKind =
  /** Drinks, snacks, and cards beside them. */
  | 'mixed'
  | 'cardsOnly'
  /** More than comandes prepares before it's paid (`payFirst`, 50 €). */
  | 'big';

export interface CartRules {
  /** Whether this many more units of an entry with its own count may be ordered. */
  readonly mayTakeLimited: (remaining: number, quantity: number, card: boolean) => boolean;
  /** Whether this many more units of a shared stock item may be ordered. */
  readonly mayTakeStock: (stockItemId: string, units: number) => boolean;
  /** The most it may cost. */
  readonly maxCents: number;
}

function isCard(menu: Menu, entry: MenuEntry): boolean {
  return menu.categories.find((category) => category.id === entry.categoryId)?.tone === 'card' || /^cartr[oó]/iu.test(entry.name);
}

interface Pick {
  readonly line: OrderLineInput;
  readonly unitCents: number;
  readonly name: string;
  readonly units: readonly { readonly stockItemId: string; readonly units: number }[];
}

function pickOf(entry: MenuEntry, quantity: number, random: Random): Pick | null {
  const variants = entry.variants.filter((variant) => variant.soldOut !== true);
  if (variants.length === 0) return null;
  const variant = pick(random, variants);
  let unitCents = variant.priceCents;
  const optionIds: string[] = [];
  const links = [variant.stockLink];
  for (const group of entry.optionGroups) {
    const free = group.options.filter((option) => !option.soldOut);
    if (free.length < group.min) return null;
    for (let index = 0; index < group.min; index += 1) {
      const [option] = free.splice(Math.floor(random() * free.length), 1);
      if (option === undefined) return null;
      optionIds.push(option.id);
      unitCents += option.priceDeltaCents;
      links.push(option.stockLink);
    }
  }
  return {
    line: {
      kind: 'menuEntry',
      menuEntryId: entry.id,
      variantId: variant.id,
      optionIds,
      quantity,
      expectedPriceLabel: entry.priceLabel ?? null,
    },
    unitCents,
    name: entry.variants.length > 1 ? `${entry.name} · ${variant.name}` : entry.name,
    units: links.flatMap((link) => (link === undefined ? [] : [{ stockItemId: link.stockItemId, units: link.quantity * quantity }])),
  };
}

/** A cart of that kind, or null when the menu has nothing for it now. */
export function fillCart(menu: Menu, kind: CartKind, rules: CartRules, random: Random): Cart | null {
  const lines: Pick[] = [];
  const units = new Map<string, number>();
  let totalCents = 0;
  const onSale = menu.entries.filter((entry) => entry.customerVisible && (entry.availability.kind === 'available' || entry.availability.kind === 'limited'));
  const add = (entries: readonly MenuEntry[], quantity: number): boolean => {
    const left = entries.filter((entry) => !lines.some((line) => line.line.menuEntryId === entry.id));
    if (left.length === 0) return false;
    const entry = pick(random, left);
    const { availability } = entry;
    if (availability.kind === 'limited' && !rules.mayTakeLimited(availability.remaining, quantity, isCard(menu, entry))) return false;
    const picked = pickOf(entry, quantity, random);
    if (picked === null) return false;
    const cents = picked.unitCents * quantity;
    if (totalCents + cents > rules.maxCents) return false;
    for (const claim of picked.units) {
      if (!rules.mayTakeStock(claim.stockItemId, (units.get(claim.stockItemId) ?? 0) + claim.units)) return false;
    }
    for (const claim of picked.units) units.set(claim.stockItemId, (units.get(claim.stockItemId) ?? 0) + claim.units);
    lines.push(picked);
    totalCents += cents;
    return true;
  };
  const cards = onSale.filter((entry) => isCard(menu, entry));
  const bar = onSale.filter((entry) => !isCard(menu, entry));
  const few = (max: number): number => Math.floor(between(random, 1, max + 1));
  if (kind === 'cardsOnly') {
    add(cards, few(2));
  } else {
    // Something the bar prepares, always; the stock guard may refuse a pick, so it tries a few times.
    for (let attempt = 0; attempt < 6 && lines.length === 0; attempt += 1) add(bar, few(3));
    if (lines.length === 0) return null;
    if (random() < 0.4) add(cards, few(2));
    while (random() < 0.45 && lines.length < 4) add(bar, few(2));
    // Past 50 €, whatever the prices are tonight.
    for (let attempt = 0; kind === 'big' && totalCents <= 5500 && attempt < 40; attempt += 1) add(onSale, 6);
  }
  if (lines.length === 0) return null;
  return {
    lines: lines.map((line) => line.line),
    totalCents,
    units,
    cardsOnly: kind === 'cardsOnly',
    sold: lines.map((line) => ({ product: line.name, quantity: line.line.quantity, cents: line.unitCents * line.line.quantity })),
  };
}
