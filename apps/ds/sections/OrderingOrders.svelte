<!--
  The gallery's «Comandes · the bar drawer's tabs and its orders» section (the user, 5 Dec 2026): the bar drawer's
  «Menú | Comandes» tabs with their icons (the glass, the receipt) and the open orders' count as a badge (B2
  SegmentedControl's `badge`: an orange NumberDisc xs on the option's top-end corner; `tab-badge`), and OrderRow, one
  order in the Comandes tab, in every state: open in «Ara» (a card) and over in «Abans» (a quiet row with «Repeteix»
  beside it), long words and three-figure numbers included. The rows are drawn from OrderRowViews as logic/order-row.ts
  makes them. Captions in English; the words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import type { Illustration } from '../../../packages/comandes/index.ts';
  import { ORDER } from '../../player/ordering/actions.ts';
  import OrderRow from '../../player/ordering/components/OrderRow.svelte';
  import TabPanels from '../../player/ordering/components/TabPanels.svelte';
  import type { OrderRowState, OrderRowView } from '../../player/ordering/logic/order-row.ts';
  import { O } from '../../player/ordering/strings.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import cartro from '../stickers/product-cartro-normal.svg';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // ---- the tabs, as BarDrawer gives them -----------------------------------------------------------------------------
  type BarTabId = 'menu' | 'orders';
  const barTabs = (count: number) =>
    [
      { id: 'menu', label: O.barTabs.menu, icon: 'glass' },
      { id: 'orders', label: O.barTabs.orders, icon: 'receipt', badge: count > 0 ? { count, label: O.ordersOpenCount(count) } : null },
    ] as const;
  let onMenu = $state<BarTabId>('menu');
  let onOrders = $state<BarTabId>('orders');
  let noOrders = $state<BarTabId>('menu');
  let many = $state<BarTabId>('orders');
  /** The live one: its count changes with the buttons (`tab-badge`: pops in, rolls, shrinks away). */
  let count = $state(1);
  let live = $state<BarTabId>('orders');

  // ---- the order rows ------------------------------------------------------------------------------------------------
  const art = (url: string): Illustration => ({ url, mediaType: 'image/svg+xml' });
  const STICKERS = [cervesa, patates, ginTonica, combinat, cartro];
  const stickers = (n: number) => STICKERS.slice(0, Math.min(3, n)).map((url, i) => ({ lineId: `l${String(i)}`, illustration: art(url) }));
  const open = (label: string, color: OrderRowState['color']): OrderRowState => ({ label, color, solid: true, icon: null });
  const over = (label: string, color: OrderRowState['color'], icon: 'check' | 'close'): OrderRowState => ({ label, color, solid: false, icon });
  const row = (number: string | null, state: OrderRowState, hint: string | null, lines: number, extra: Partial<OrderRowView> = {}): OrderRowView => {
    const title = number === null || number === '' || number === '–' ? O.orderTitlePending : O.orderTitle(Number(number));
    return {
      orderId: `${state.label}-${number ?? ''}`,
      title,
      disc: { value: number, color: 'snow', icon: null },
      state,
      hint,
      stickers: stickers(lines),
      more: Math.max(0, lines - 3),
      stopped: false,
      label: O.orderRowLabel(title, state.label, hint),
      ...extra,
    };
  };
  const OPEN: { name: string; view: OrderRowView }[] = [
    { name: 'awaiting payment: the amount in the state, the minutes left, the bank card on the disc (never a «!»)', view: row('', open(O.toPay('14,00 €'), 'orange'), O.rowExpires(12), 2, { disc: { value: '', color: 'orange', icon: 'card-pay' } }) },
    { name: 'paid on this phone, the number on its way («··»)', view: row(null, open(O.pillWordMaking, 'orange'), O.waitingNumber, 1) },
    { name: 'being made, five lines: three stickers and «+2»', view: row('23', open(O.pillWordMaking, 'orange'), O.rowMaking, 5) },
    { name: 'ready, a pickup: what to do', view: row('23', open(O.pillWordPickup, 'green'), O.pillSayNumber(23), 2) },
    { name: 'ready, a delivery', view: row('23', open(O.pillWordReady, 'green'), O.pillBrought, 1) },
    { name: 'on its way', view: row('23', open(O.pillWordOnItsWay, 'green'), O.pillArrivesTable('B3'), 3) },
    { name: 'a part to collect: the part as its line', view: row('7', open(O.pillWordPickup, 'green'), O.partOf(O.stagePickup, 'Bikini de pernil i formatge i 2 més'), 4) },
    { name: 'a part with you, the rest being made', view: row('7', open(O.pillWordMaking, 'orange'), O.partOf(O.stageWithYou, 'Estrelles'), 2) },
    { name: 'a pickup a member brings, after waiting (D497)', view: row('23', open(O.pillWordMaking, 'orange'), O.missedTable('B3'), 2) },
    { name: 'a three-figure number', view: row('123', open(O.pillWordMaking, 'orange'), O.rowMaking, 1) },
  ];
  const PAST: { name: string; view: OrderRowView; again: 'reorder' | 'reorderAgain' }[] = [
    { name: 'handed over: ✓ and the time, «Repeteix» under it', view: row('21', over(O.pastDelivered, 'green', 'check'), '9:47 pm', 2), again: 'reorder' },
    { name: 'collected', view: row('22', over(O.pastCollected, 'green', 'check'), '10:02 pm', 1), again: 'reorder' },
    { name: 'cancelled by the bar, a long reason: muted, «Torna a demanar»', view: row('4', over(O.pastCancelled, 'red', 'close'), O.pillBarSays('S’ha acabat el pernil i el formatge de la casa'), 1, { stopped: true }), again: 'reorderAgain' },
    { name: 'cancelled by you', view: row('5', over(O.pastCancelled, 'red', 'close'), O.rowCancelledByYou, 2, { stopped: true }), again: 'reorderAgain' },
    { name: 'expired unpaid: no number («–» on slate)', view: row('–', over(O.pastExpired, 'slate', 'close'), O.pillExpiredSub, 1, { stopped: true, disc: { value: '–', color: 'slate', icon: null } }), again: 'reorderAgain' },
  ];
  const noop = (): void => {};
</script>

<section class="ds-gallery__section" aria-labelledby="comandes-orders">
  <h2 id="comandes-orders">Comandes · the bar drawer’s tabs and its orders (5 Dec)</h2>
  <p class="ds-prose">
    The bar drawer’s «Menú | Comandes» are TabPanels over B2 SegmentedControl, each tab with its line icon as Info’s (the
    glass, as «Veure el menú»; the receipt, new: a till receipt with its torn foot). «Comandes» counts the open orders
    (awaiting payment, being made, ready; never one being cancelled) on an orange NumberDisc (xs) at the tab’s top-end
    corner, the same on the gold thumb and on the track; none at 0. Beside the label, «Comandes» and its icon didn’t fit
    a phone’s half track. Its words join the tab’s name: «Comandes, 2 obertes». A count that appears pops in, a new
    count rolls, one that goes shrinks away (<code>tab-badge</code>).
  </p>
  <div class="ds-gallery__grid ds-orders__grid">
    {#snippet panel(id: BarTabId)}<p class="ds-orders__panel">{id === 'menu' ? 'Begudes, menjar i cartrons.' : 'Les teves comandes.'}</p>{/snippet}
    {#snippet t1()}<div class="ds-orders__sheet"><TabPanels tabs={barTabs(2)} value={onMenu} onchange={(t) => (onMenu = t)} label={O.barTabsLabel} idPrefix="ds-bar-a" {panel} /></div>{/snippet}
    {@render cell('on Menú, 2 open orders: the badge on the track', t1)}
    {#snippet t2()}<div class="ds-orders__sheet"><TabPanels tabs={barTabs(3)} value={onOrders} onchange={(t) => (onOrders = t)} label={O.barTabsLabel} idPrefix="ds-bar-b" {panel} /></div>{/snippet}
    {@render cell('on Comandes, 3: the badge on the gold thumb', t2)}
    {#snippet t3()}<div class="ds-orders__sheet"><TabPanels tabs={barTabs(0)} value={noOrders} onchange={(t) => (noOrders = t)} label={O.barTabsLabel} idPrefix="ds-bar-c" {panel} /></div>{/snippet}
    {@render cell('no open order: no badge', t3)}
    {#snippet t4()}<div class="ds-orders__sheet"><TabPanels tabs={barTabs(12)} value={many} onchange={(t) => (many = t)} label={O.barTabsLabel} idPrefix="ds-bar-d" {panel} /></div>{/snippet}
    {@render cell('two figures: «12»', t4)}
    {#snippet t5()}
      <div class="ds-orders__live">
        <div class="ds-orders__sheet"><TabPanels tabs={barTabs(count)} value={live} onchange={(t) => (live = t)} label={O.barTabsLabel} idPrefix="ds-bar-e" {panel} /></div>
        <div class="ds-orders__buttons">
          <Button color="grey" size="xs" label="Una menys" disabled={count === 0} onclick={() => (count = Math.max(0, count - 1))} />
          <Button color="grey" size="xs" label="Una més" onclick={() => (count += 1)} />
        </div>
      </div>
    {/snippet}
    {@render cell('live: «Una més» from 0 pops it in, a new count rolls, back to 0 shrinks it away (tab-badge)', t5)}
  </div>

  <h3>OrderRow · an open order in «Ara»: a card, one tap target</h3>
  <p class="ds-prose">
    One order, one tap to its page, never a button inside a button: its number on the paper disc, its state as a Chip
    (information, never tappable) in the live order pill’s words and colours, one short line of what to do or what’s
    next, its lines’ stickers (three, then «+2»), and ›. On the press resource (R4): it sinks and springs back, with the
    small touch sound and buzz. Its name is the whole sentence. A new state rises in (<code>order-row-state</code>).
  </p>
  <div class="ds-gallery__grid ds-orders__grid">
    {#each OPEN as item (item.name)}
      {#snippet r()}<div class="ds-orders__column"><OrderRow view={item.view} look="card" onopen={noop} /></div>{/snippet}
      {@render cell(item.name, r)}
    {/each}
  </div>

  <h3>OrderRow · an order that’s over in «Abans»: a quiet row, «Repeteix» under it</h3>
  <p class="ds-prose">
    The past word on the palette’s pale fill with ✓ or ✕, the time or why it stopped; muted when it stopped early. The
    row’s words sink 2 px when pressed. «Repeteix» (or «Torna a demanar») is its own button under the row, lined up with
    its words (beside it, it never fitted a phone with the words).
  </p>
  <div class="ds-gallery__grid ds-orders__grid">
    {#each PAST as item (item.name)}
      {#snippet p()}
        <ul class="ds-orders__column ds-orders__past">
          <li class="ds-orders__past-row">
            <OrderRow view={item.view} look="flat" onopen={noop} />
            <Button class="ds-orders__again" {...ORDER[item.again]} onclick={noop} />
          </li>
        </ul>
      {/snippet}
      {@render cell(item.name, p)}
    {/each}
  </div>
</section>

<style>
  @layer app {
    .ds-orders__grid {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
    }

    .ds-orders__column {
      inline-size: min(100%, 358px);
      justify-self: center;
    }

    /* The drawer's ground behind the tabs (they paint the same colour as they stick: no seam). */
    .ds-orders__sheet {
      box-sizing: border-box;
      inline-size: min(100%, 358px);
      padding: var(--space-3) var(--space-4) var(--space-4);
      border-radius: var(--radius-xl);
      background: var(--sheet-bg, var(--color-bg));
    }

    .ds-orders__panel {
      margin: 0;
      color: var(--color-text);
    }

    .ds-orders__live {
      display: grid;
      gap: var(--space-3);
      justify-items: center;
    }

    .ds-orders__buttons {
      display: flex;
      gap: var(--space-2);
    }

    .ds-orders__past {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* As OrdersScreen lays «Abans» out: the button under the row, lined up with its words. */
    .ds-orders__past-row {
      display: grid;
      justify-items: start;
    }

    .ds-orders__past-row > :global(.order-row) {
      justify-self: stretch;
    }

    :global(.ds-orders__past-row .ds-orders__again) {
      width: auto;
      margin-inline-start: calc(2.5rem + var(--space-3));
    }
  }
</style>
