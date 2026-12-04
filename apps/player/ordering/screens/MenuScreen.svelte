<script lang="ts">
  // The Menú tab (UX.md § 4.3, § 3.1–§ 3.3, § 3.10, § 3.11; ANIMATIONS.md › Ordering): the bar's state at the top
  // (paused, «Ja pots demanar!» for 3 s once it resumes, not open yet, closed), a table link nobody knows, the table
  // chip (it stamps in when a link saves the table: `table-saved`), the reorder strip, the sections with their rows in
  // the menu's order (D495), the «18» mark's line, and the states: loading (still skeleton rows), the error with
  // «Torna-ho a provar», empty. No category chips (4 Dec, the user: "we have few itens, so we dont need the shortcut
  // pills at the top"): the three sections are a short scroll. Offline it keeps the last menu, and «+» still fills the
  // local cart. The cart bar is its footer while the cart has something (CartBar: `cart-bar-in`, dropping away when
  // emptied).
  import { untrack } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import { dropAway, liftAway } from '../../../../packages/ui/motion/presence.ts';
  import AdultsMark from '../components/AdultsMark.svelte';
  import CartBar from '../components/CartBar.svelte';
  import MenuSkeleton from '../components/MenuSkeleton.svelte';
  import ProductRow from '../components/ProductRow.svelte';
  import ReorderStrip from '../components/ReorderStrip.svelte';
  import { lastPastOrder, menuNotice, menuSections } from '../logic/menu-rows.ts';
  import { O } from '../strings.ts';
  import type { ScreenProps } from './types.ts';

  let { store, nav, host, footer }: ScreenProps = $props();

  /** «Ja pots demanar!» stays this long after a pause ends (`ordering-resumed`). */
  const RESUMED_MS = 3000;
  /** The cart bar's way out (`dropAway`, 200 ms) before the footer's strip goes. */
  const BAR_OUT_MS = 220;

  const sections = $derived(store.menu === null ? [] : menuSections(store.menu));
  const closed = $derived(store.block?.kind === 'eventNotOpen');
  const pastOrder = $derived(lastPastOrder(store.pastOrders));
  const tableText = $derived(store.tableLabel === null ? O.tableSome : O.tableHere(store.tableLabel));
  const showTable = $derived(store.arriving || store.tableId !== null);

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

  {#if showTable}
    <div class="menu__table">
      {#key store.tableStamp}
        <span class="menu__table-chip" data-stamp={store.tableStamp > 0 || undefined} data-anim="table-saved" data-testid="table-chip">
          <Chip label={tableText} icon="map-pin" color="gold" variant="subtle" />
        </span>
      {/key}
    </div>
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
        <h3 class="menu__heading" id="{sectionId(section.category.id)}-title">{section.category.name}</h3>
        <ul class="menu__rows">
          {#each section.entries as entry (entry.id)}
            <ProductRow {store} {nav} {host} {entry} {closed} card={store.cardEntryIds.includes(entry.id)} />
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

    .menu__table {
      display: flex;
    }

    .menu__error {
      display: grid;
      gap: var(--space-3);
    }

    /* table-saved: the chip stamps in (2 → 1 from −12°) and its pin drops in from 16 px above. */
    .menu__table-chip[data-stamp] {
      animation: menu-table-fade 160ms var(--ease-out) backwards;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .menu__table-chip[data-stamp] {
        animation: menu-table-stamp 300ms var(--ease-bounce) backwards;
      }

      :global(.player[data-motion='full']) .menu__table-chip[data-stamp] :global(.chip__icon) {
        animation: menu-table-pin 280ms var(--ease-bounce) 120ms backwards;
      }
    }

    @keyframes menu-table-fade {
      from {
        opacity: 0;
      }
    }

    @keyframes menu-table-stamp {
      from {
        opacity: 0;
        scale: 2;
        rotate: -12deg;
      }
    }

    @keyframes menu-table-pin {
      from {
        opacity: 0;
        translate: 0 -16px;
      }
    }

    .menu__section {
      display: grid;
      gap: var(--space-1);
    }

    /* A category's name: a small label in the text face (the user, 3 Dec: "londrina should not be used in small texts"). */
    .menu__heading {
      margin: var(--space-2) 0 0;
      color: var(--color-text-soft);
      font-family: var(--font-body);
      font-size: var(--text-sm);
      font-weight: var(--font-weight-strong);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-wrap: balance;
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
