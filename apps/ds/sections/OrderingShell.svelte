<!--
  The gallery's «Comandes · el marc» section: what the player's ordering shell adds (apps/player/ordering): the
  corners' presets («Info», «Barra») with the bar corner's cart badge (ordering/logic/corner.ts over actions.ts's
  ORDER_BADGE) and the live order pill between them in every moment, compact and as its alert (OrderPill over
  logic/pill.ts's PillView; UX.md § 5.2), the drawers' order banner (OrderBanner), ordering's button presets (ORDER),
  and C5 PageStack live in a sheet: a push
  (`bar-push`), a pop (`bar-pop`) and a replace (`order-sent`), with the title crossfading and each page's scroll kept.
  Captions are English with GLOSSARY.md's terms; the specimens' words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import PageStack from '../../../packages/ui/components/PageStack.svelte';
  import Sheet from '../../../packages/ui/components/Sheet.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import { PLAYER_CORNERS } from '../../player/actions.ts';
  import type { Illustration } from '../../../packages/comandes/index.ts';
  import { ORDER } from '../../player/ordering/actions.ts';
  import OrderPill from '../../player/ordering/components/OrderPill.svelte';
  import OrderBanner from '../../player/ordering/components/OrderBanner.svelte';
  import { barBadgeLook, barCornerLabel, type BarBadge } from '../../player/ordering/logic/corner.ts';
  import { PILL_LOOK, type PillMoment, type PillNews, type PillView, type RingSegment } from '../../player/ordering/logic/pill.ts';
  import { O } from '../../player/ordering/strings.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import cartro from '../stickers/product-cartro-normal.svg';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // ---- the bar corner's badge: only the cart's count (the pill owns the orders) -------------------------------------
  const STATES: { name: string; badge: BarBadge }[] = [
    { name: 'nothing', badge: { kind: 'none' } },
    { name: 'the cart: 3', badge: { kind: 'cart', count: 3 } },
  ];
  let stateAt = $state(1);
  const shown = $derived(STATES[stateAt]?.badge ?? { kind: 'none' });

  // ---- the live order pill in every moment, as logic/pill.ts draws it ------------------------------------------------
  const art = (url: string): Illustration => ({ url, mediaType: 'image/svg+xml' });
  const half = (a: RingSegment['stage'], b: RingSegment['stage']): RingSegment[] => [
    { stage: a, from: 0.02, to: 0.48 },
    { stage: b, from: 0.52, to: 0.98 },
  ];
  const pill = (moment: PillMoment, ring: RingSegment[], extra: Partial<PillView> = {}): PillView => ({
    orderId: moment,
    moment,
    part: false,
    number: '23',
    ...PILL_LOOK[moment],
    sticker: art(cervesa),
    stickerKey: 'a',
    mark: null,
    ring,
    label: moment,
    ...extra,
  });
  /** Each moment's alert: `sticky` for the ones that ask for the player (they stay until looked at, ringing). */
  const PILLS: { name: string; view: PillView; news: PillNews | null; sticky?: boolean }[] = [
    { name: 'awaiting payment', view: pill('toPay', [], { number: '!' }), news: null },
    { name: 'being made', view: pill('making', [{ stage: 'making', from: 0, to: 1 }], { sticker: art(patates), stickerKey: 'b' }), news: null },
    { name: 'part ready, pickup', view: pill('readyPickup', half('done', 'making'), { part: true }), news: { headline: 'Llest: Birra', sub: 'Passa a la barra i digues el 23' }, sticky: true },
    { name: 'ready, delivery', view: pill('readyDelivery', [{ stage: 'done', from: 0, to: 1 }]), news: { headline: 'Llest: Birra', sub: 'T’ho portaran' } },
    { name: 'part on its way', view: pill('onItsWay', half('done', 'making'), { part: true }), news: { headline: 'De camí: Birra', sub: 'Arriba a la taula B3 · Patates, després' } },
    { name: 'handed over', view: pill('handedOver', [], { mark: 'check', sticker: art(cartro), stickerKey: 'c' }), news: null },
    { name: 'cancelled', view: pill('cancelled', [], { mark: 'close' }), news: { headline: 'Comanda 23 cancel·lada', sub: 'La barra diu: s’ha acabat la birra' }, sticky: true },
  ];
  let pillAt = $state(2);
  let alertOn = $state(false);
  let more = $state(0);
  let waiting = $state(0);
  const pillShown = $derived(PILLS[pillAt] ?? PILLS[0]);

  // ---- PageStack ---------------------------------------------------------------------------------------------------
  interface DemoPage {
    readonly key: string;
    readonly title: string;
    readonly rows: number;
  }
  const ROOT: DemoPage = { key: 'root', title: O.cornerBar, rows: 18 };
  const PRODUCT: DemoPage = { key: 'product', title: 'Combinat', rows: 10 };
  const CART: DemoPage = { key: 'cart', title: O.cart, rows: 14 };
  const ORDER_PAGE: DemoPage = { key: 'order', title: O.orderTitle(23), rows: 8 };
  let sheetOpen = $state(false);
  let stack: readonly DemoPage[] = $state.raw([ROOT]);
  const top = $derived(stack.at(-1) ?? ROOT);
  const back = (): void => {
    stack = stack.slice(0, -1);
  };
</script>

<section class="ds-gallery__section" aria-labelledby="ordering-shell">
  <h2 id="ordering-shell">Comandes · the frame: the corners, the presets, PageStack</h2>

  <h3>The corners: «Info» and «Barra» (PLAYER_CORNERS) with the cart's badge (ORDER_BADGE), and the live order pill</h3>
  <div class="ds-ordering-shell__corner-demo">
    <div class="ds-ordering-shell__corners">
      <CornerButton {...PLAYER_CORNERS.info} />
      <CornerButton {...PLAYER_CORNERS.bar} badge={barBadgeLook(shown)} aria-label={barCornerLabel(shown)} />
      {#if pillShown}
        <OrderPill
          view={pillShown.view}
          news={alertOn ? pillShown.news : null}
          {more}
          sticky={pillShown.sticky === true}
          waiting={pillShown.sticky === true ? waiting : 0}
          ringing={pillShown.sticky === true}
          onopen={() => (alertOn = false)}
          onmore={() => (more = 0)}
          onfold={() => (alertOn = false)}
        />
      {/if}
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each STATES as s, i (s.name)}<Button color={i === stateAt ? 'gold' : 'grey'} size="xs" label={s.name} onclick={() => (stateAt = i)} />{/each}
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each PILLS as p, i (p.name)}<Button color={i === pillAt ? 'gold' : 'grey'} size="xs" label={p.name} onclick={() => ((pillAt = i), (alertOn = false))} />{/each}
      <Button color="green" size="xs" label={pillShown?.sticky ? 'the alert (stays until looked at)' : 'the alert (3 s in the app)'} disabled={pillShown?.news === null} onclick={() => (alertOn = !alertOn)} />
      <Button color="navy" size="xs" label="+1" onclick={() => (more = more === 0 ? 1 : 0)} />
      <Button color="navy" size="xs" label="+1 alert waiting" onclick={() => (waiting = waiting === 0 ? 1 : 0)} />
    </div>
    <p class="ds-gallery__note">
      The corner's name: «{barCornerLabel(shown)}». The pill sits in «+ Cartró»'s slot and takes its place while an order
      is live: the line's sticker in its status ring (green: ready or on its way; running orange dashes: being made), the
      number in Londrina and one glyph (bell: collect it; table: it's brought; ›: on its way; ✓: handed over), as wide and
      tall as the room between the corner discs (58 px tall; 144 px wide at 360). An order's event opens the alert: the
      same shape grows above the corners (order-pill-grow, 380 ms on a gentle spring; the words fade in halfway). A pickup
      ready and the bar's cancel ask for the player: the alert stays until they look, its ring pulsing while the sound
      repeats (order-pill-ringing), with «+1» on the sticker when more wait. The rest is news: it folds back after 3 s
      (order-pill-fold, 260 ms).
    </p>
  </div>

  <h3>The drawers' order banner: information, not a button</h3>
  <div class="ds-gallery__grid">
    {#snippet bn()}
      <OrderBanner banner={{ view: pill('readyPickup', half('done', 'making'), { part: true }), title: 'Comanda 23 · Llest: Birra', sub: 'Passa a la barra i digues el 23', link: 'Veure la comanda 23' }} onopen={() => undefined} />
    {/snippet}
    {@render cell('OrderBanner in a drawer’s banner slot: flat (no 3D edge, no press), a green leading edge, the sticker in its ring, and «Veure ›» as its only action', bn)}
  </div>

  <h3>Ordering's button presets (ORDER)</h3>
  <div class="ds-gallery__grid">
    {#snippet b1()}<Button {...ORDER.add} label={O.add('8,00 €')} />{/snippet}
    {@render cell('ORDER.add: «+», «Afegeix · 8,00 €»', b1)}
    {#snippet b2()}<Button {...ORDER.choose} />{/snippet}
    {@render cell('ORDER.choose: «Tria ▸»', b2)}
    {#snippet b3()}<Button {...ORDER.pay} label={O.orderPay('7,50 €')} />{/snippet}
    {@render cell('ORDER.pay: «Demana i paga 7,50 €»', b3)}
    {#snippet b4()}<Button {...ORDER.pay} label={O.paying} busy />{/snippet}
    {@render cell('ORDER.pay, busy: «Pagant»', b4)}
    {#snippet b5()}<Button {...ORDER.orderLater} label={O.orderLater('2,50 €')} />{/snippet}
    {@render cell('ORDER.orderLater: «Demana · 2,50 €», «Pagues en rebre-ho»', b5)}
    {#snippet b6()}<Button {...ORDER.reorder} />{/snippet}
    {@render cell('ORDER.reorder: «Repeteix»', b6)}
    {#snippet b7()}<Button {...ORDER.reorderAgain} />{/snippet}
    {@render cell('ORDER.reorderAgain: «Torna a demanar»', b7)}
    {#snippet b9()}<Button {...ORDER.cancelYes} />{/snippet}
    {@render cell('ORDER.cancelYes: the cancel Dialog’s «Sí, cancel·la-la»', b9)}
    {#snippet b10()}<Button {...ORDER.cancelNo} />{/snippet}
    {@render cell('ORDER.cancelNo: «No, la vull», the safe one, focused', b10)}
    {#snippet b11()}<TextLink label={O.addTheCard} aria-haspopup="dialog" />{/snippet}
    {@render cell('«Afegeix el cartró» after a card’s handover (Q8): a TextLink on the card’s line, no sub (the user, 3 Dec: "make it a link button")', b11)}
    {#snippet b12()}<Button {...ORDER.seeMenu} />{/snippet}
    {@render cell('ORDER.seeMenu: an empty Comandes', b12)}
    {#snippet b13()}<Button {...ORDER.retry} />{/snippet}
    {@render cell('ORDER.retry: «Torna-ho a provar» on a list that didn’t load', b13)}
  </div>

  <h3>C5 · PageStack: pages inside one sheet</h3>
  <div class="ds-gallery__grid">
    {#snippet ps()}<Button color="navy" size="s" label="Obre la barra" onclick={() => ((stack = [ROOT]), (sheetOpen = true))} />{/snippet}
    {@render cell('a push slides the new page in from the right over the old one (28 % left, under an ink veil); ‹, Esc or the back gesture pop it; a replace lifts the old page away as the new one rises (order-sent); each page keeps its scroll', ps)}
  </div>
  {#if sheetOpen}
    <Sheet title={top.title} closeLabel={O.cornerBar} backLabel="Enrere" onback={stack.length > 1 ? back : undefined} onclose={() => (sheetOpen = false)}>
      <PageStack pages={stack}>
        {#snippet page(item)}
          <div class="ds-ordering-shell__actions">
            {#if item.key === 'root'}
              <Button color="navy" size="s" label="Producte ›" onclick={() => (stack = [...stack, PRODUCT])} />
              <Button color="orange" size="s" label="Cistella ›" onclick={() => (stack = [...stack, CART])} />
            {:else if item.key === 'product'}
              <Button color="orange" size="s" label="Afegeix (torna)" onclick={back} />
            {:else if item.key === 'cart'}
              <Button color="green" size="s" label="Demana (replace)" onclick={() => (stack = [ROOT, ORDER_PAGE])} />
            {/if}
          </div>
          {#each Array.from({ length: item.rows }, (_, i) => i) as row (row)}<p class="ds-ordering-shell__row">{item.title} · {row + 1}</p>{/each}
        {/snippet}
      </PageStack>
    </Sheet>
  {/if}
</section>

<style>
  @layer app {
  .ds-ordering-shell__corner-demo {
    display: grid;
    gap: var(--space-3);
  }

  /* A 360 px phone's bottom: the fixed corners and pill are placed in it (contain: layout), the pill's alert as wide as
     this column. */
  .ds-ordering-shell__corners {
    --player-column: 22.5rem;
    position: relative;
    contain: layout paint;
    max-width: 22.5rem;
    height: 13rem;
    border: var(--line-width-thin, 2px) dashed var(--color-text-muted);
    border-radius: var(--radius-md);
    background: var(--color-bg);
  }

  .ds-ordering-shell__buttons,
  .ds-ordering-shell__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .ds-ordering-shell__row {
    margin: 0;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.06);
  }
  }
</style>
