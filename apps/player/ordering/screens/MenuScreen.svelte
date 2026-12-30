<script lang="ts">
  // The Menú tab (UX.md § 4.3, § 3.1–§ 3.3, § 3.10, § 3.11; ANIMATIONS.md › Ordering): the bar's state at the top
  // (paused, «Ja pots demanar!» for 3 s once it resumes, not open yet, closed), a table link nobody knows, the reorder
  // strip, the sections with their rows in the menu's order (D495), the «18» mark's line, and the states: loading
  // (still skeleton rows), the error with «Torna-ho a provar», empty. No category chips (4 Dec, the user: "we have few itens, so we dont need the shortcut
  // pills at the top"): the three sections are a short scroll. Offline it keeps the last menu, and «+» still fills the
  // local cart. The cart bar is its footer while the cart has something (CartBar: `cart-bar-in`, dropping away when
  // emptied). No table chip (5 Dec, the user: "In barra, there's a small pill with the table location. we can remove
  // it, since it is already in the checkout"): the Cistella's destination line says where it goes.
  import { untrack } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import { dropAway, liftAway } from '../../../../packages/ui/motion/presence.ts';
  import AdultsMark from '../components/AdultsMark.svelte';
  import CartBar from '../components/CartBar.svelte';
  import MenuSkeleton from '../components/MenuSkeleton.svelte';
  import ProductRow from '../components/ProductRow.svelte';
  import ReorderStrip from '../components/ReorderStrip.svelte';
  import { lastPastOrder, menuNotice, menuSections, rowFaded, rowState } from '../logic/menu-rows.ts';
  import { O } from '../strings.ts';
  import type { ScreenProps } from './types.ts';

  let { store, nav, host, footer }: ScreenProps = $props();

  /** «Ja pots demanar!» stays this long after a pause ends (`ordering-resumed`). */
  const RESUMED_MS = 3000;
  /** The cart bar's way out (`dropAway`, 200 ms) before the footer's strip goes. */
  const BAR_OUT_MS = 220;

  const sections = $derived(store.menu === null ? [] : menuSections(store.menu));
  const activeCard = $derived(typeof host.activeCardRound === 'string' && !store.block ? store.config.cardEntries.normal : null);
  const closed = $derived(store.block?.kind === 'eventNotOpen');
  const pastOrder = $derived(lastPastOrder(store.pastOrders));

  // ---- the bar's state: paused, resumed (3 s), not open, closed ---------------------------------------------------
  let resumed = $state(false);
  let previousBlock: string | null = untrack(() => store.block?.kind ?? null);
  $effect(() => {
    const now = store.block?.kind ?? null;
    const before = previousBlock;
    previousBlock = now;
    if (before !== 'orderingPaused' || now !== null) {
      if (now !== null) resumed = false;
      return;
    }
    resumed = true;
    host.cue('resumed');
    const timer = setTimeout(() => {
      resumed = false;
    }, RESUMED_MS);
    return () => {
      clearTimeout(timer);
    };
  });
  const notice = $derived(menuNotice(store.block, store.event, resumed));
  const noticeText = $derived.by(() => {
    if (notice === null) return '';
    switch (notice.kind) {
      case 'paused':
        return notice.message ?? O.paused;
      case 'resumed':
        return O.resumed;
      case 'notOpenYet':
        return O.notOpenYet;
      case 'closedNow':
        return O.closedNow;
      case 'closed':
        return O.closed;
      default:
        return notice satisfies never;
    }
  });

  // ---- the cart bar, the page's footer while the cart has something -----------------------------------------------
  let barOn = $state(untrack(() => store.cartView.count > 0));
  $effect(() => {
    if (store.cartView.count > 0) {
      barOn = true;
      return;
    }
    // Emptied: the bar drops away, then the footer's strip goes.
    const timer = setTimeout(() => {
      barOn = false;
    }, BAR_OUT_MS);
    return () => {
      clearTimeout(timer);
    };
  });
  $effect(() => {
    if (!barOn) return;
    footer(cartFooter);
    return () => {
      footer(null);
    };
  });

  const sectionId = (categoryId: string): string => `menu-section-${categoryId}`;
</script>

{#snippet cartFooter()}
  {#if store.cartView.count > 0}
    <div out:dropAway>
      <CartBar
        {store}
        onopen={() => {
          nav.push({ kind: 'cart' });
        }}
      />
    </div>
  {/if}
{/snippet}

<div class="menu" data-testid="menu">
  {#if notice !== null}
    <div class="menu__notice" out:liftAway>
      {#key notice.kind}
        <!-- A box, not a strip: comandes's own pause message can be long, and a strip keeps one line. -->
        <Notice
          layout="box"
          color={notice.kind === 'resumed' ? 'green' : 'slate'}
          icon={notice.kind === 'resumed' ? 'check' : notice.kind === 'paused' ? 'clock' : 'lock'}
          text={noticeText}
          data-anim="notice-drop"
          data-testid="menu-notice"
          data-kind={notice.kind}
        />
      {/key}
    </div>
  {/if}

  {#if store.arrival?.kind === 'unknown'}
    <Notice layout="strip" color="orange" icon="warning" text={O.tableUnknown} data-testid="table-unknown" />
  {/if}

  {#if pastOrder !== null && store.menu !== null}
    <ReorderStrip {store} {host} order={pastOrder} />
  {/if}

  {#if store.menu === null}
    {#if store.menuStatus === 'error'}
      <div class="menu__error" data-testid="menu-error">
        <Notice layout="box" color="red" icon="warning" text={O.menuError} live="assertive" />
        <Button
          color="navy"
          size="m"
          icon="reload"
          label={O.retry}
          onclick={() => {
            void store.loadMenu();
          }}
        />
      </div>
    {:else}
      <MenuSkeleton />
    {/if}
  {:else if sections.length === 0}
    <p class="menu__empty" data-testid="menu-empty">{O.menuEmpty}</p>
  {:else}
    {#each sections as section (section.category.id)}
      <section class="menu__section" id={sectionId(section.category.id)} data-category={section.category.id} aria-labelledby="{sectionId(section.category.id)}-title">
        <SectionTitle class="menu__category" id="{sectionId(section.category.id)}-title" label={section.category.name} />
        {#if typeof host.activeCardRound === 'string' && section.entries.some((entry) => entry.id === activeCard && !rowFaded(rowState(entry)))}
          <p class="menu__handover" data-testid="menu-handover">{O.cardHandover(host.activeCardRound)}</p>
        {/if}
        <ul class="menu__rows">
          {#each section.entries as entry (entry.id)}
            <ProductRow activeCard={entry.id === activeCard} {store} {nav} {host} {entry} {closed} card={store.cardEntryIds.includes(entry.id)} />
          {/each}
        </ul>
        {#if section.adultsNote}<p class="menu__adults" data-testid="menu-adults"><AdultsMark decorative />{O.adults}</p>{/if}
      </section>
    {/each}
  {/if}
</div>

<style>
  @layer app {
    .menu {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    /* paused → «Ja pots demanar!»: the two notices overlap while one crossfades into the other */
    .menu__notice {
      display: grid;
    }

    .menu__notice > :global(*) {
      grid-area: 1 / 1;
    }

    .menu__error {
      display: grid;
      gap: var(--space-3);
    }

    .menu__section {
      display: grid;
      gap: var(--space-1);
    }

    /* A category's name is a SectionTitle (as every section title), a little room above it. */
    .menu__section :global(.menu__category) {
      margin-block-start: var(--space-2);
    }

    .menu__rows {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .menu__adults {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }

    .menu__handover,
    .menu__adults,
    .menu__empty {
      margin: 0;
      color: var(--color-text-soft);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }

    .menu__empty {
      padding-block: var(--space-6, 3rem);
      font-size: var(--player-text-body, 1.125rem);
      text-align: center;
    }
  }
</style>
