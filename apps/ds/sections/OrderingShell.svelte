<!--
  The gallery's «Comandes · el marc» section: what the player's ordering shell adds (apps/player/ordering): the
  corners' presets («Info», «Barra») with every state of the bar corner as the app draws it (ordering/logic/corner.ts
  over ordering/actions.ts's ORDER_BADGE), ordering's button presets (ORDER), and C5 PageStack live in a sheet: a push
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
  import { ORDER } from '../../player/ordering/actions.ts';
  import { barBadgeLook, barCornerLabel, type BarBadge } from '../../player/ordering/logic/corner.ts';
  import { O } from '../../player/ordering/strings.ts';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // ---- the bar corner's states, as the app draws them --------------------------------------------------------------
  const STATES: { name: string; badge: BarBadge }[] = [
    { name: 'nothing', badge: { kind: 'none' } },
    { name: 'the cart: 3', badge: { kind: 'cart', count: 3 } },
    { name: 'awaiting payment', badge: { kind: 'order', state: 'toPay', number: null, orderId: 'o1' } },
    { name: 'placed: 23', badge: { kind: 'order', state: 'placed', number: 23, orderId: 'o1' } },
    { name: 'ready: 23', badge: { kind: 'order', state: 'ready', number: 23, orderId: 'o1' } },
    { name: 'on its way: 23', badge: { kind: 'order', state: 'onItsWay', number: 23, orderId: 'o1' } },
  ];
  let stateAt = $state(1);
  let kick = $state(0);
  const shown = $derived(STATES[stateAt]?.badge ?? { kind: 'none' });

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

  <h3>The corners: «Info» and «Barra» (PLAYER_CORNERS), the bar's states (ORDER_BADGE)</h3>
  <div class="ds-ordering-shell__corner-demo">
    <div class="ds-ordering-shell__corners">
      <CornerButton {...PLAYER_CORNERS.info} />
      <CornerButton {...PLAYER_CORNERS.bar} badge={barBadgeLook(shown)} {kick} aria-label={barCornerLabel(shown)} />
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each STATES as s, i (s.name)}<Button color={i === stateAt ? 'gold' : 'grey'} size="xs" label={s.name} onclick={() => (stateAt = i)} />{/each}
      <Button color="green" size="xs" label="ready moment (kick)" onclick={() => ((stateAt = 4), (kick += 1))} />
    </div>
    <p class="ds-gallery__note">Its accessible name: «{barCornerLabel(shown)}».</p>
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
    {#snippet b8()}<Button {...ORDER.readyPill} label={O.readyPill(23)} sub={O.pillSubPickup} />{/snippet}
    {@render cell('ORDER.readyPill: the home’s pill and the drawers’ banner', b8)}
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

  .ds-ordering-shell__corners {
    position: relative;
    contain: layout paint;
    height: 10rem;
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
