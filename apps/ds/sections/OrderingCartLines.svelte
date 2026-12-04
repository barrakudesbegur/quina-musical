<!--
  The Cistella's lines (apps/player/ordering/components/CartLine.svelte; the user's pick (b), 4 Dec: "One row, tap the
  item to change it"): one row each, the item (a button that opens the product page when the line has choices), the
  stepper, the total, a thin rule between them; at a 390 px and a 360 px phone's column, with the long names («Palitos,
  fuet i formatge», «Vodka Red Bull» with its note), and every state under the row: a problem with its fix, its red
  ring (the order button pointing at it), a price changed, a card carried on past a Quina. Captions in English; the
  specimens' words are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { MenuEntry } from '../../../packages/comandes/index.ts';
  import CartLine from '../../player/ordering/components/CartLine.svelte';
  import type { CartLine as Line, CartLineView } from '../../player/ordering/logic/cart.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import cartro from '../stickers/product-cartro-normal.svg';
  import patates from '../stickers/product-patates-xips.svg';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  const AT = '2026-12-04T12:00:00.000Z';
  const entry = (id: string, name: string, cents: number, extra: Partial<MenuEntry> = {}): MenuEntry => ({
    id,
    productId: `prd_${id}`,
    categoryId: 'cat',
    stationId: 'sta',
    name,
    alcohol: false,
    sortOrder: 0,
    vatRate: 10,
    allowNotes: false,
    customerVisible: true,
    combinations: [],
    optionGroups: [],
    updatedAt: AT,
    availability: { kind: 'available' },
    variants: [{ id: `var_${id}`, name, priceCents: cents }],
    ...extra,
  });
  const BIRRA = entry('birra', 'Birra', 250, {
    alcohol: true,
    variants: [
      { id: 'var_estrella', name: 'Estrella', priceCents: 250 },
      { id: 'var_daura', name: 'Daura', priceCents: 250 },
    ],
  });
  const COMBINAT = entry('combinat', 'Combinat', 600, { alcohol: true, allowNotes: true });
  const PALITOS = entry('palitos', 'Palitos, fuet i formatge', 400);
  const AIGUA = entry('aigua', 'Aigua', 150);
  const CARTRO = entry('cartro', 'Cartró normal', 600);

  const art = (url: string) => ({ level: 'product' as const, illustration: { url, mediaType: 'image/svg+xml' as const } });
  const view = (id: string, e: MenuEntry, quantity: number, sticker: string | null, extra: Partial<CartLineView> = {}): CartLineView => {
    const variant = e.variants[0];
    const cents = variant?.priceCents ?? 0;
    const line: Line = { id, menuEntryId: e.id, variantId: variant?.id ?? '', optionIds: [], quantity, note: null, seenUnitCents: cents };
    return {
      line,
      entry: e,
      unitCents: cents,
      totalCents: cents * quantity,
      previousUnitCents: null,
      illustration: sticker === null ? { level: 'placeholder' } : art(sticker),
      issue: null,
      card: false,
      lineName: null,
      otherPicks: [],
      priceLabel: null,
      relabel: null,
      ...extra,
    };
  };
  const estrella = view('a', BIRRA, 2, cervesa, { lineName: { one: 'Estrella', other: 'Estrelles' } });
  const vodka = view('b', COMBINAT, 1, combinat, {
    lineName: { one: 'Vodka Red Bull', other: 'Vodkes Red Bull' },
    line: { id: 'b', menuEntryId: COMBINAT.id, variantId: 'var_combinat', optionIds: [], quantity: 1, note: 'sense gel', seenUnitCents: 600 },
  });
  const gintonic = view('c', COMBINAT, 1, ginTonica, { lineName: { one: 'Gintònic', other: 'Gintònics' } });
  const palitos = view('d', PALITOS, 3, patates);
  const aigua = view('e', AIGUA, 1, null);
  const LINES = [aigua, estrella, gintonic, vodka, palitos];

  const soldOut = view('f', PALITOS, 1, patates, { issue: { kind: 'soldOut' }, totalCents: 0 });
  const changed = view('g', AIGUA, 2, null, { previousUnitCents: 120 });
  const carried = view('h', CARTRO, 1, cartro, { card: true, priceLabel: 'Des de la Quina 4', relabel: { from: 'Des de la Quina 3', to: 'Des de la Quina 4', price: 'lower' } });

  const noop = (): void => {
    // the specimen changes nothing
  };
</script>

{#snippet list(lines: readonly CartLineView[], ringed: string | null = null)}
  <div class="ds-cart-lines__list">
    {#each lines as l (l.line.id)}
      <div class="ds-cart-lines__line">
        <CartLine view={l} cart={lines.map((x) => x.line)} refused={null} max={20} locked={false} ring={ringed === l.line.id} onquantity={noop} onfix={noop} />
      </div>
    {/each}
  </div>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="cart-lines">
  <h2 id="cart-lines">Comandes · the Cistella’s lines (CartLine)</h2>
  <p class="ds-prose">
    One row each (the user’s (b)): the item (sticker, the line name with the «18» sign and a gold pencil when it has
    choices, the generic name and the other picks faded under it) is one button, «Canvia Estrella», that opens the
    product page; then the stepper (− at 1 is the bin) and the total, never cut. The name keeps two lines at most, then
    an ellipsis. A thin rule between the lines.
  </p>
  <div class="ds-gallery__grid ds-cart-lines__grid">
    {#snippet w390()}<div class="ds-cart-lines__column" style:inline-size="350px">{@render list(LINES)}</div>{/snippet}
    {@render cell('five lines at a 390 px phone’s column (350 px)', w390)}
    {#snippet w360()}<div class="ds-cart-lines__column" style:inline-size="320px">{@render list(LINES)}</div>{/snippet}
    {@render cell('the same at 360 px (320 px): the long names wrap to two lines, then an ellipsis', w360)}
    {#snippet states()}<div class="ds-cart-lines__column" style:inline-size="350px">{@render list([soldOut, changed, carried])}</div>{/snippet}
    {@render cell('under the row: sold out with «Treu-ho»; a price changed (struck over the new); a card carried on past a Quina', states)}
    {#snippet ring()}<div class="ds-cart-lines__column" style:inline-size="350px">{@render list([soldOut], 'f')}</div>{/snippet}
    {@render cell('ringed red: the order button tapped while this line can’t be ordered (1 s)', ring)}
  </div>
</section>

<style>
  @layer app {
    .ds-cart-lines__grid {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
    }

    .ds-cart-lines__column {
      max-inline-size: 100%;
      padding: var(--space-2);
      border-radius: var(--radius-md);
      background: var(--color-sheet, var(--color-surface));
    }

    .ds-cart-lines__line + .ds-cart-lines__line {
      border-block-start: 2px solid var(--color-divider);
    }
  }
</style>
