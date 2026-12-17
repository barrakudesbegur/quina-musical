<script lang="ts">
  // «Barra», the bar drawer (UX.md § 2.3, § 4.3–§ 4.7; COMPONENTS.md): one drawer growing out of the right corner, with
  // its own pages inside, never sheets on sheets. Its root has two tabs, «Menú» and «Comandes» (`bar-tab`), each with
  // its line icon as Info's have theirs (the glass, the receipt), «Comandes» with its open orders' count on an orange
  // disc (`tab-badge`; the user, 5 Dec: "in barra drawer, also use icons for the tabs. comandes number can be a filled
  // circle with number inside, isntead of parentesis text"), and pages push over it and pop back (PageStack: `bar-push`, `bar-pop`, `order-sent`): a product, the Cistella, an order. ‹,
  // Esc and the back gesture go back one page; ✕ (and a pull down) closes the drawer from any page. The sheet's title
  // is the top page's; its sticky footer is the top page's own (the cart bar, the product's button, the pay area: each
  // screen hands it in). The pages' content is the screens' (screens/, agents F, G and H); this is their frame.
  // Opening an order's page marks its «ready» as seen (the ready pill and banner stop showing it), and while it shows
  // the banner never mounts for that order (`store.viewing`).
  import { untrack, type Snippet } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import PageStack from '../../../../packages/ui/components/PageStack.svelte';
  import Drawer from '../../components/Drawer.svelte';
  import { ROOT_KEY, pageKey, popPage, pushPage, showOrder, showTab, type BarPage, type BarTab } from '../logic/bar-nav.ts';
  import { payWay } from '../logic/bank-pay.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { preloadStripe } from '../pay/stripe.ts';
  import CartScreen from '../screens/CartScreen.svelte';
  import MenuScreen from '../screens/MenuScreen.svelte';
  import OrderScreen from '../screens/OrderScreen.svelte';
  import OrdersScreen from '../screens/OrdersScreen.svelte';
  import ProductScreen from '../screens/ProductScreen.svelte';
  import type { BarNavigator, OrderingHost } from '../screens/types.ts';
  import type { OrderingShell } from '../shell.svelte.ts';
  import { O } from '../strings.ts';
  import TabPanels from './TabPanels.svelte';

  interface Props {
    shell: OrderingShell;
    store: OrderingStore;
    host: OrderingHost;
    onclose: () => void;
    /** «Canviar taula»: the table picker over this drawer. */
    ontable: () => void;
    /** «Qui ven i condicions»: the legal texts over this drawer. */
    onlegal: () => void;
  }

  let { shell, store, host, onclose, ontable, onlegal }: Props = $props();

  interface StackPage {
    readonly key: string;
    readonly title: string;
    /** null: the root (the tabs). */
    readonly page: BarPage | null;
  }

  function titleOf(page: BarPage): string {
    switch (page.kind) {
      case 'product':
        return store.entry(page.entryId)?.name ?? O.cornerBar;
      case 'cart':
        return O.cart;
      case 'order': {
        const number = store.order(page.orderId)?.number;
        return number === undefined ? O.orderTitlePending : O.orderTitle(number);
      }
      default:
        return page satisfies never;
    }
  }

  const nav = $derived(shell.bar);
  const pages: readonly StackPage[] = $derived([
    { key: ROOT_KEY, title: O.cornerBar, page: null },
    ...nav.pages.map((page) => ({ key: pageKey(page), title: titleOf(page), page })),
  ]);
  const top = $derived(pages.at(-1) ?? { key: ROOT_KEY, title: O.cornerBar, page: null });

  const navigator: BarNavigator = {
    push: (page) => {
      shell.setBar(pushPage(shell.bar, page));
    },
    back: () => {
      shell.setBar(popPage(shell.bar));
    },
    showTab: (tab) => {
      shell.setBar(showTab(shell.bar, tab));
    },
    showOrder: (orderId) => {
      shell.setBar(showOrder(shell.bar, orderId));
    },
    close: () => {
      onclose();
    },
    openTablePicker: () => {
      ontable();
    },
    openLegal: () => {
      onlegal();
    },
  };

  /** The open orders (awaiting payment, placed or ready; not one being cancelled): the «Comandes» tab's count. */
  const openCount = $derived(store.openOrders.length);
  const tabs = $derived([
    { id: 'menu', label: O.barTabs.menu, icon: 'glass' },
    { id: 'orders', label: O.barTabs.orders, icon: 'receipt', badge: openCount > 0 ? { count: openCount, label: O.ordersOpenCount(openCount) } : null },
  ] as const);

  // ---- each page's footer, shown while it's on top --------------------------------------------------------------
  const footers = new SvelteMap<string, Snippet>();
  /** One setter per page (a stable prop, so a screen's effect doesn't run again for nothing); not reactive. */
  const setters: Record<string, (footer: Snippet | null) => void> = {};
  function footerOf(key: string): (footer: Snippet | null) => void {
    const known = setters[key];
    if (known !== undefined) return known;
    const set = (footer: Snippet | null): void => {
      if (footer === null) footers.delete(key);
      else footers.set(key, footer);
    };
    setters[key] = set;
    return set;
  }
  const footerKey = $derived(top.page === null ? `${ROOT_KEY}:${nav.tab}` : top.key);
  const footer = $derived(footers.get(footerKey));

  // Stripe.js starts loading once the cart has something (UX.md § 7.3), so the wallet's button is ready when the
  // Cistella opens; never on the home (this drawer is open), nor while the bank's page takes the payments (P6).
  $effect(() => {
    if (store.cartView.count > 0 && payWay(store.event, store.bankFallback).kind === 'stripe') preloadStripe(store.event);
  });

  // An order's page on top: the store knows it's showing (no banner for it, ever: a ready or taken step would push the
  // page down for a frame, then go), and its «ready» (or «on its way») is seen.
  $effect(() => {
    const page = top.page;
    const id = page?.kind === 'order' ? page.orderId : null;
    store.viewing = id;
    return () => {
      if (untrack(() => store.viewing) === id) store.viewing = null;
    };
  });
  $effect(() => {
    const page = top.page;
    if (page?.kind === 'order') store.markSeen(page.orderId);
  });

  const setTab = (tab: BarTab): void => {
    shell.setBar(showTab(shell.bar, tab));
  };
</script>

<Drawer name="bar" title={top.title} {onclose} onback={pages.length > 1 ? navigator.back : undefined} {footer}>
  <PageStack {pages}>
    {#snippet page(item: StackPage)}
      {#if item.page === null}
        <TabPanels {tabs} value={nav.tab} onchange={setTab} label={O.barTabsLabel} idPrefix="bar-tab" data-testid="bar-tabs">
          {#snippet panel(id: BarTab)}
            {#if id === 'menu'}
              <MenuScreen {store} nav={navigator} {host} footer={footerOf(`${ROOT_KEY}:menu`)} />
            {:else}
              <OrdersScreen {store} nav={navigator} {host} footer={footerOf(`${ROOT_KEY}:orders`)} />
            {/if}
          {/snippet}
        </TabPanels>
      {:else if item.page.kind === 'product'}
        <ProductScreen {store} nav={navigator} {host} footer={footerOf(item.key)} entryId={item.page.entryId} lineId={item.page.lineId} />
      {:else if item.page.kind === 'cart'}
        <CartScreen {store} nav={navigator} {host} footer={footerOf(item.key)} />
      {:else}
        <OrderScreen {store} nav={navigator} {host} footer={footerOf(item.key)} orderId={item.page.orderId} />
      {/if}
    {/snippet}
  </PageStack>
</Drawer>
