<script lang="ts">
  // The Menú tab (UX.md § 4.3, § 3.1–§ 3.3, § 3.10, § 3.11; ANIMATIONS.md › Ordering): the bar's state at the top
  // (paused, «Ja pots demanar!» for 3 s once it resumes, not open yet, closed), a table link nobody knows, the table
  // chip (it stamps in when a link saves the table: `table-saved`), the reorder strip, the category chips (sticky
  // under the tabs; a tap scrolls to the section and the chip follows the scroll: `menu-scrollspy`), the sections with
  // their rows (the cards first, D403), the «+18» line, and the states: loading (still skeleton rows), the error with
  // «Torna-ho a provar», empty. Offline it keeps the last menu, and «+» still fills the local cart. The cart bar is its
  // footer while the cart has something (CartBar: `cart-bar-in`, dropping away when emptied).
  import { untrack } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { dropAway, liftAway } from '../../../../packages/ui/motion/presence.ts';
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
  /** A tapped chip's smooth scroll: the scroll-spy waits this long at most for it to end. */
  const SCROLL_SETTLE_MS = 900;

  const sections = $derived(store.menu === null ? [] : menuSections(store.menu, store.cardEntryIds));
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

  // ---- the category chips and the scroll-spy ------------------------------------------------------------------------
  let active = $state<string | null>(null);
  const categoryOptions = $derived(sections.map((section) => ({ id: section.category.id, label: section.category.name })));
  const chosen = $derived(active ?? sections[0]?.category.id ?? null);
  let menuEl: HTMLDivElement | undefined = $state();
  let chipsEl: HTMLDivElement | undefined = $state();
  let chipsHeight = $state(0);
  /** A tap's scroll is under way: the spy keeps the tapped chip until it ends. */
  let steering = 0;

  function scrollerOf(el: Element): HTMLElement | null {
    let here = el.parentElement;
    while (here !== null) {
      const { overflowY } = getComputedStyle(here);
      if (overflowY === 'auto' || overflowY === 'scroll') return here;
      here = here.parentElement;
    }
    return null;
  }

  const sectionId = (categoryId: string): string => `menu-section-${categoryId}`;

  // The spy: the chosen chip is the last section whose top has passed under the sticky tabs and chips (the first one
  // at the top, the last one at the bottom), read on the scroller's scroll, once a frame. Safari 18 has no
  // scroll-target-group, and an IntersectionObserver line misses the top of the list, where no section crosses it.
  $effect(() => {
    const root = menuEl;
    const chips = chipsEl;
    if (root === undefined || chips === undefined || sections.length === 0) return;
    const scroller = scrollerOf(root);
    if (scroller === null) return;
    let frame = 0;
    const spy = (): void => {
      frame = 0;
      if (steering > 0) return;
      const line = chips.getBoundingClientRect().bottom + 8;
      const all = Array.from(root.querySelectorAll<HTMLElement>('[data-category]'));
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      const passed = atEnd ? all.at(-1) : all.findLast((section) => section.getBoundingClientRect().top <= line);
      const id = (passed ?? all[0])?.dataset['category'];
      if (id !== undefined) active = id;
    };
    const onScroll = (): void => {
      if (frame === 0) frame = requestAnimationFrame(spy);
    };
    const sizes = new ResizeObserver(() => {
      chipsHeight = chips.offsetHeight;
    });
    sizes.observe(chips);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      sizes.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  });

  async function goTo(ids: string[]): Promise<void> {
    const id = ids[0];
    if (id === undefined || menuEl === undefined) return;
    const section = menuEl.querySelector<HTMLElement>(`#${CSS.escape(sectionId(id))}`);
    if (section === null) return;
    active = id;
    steering += 1;
    const scroller = scrollerOf(section);
    const settled = new Promise<void>((resolve) => {
      const done = (): void => {
        scroller?.removeEventListener('scrollend', done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, SCROLL_SETTLE_MS);
      scroller?.addEventListener('scrollend', done, { once: true });
    });
    section.scrollIntoView({ behavior: motionAllowed(section) ? 'smooth' : 'auto', block: 'start' });
    await settled;
    steering -= 1;
    section.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  }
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

<div class="menu" bind:this={menuEl} style:--menu-chips="{chipsHeight}px" data-testid="menu">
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
    <div class="menu__categories" bind:this={chipsEl}>
      <ChoiceChips options={categoryOptions} value={chosen === null ? [] : [chosen]} label={O.categoriesLabel} scroll size="s" onchange={(ids: string[]) => void goTo(ids)} />
    </div>
    {#each sections as section (section.category.id)}
      <section class="menu__section" id={sectionId(section.category.id)} data-category={section.category.id} aria-labelledby="{sectionId(section.category.id)}-title">
        <h3 class="menu__heading" id="{sectionId(section.category.id)}-title" tabindex="-1">{section.category.name}</h3>
        <ul class="menu__rows">
          {#each section.entries as entry (entry.id)}
            <ProductRow {store} {nav} {host} {entry} {closed} card={store.cardEntryIds.includes(entry.id)} />
          {/each}
        </ul>
        {#if section.adultsNote}<p class="menu__adults" data-testid="menu-adults">{O.adults}</p>{/if}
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

    /* The chips stick under the tabs, on the sheet's colour, as the sections scroll under them. */
    .menu__categories {
      position: sticky;
      /* over the rows' steppers, whose buttons stack above their plate */
      z-index: 3;
      top: var(--tab-panels-tabs, 0px);
      margin-inline: calc(-1 * var(--space-4));
      padding: var(--space-1) var(--space-4) var(--space-2);
      background: var(--sheet-bg, var(--color-bg));
    }

    .menu__section {
      display: grid;
      gap: var(--space-1);
      scroll-margin-top: calc(var(--tab-panels-tabs, 0px) + var(--menu-chips, 0px));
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
