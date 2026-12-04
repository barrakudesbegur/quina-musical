<script lang="ts">
  // The product page (UX.md § 4.4, § 3.2; ANIMATIONS.md › Ordering `sticker-swap`, `choice-pick`, `stepper-tick`,
  // `total-tick`, `add-fly`, `bar-pop`): the big sticker, which follows the picks (comandes's most specific match), the
  // name and price, the quick picks («Suggeriments»: «Gintònic» fills every group in one tap, `quick-pick`), the variant
  // («Quin?») and the option groups as picture cards with their rules (ChoiceCards: each option's own illustration, the
  // columns following the count; 4 Dec, the user: "show the ilustrations of the options … the grid that adapts on the
  // avilable options count"; nothing preselected in a required choice of 2 or more; a group with one required option
  // picked and hidden; sold-out variants and options faded with «Esgotat», few left «Queden 2»; a multi group past its
  // `max` refuses), one group at a time on a product with two or more (the user's pick (e), 4 Dec: the group being
  // picked is open; a done one folds into one line with its pick's sticker, its name and «Canvia», which opens it
  // again and folds the others; a later one waits with «Primer tria l'alcohol»; `group-fold`, a View Transition: the
  // groups' boxes change height in place and the picked card's sticker flies into the summary's), the quick picks with
  // the combination's own sticker on each chip (a pick fills every group and folds them all), the note (only with `allowNotes`, at most 140), the quantity, and
  // «Afegeix · 8,00 €» as its footer, ticking with the picks and disabled until every group is valid. A tap on it while
  // disabled shakes it, scrolls to the first group missing a pick and rings it for 1 s («Tria'n un primer»). Adding
  // flies the sticker to the cart bar as the page pops back. From the Cistella's «Canvia» it opens with the line's
  // picks and saves back to it («Desa · 8,00 €»). An entry that goes off sale while it's open says so at the top.
  import { flushSync, tick, untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import QuantityStepper from '../../../../packages/ui/components/QuantityStepper.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';
  import { LIMITS, type MenuEntry } from '../../../../packages/comandes/index.ts';
  import { ORDER } from '../actions.ts';
  import AdultsMark from '../components/AdultsMark.svelte';
  import { cartBarOf, BAR_RISE_WAIT_MS } from '../components/cart-bar.svelte.ts';
  import { refuse } from '../components/refuse.ts';
  import { stickerSrc } from '../components/sticker.ts';
  import { haptic, tick as iphoneTick } from '../haptics.ts';
  import { entryTitle, rowState } from '../logic/menu-rows.ts';
  import { euro } from '../logic/money.ts';
  import {
    allInCart,
    applyQuickPick,
    cartPick,
    groupStages,
    initialPicks,
    missingGroup,
    pageIllustration,
    pageQuickPicks,
    picked,
    pickedQuickPick,
    productGroups,
    quantityMax,
    unitCents,
    withPicked,
    type GroupOption,
    type ProductGroup,
    type GroupRule,
    type Picks,
  } from '../logic/product-page.ts';
  import { O } from '../strings.ts';
  import type { ProductScreenProps } from './types.ts';

  let { store, nav, host, footer, entryId, lineId }: ProductScreenProps = $props();

  /** How long the missing group's red ring and «Tria'n un primer» stay. */
  const RING_MS = 1000;
  /** How long «Ja els tens tots a la cistella» stays by the button. */
  const WHY_MS = 2000;

  const entry: MenuEntry | null = $derived(store.entry(entryId));
  const editing = $derived(lineId === null ? null : (store.cart.find((line) => line.id === lineId) ?? null));

  // The page's own state, from the line being edited (or a new line's first picks), kept while it's open.
  const start = untrack(() => {
    const first = store.entry(entryId);
    const line = lineId === null ? null : (store.cart.find((candidate) => candidate.id === lineId) ?? null);
    return { picks: first === null ? { variantId: null, options: {} } : initialPicks(first, line), note: line?.note ?? '', quantity: line?.quantity ?? 1 };
  });
  let picks: Picks = $state(start.picks);
  let note = $state(start.note);
  let quantity = $state(start.quantity);

  const groups = $derived(entry === null ? [] : productGroups(entry));
  /** The group the player opened again with «Canvia» (null: the first one not done is open). */
  let opened = $state<string | null>(null);
  const stages = $derived(groupStages(groups, picks, opened));
  const quick = $derived(entry === null ? [] : pageQuickPicks(entry));
  const quickPicked = $derived(entry === null ? null : pickedQuickPick(entry, picks, quick));
  const maxQuantity = $derived(entry === null ? 0 : quantityMax(entry, store.cart, lineId, picks, store.entryOf));
  const shownQuantity = $derived(Math.min(Math.max(1, quantity), Math.max(1, maxQuantity)));
  const pick = $derived(entry === null ? null : cartPick(entry, picks, note));
  const unit = $derived(entry === null ? 0 : unitCents(entry, picks));
  const totalText = $derived(euro(unit * shownQuantity));
  const closed = $derived(store.block?.kind === 'eventNotOpen');
  const availability = $derived(entry === null ? null : rowState(entry));
  const offSale = $derived(availability === null || availability.kind === 'soldOut' || availability.kind === 'unavailable');
  const valid = $derived(pick !== null && maxQuantity > 0 && !closed && !offSale);
  const illustration = $derived(entry === null ? null : pageIllustration(entry, picks));

  let page: HTMLDivElement | undefined = $state();
  let sticker: HTMLSpanElement | undefined = $state();
  let addButton: HTMLButtonElement | undefined = $state();
  let ringed = $state<string | null>(null);
  let ringTimer: ReturnType<typeof setTimeout> | null = null;
  /** Why the refused «Afegeix» can't add, said by it for a moment (the cart holds the last ones). */
  let why = $state<string | null>(null);
  let whyTimer: ReturnType<typeof setTimeout> | null = null;
  let leaving = false;

  $effect(() => () => {
    if (ringTimer !== null) clearTimeout(ringTimer);
    if (whyTimer !== null) clearTimeout(whyTimer);
  });

  function sayWhy(text: string): void {
    why = text;
    if (whyTimer !== null) clearTimeout(whyTimer);
    whyTimer = setTimeout(() => {
      why = null;
      whyTimer = null;
    }, WHY_MS);
  }

  $effect(() => {
    footer(addFooter);
    return () => {
      footer(null);
    };
  });

  const groupId = (id: string): string => `product-group-${id}`;

  function ruleText(rule: GroupRule): string {
    switch (rule.kind) {
      case 'one':
        return O.pickOne;
      case 'upTo':
        return O.pickUpTo(rule.max);
      case 'atLeast':
        return O.pickAtLeast(rule.min);
      case 'optional':
        return O.optional;
      default:
        return rule satisfies never;
    }
  }

  function cardOf(option: GroupOption): ChoiceCard<string> {
    const price = option.priceCents === null ? null : option.delta ? `${option.priceCents > 0 ? '+' : '−'}${euro(Math.abs(option.priceCents))}` : euro(option.priceCents);
    const picture = { kind: 'sticker', src: stickerSrc(option.illustration) } as const;
    if (option.soldOut) return { id: option.id, label: option.name, sub: price, picture, disabled: true, note: O.soldOut };
    return { id: option.id, label: option.name, sub: price, picture, note: option.left === null ? null : O.left(option.left), noteColor: 'orange' };
  }

  /** How far apart the groups' chips pop after a quick pick (`quick-pick`). */
  const QUICK_STAGGER_MS = 60;

  /**
   * group-fold (ANIMATIONS.md › Ordering): a change of which group is open, as a same-document View Transition: each
   * group's box (`product-group-N`) and what follows them (`product-after`) move and change height from where they
   * were, and a single group's picked sticker (`product-pick-N`) flies between its card and its summary line; the rest
   * crossfades. Only where the browser has it (Chrome 111, Safari 18) and motion is on; else the change is at once.
   * The root carries `data-vt='product-fold'` meanwhile, so the timing rules (below) touch no other transition.
   */
  function morph(change: () => void): void {
    const root = page;
    if (root === undefined || groups.length < 2 || !('startViewTransition' in document) || !motionAllowed(root)) {
      change();
      return;
    }
    const html = document.documentElement;
    html.dataset['vt'] = 'product-fold';
    const transition = document.startViewTransition(() => {
      change();
      flushSync();
    });
    void transition.finished.finally(() => {
      if (html.dataset['vt'] === 'product-fold') delete html.dataset['vt'];
    });
  }

  /** «Canvia» on a folded group: it opens, the others fold. */
  function reopen(group: ProductGroup): void {
    haptic('pick');
    morph(() => {
      opened = group.id;
    });
  }

  /** The picked options' names and the first one's sticker, for a folded group's line. */
  function summaryOf(group: ProductGroup): { readonly names: string; readonly sticker: string } {
    const chosen = group.options.filter((option) => picked(picks, group.id).includes(option.id));
    return { names: chosen.map((option) => option.name).join(', '), sticker: stickerSrc(chosen[0]?.illustration ?? null) };
  }

  /** A quick pick's chip: its label and the combination's own sticker (the user, 4 Dec: "chips with a small illustration"). */
  function quickPicture(entryNow: MenuEntry, suggestion: (typeof quick)[number]['suggestion']): string {
    return stickerSrc(pageIllustration(entryNow, { variantId: suggestion.variantId ?? picks.variantId, options: optionsOf(entryNow, suggestion.optionIds) }));
  }

  /** A quick pick's options, in their groups (the page's Picks shape). */
  function optionsOf(entryNow: MenuEntry, optionIds: readonly string[]): Record<string, string[]> {
    return Object.fromEntries(entryNow.optionGroups.map((group) => [group.id, group.options.filter((option) => optionIds.includes(option.id)).map((option) => option.id)]));
  }

  /** A quick pick («Gintònic»): every group's picks at once, all folded; the chips it picked pop, one group after another. */
  function quickPick(key: string): void {
    const suggestion = quick.find((pick) => pick.key === key)?.suggestion;
    if (entry === null || suggestion === undefined) return;
    const applied = applyQuickPick(entry, picks, suggestion);
    morph(() => {
      picks = applied.picks;
      opened = null;
    });
    haptic('pick');
    if (ringed !== null && applied.changed.includes(ringed)) ringed = null;
    void popGroups(applied.changed);
  }

  async function popGroups(changed: readonly string[]): Promise<void> {
    await tick();
    const root = page;
    if (root === undefined || !motionAllowed(root)) return;
    const easing = motionToken(root, '--ease-bounce', 'ease-out');
    const shown = groups.filter((group) => changed.includes(group.id));
    for (const [index, group] of shown.entries()) {
      for (const piece of root.querySelectorAll(`[data-group="${group.id}"] .choice-cards__card[data-picked] > .choice-cards__piece`)) {
        piece.animate([{ scale: 1.12 }, { scale: 1 }], { duration: 220, delay: index * QUICK_STAGGER_MS, easing, fill: 'backwards' });
      }
    }
  }

  function choose(id: string, ids: string[]): void {
    const next = withPicked(picks, id, ids);
    const group = groups.find((candidate) => candidate.id === id);
    // A single choice made: its group folds and the next one opens (`group-fold`); a multiple one stays open for more.
    if (group?.mode === 'single') {
      morph(() => {
        picks = next;
        opened = null;
      });
    } else picks = next;
    haptic('pick');
    if (ringed === id) ringed = null;
  }

  function setQuantity(next: number): void {
    quantity = next;
    haptic('step');
  }

  /** A tap on «Afegeix» while it can't add: the shake, the thud, and the first group missing its pick, ringed. */
  function refused(): void {
    if (addButton !== undefined) refuse(addButton);
    if (entry === null) return;
    if (!offSale && !closed && allInCart(entry, store.cart, lineId, picks, store.entryOf)) {
      sayWhy(O.allInCart);
      return;
    }
    const missing = missingGroup(entry, picks);
    if (missing === null) return;
    if (stages[missing]?.kind !== 'open') {
      opened = missing;
      flushSync();
    }
    const heading = document.getElementById(groupId(missing));
    heading?.scrollIntoView({ behavior: heading.isConnected && motionAllowed(heading) ? 'smooth' : 'auto', block: 'center' });
    ringed = missing;
    if (ringTimer !== null) clearTimeout(ringTimer);
    ringTimer = setTimeout(() => {
      ringed = null;
      ringTimer = null;
    }, RING_MS);
  }

  function add(): void {
    if (leaving) return;
    if (!valid || pick === null) {
      refused();
      return;
    }
    // The line being edited may have left the cart meanwhile (emptied on another page): then it's a new line.
    const change = editing === null ? store.add(pick, shownQuantity) : store.replace(editing.id, pick, shownQuantity);
    if (!change.ok) {
      refused();
      return;
    }
    leaving = true;
    haptic('add');
    // A new line flies into the cart bar the Menú shows as the page pops back to it; «Desa» goes back to the Cistella.
    if (editing === null && sticker !== undefined) void cartBarOf(store).fly(sticker, host, { waitMs: BAR_RISE_WAIT_MS });
    nav.back();
  }
</script>

{#snippet addFooter()}
  <div class="product-add" use:iphoneTick={'.button'}>
    <Button
      {...ORDER.add}
      icon={lineId === null ? 'plus' : 'check'}
      rolling
      label={lineId === null ? O.add(totalText) : O.save(totalText)}
      disabled={!valid}
      bind:element={addButton}
      onclick={add}
      data-testid="product-add"
    />
    {#if why !== null}
      <p class="product-add__why" role="status" transition:fade={{ duration: 160 }} data-testid="product-add-why">{why}</p>
    {/if}
    {#if !valid}
      <!-- A tap on the disabled button (which gets no click) is caught here to show what's missing; keyboards read
           the groups' rules. -->
      <div class="product-add__catch" aria-hidden="true" onclick={refused}></div>
    {/if}
  </div>
{/snippet}

<div class="product" data-testid="product" data-entry={entryId} bind:this={page}>
  {#if entry === null || offSale || closed}
    <!-- A note, not a strip: a strip is one full-bleed line that cuts long words with an ellipsis (4 Dec, the user: "the
         esgotat banner looks ugly and is cut"); the note wraps inside the page's column. -->
    <Notice
      layout="note"
      color="slate"
      icon="lock"
      text={availability?.kind === 'soldOut' ? O.soldOut : closed ? O.closed : availability?.kind === 'unavailable' && availability.reason !== null ? availability.reason : O.unavailable}
      data-anim="notice-drop"
      data-testid="product-off-sale"
    />
  {/if}

  {#if entry !== null}
    <div class="product__sticker">
      <StickerImage src={stickerSrc(illustration)} size="l" loading="eager" bind:element={sticker} />
    </div>

    <div class="product__head">
      <div class="product__name">
        <span>{entry.name}{#if entryTitle(entry).quiet !== null}<span class="product__label" data-testid="price-label">&nbsp;· {entryTitle(entry).quiet}</span>{/if}</span>
        {#if entry.alcohol}<AdultsMark size="m" />{/if}
        <span class="product__price"><RollingNumber value={euro(unit)} font="body" size="m" /></span>
      </div>
      {#if entry.description !== undefined}<p class="product__description">{entry.description}</p>{/if}
    </div>

    {#if quick.length > 0}
      <section class="product__group" aria-labelledby="product-quick-{entryId}" data-testid="product-quick">
        <h3 class="product__group-title" id="product-quick-{entryId}">{O.quickPicks}</h3>
        <div use:iphoneTick={'.choice-chips__chip'}>
          <ChoiceChips
            options={quick.map((pick) => ({ id: pick.key, label: pick.suggestion.label, picture: quickPicture(entry, pick.suggestion) }))}
            value={quickPicked === null ? [] : [quickPicked]}
            labelledby="product-quick-{entryId}"
            size="s"
            color="orange"
            onchange={(keys: string[]) => {
              const key = keys.at(-1);
              if (key !== undefined) quickPick(key);
            }}
          />
        </div>
      </section>
    {/if}

    {#each groups as group, index (group.id)}
      {@const stage = stages[group.id] ?? { kind: 'open' }}
      <section
        class="product__group"
        aria-labelledby={groupId(group.id)}
        data-group={group.id}
        data-stage={stage.kind}
        data-vt-pick={group.mode === 'single' || undefined}
        style:view-transition-name="product-group-{index}"
        style:--product-pick="product-pick-{index}"
      >
        <h3 class="product__group-title" id={groupId(group.id)} data-ringed={ringed === group.id || undefined}>
          <span>{group.name ?? O.variantTitle}</span>
          {#if stage.kind === 'open'}<span class="product__rule">· {ruleText(group.rule)}</span>{/if}
          {#if ringed === group.id}<span class="product__missing" role="status">{O.pickFirst}</span>{/if}
        </h3>
        {#if stage.kind === 'open'}
          <div use:iphoneTick={'.choice-cards__card'}>
            <ChoiceCards
              options={group.options.map(cardOf)}
              mode={group.mode}
              max={group.max}
              value={picked(picks, group.id)}
              labelledby={groupId(group.id)}
              ring={ringed === group.id ? 'red' : null}
              onchange={(ids: string[]) => {
                choose(group.id, ids);
              }}
            />
          </div>
        {:else if stage.kind === 'folded'}
          {@const summary = summaryOf(group)}
          <button
            type="button"
            class="product__summary ds-pushable"
            data-touch="small"
            aria-label={O.changePick(group.name ?? O.variantTitle, summary.names)}
            data-testid="group-summary"
            use:iphoneTick
            onclick={() => {
              reopen(group);
            }}
          >
            <span class="product__summary-piece ds-piece">
              <span class="product__summary-sticker"><StickerImage src={summary.sticker} size="xs" loading="eager" /></span>
              <span class="product__summary-names">{summary.names}</span>
              <span class="product__summary-change" aria-hidden="true">{O.edit}</span>
            </span>
          </button>
        {:else}
          <p class="product__waiting" data-testid="group-waiting">{O.pickBefore(stage.before)}</p>
        {/if}
      </section>
    {/each}

    <!-- The note and the quantity: one box that moves as the groups above it fold (group-fold). -->
    <div class="product__after" style:view-transition-name="product-after">
    {#if entry.allowNotes}
      <TextField label={O.noteLabel} hint={O.optional} placeholder={O.notePlaceholder} maxlength={LIMITS.note} rows={2} bind:value={note} />
    {/if}

    <div class="product__quantity">
      <span class="product__quantity-label" id="product-qty-{entryId}">{O.qty}</span>
      <div use:iphoneTick={'.quantity-stepper__button'}>
        <QuantityStepper
          value={shownQuantity}
          min={1}
          max={Math.max(1, maxQuantity)}
          lessLabel={O.lessLabel(entry.name)}
          moreLabel={O.moreLabel(entry.name)}
          valueLabel={`${O.qty}: ${String(shownQuantity)}`}
          onchange={setQuantity}
        />
      </div>
    </div>
    </div>
  {/if}
</div>

<style>
  @layer app {
    .product {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      padding-block-end: var(--space-2);
    }

    .product__sticker {
      display: grid;
      place-items: center;
      padding-block: var(--space-2);
    }

    .product__head {
      display: grid;
      gap: var(--space-1);
    }

    .product__name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      color: var(--color-text);
      font-size: 1.375rem;
      font-weight: 900;
      line-height: 1.2;
      text-wrap: balance;
    }

    .product__price {
      margin-inline-start: auto;
    }

    .product__label {
      color: var(--color-text-soft);
      font-size: var(--text-md);
      font-weight: 800;
    }

    .product__description {
      margin: 0;
      color: var(--color-text-soft);
      font-weight: 700;
      text-wrap: pretty;
    }

    .product__group {
      display: grid;
      gap: var(--space-2);
      scroll-margin-block: var(--space-6, 3rem);
    }

    .product__group-title {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-1);
      margin: 0;
      color: var(--color-text);
      /* A small label in the text face (the user, 3 Dec: "londrina should not be used in small texts"). */
      font-family: var(--font-body);
      font-size: var(--text-sm);
      font-weight: var(--font-weight-strong);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-wrap: balance;
    }

    .product__rule {
      color: var(--color-text-soft);
      font-family: var(--font-body);
      font-size: 0.9375rem;
      font-weight: 800;
      letter-spacing: 0;
      text-transform: none;
    }

    .product__missing {
      color: var(--color-red-bright);
      font-family: var(--font-body);
      font-size: 0.9375rem;
      font-weight: 900;
      letter-spacing: 0;
      text-transform: none;
    }

    .product__after {
      display: grid;
      gap: var(--space-4);
    }

    .product__waiting {
      margin: 0;
      color: var(--color-text-muted);
      font-weight: 800;
      text-wrap: pretty;
    }

    /* A folded group: one line on the press resource, its pick's sticker, its names, «Canvia» at the end. */
    .product__summary {
      --ds-radius: var(--radius-md);
      --ds-border: var(--line-width);
      --ds-drop: 3px;
      --ds-edge: 4px;
      --ds-shine: 2px;
      --ds-edge-color: var(--color-navy-edge);
    }

    .product__summary-piece {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-3);
      min-height: 3.5rem;
      padding: var(--space-1) var(--space-3) calc(var(--space-1) + var(--ds-edge)) var(--space-2);
      background: var(--color-navy);
      color: var(--color-snow);
      text-align: start;
    }

    .product__summary-names {
      min-width: 0;
      font-size: 1.0625rem;
      font-weight: 900;
      overflow-wrap: anywhere;
    }

    .product__summary-change {
      color: var(--color-gold);
      font-size: var(--text-sm);
      font-weight: 900;
      text-decoration: underline;
      text-decoration-thickness: 0.1em;
      text-underline-offset: 0.18em;
    }

    /* group-fold: a single group's picked sticker (on its card, or on its summary) flies between the two. */
    .product__group[data-vt-pick] :global(.choice-cards__card[data-picked] .choice-cards__picture),
    .product__group[data-vt-pick] .product__summary-sticker {
      view-transition-name: var(--product-pick);
    }

    .product__quantity {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }

    .product__quantity-label {
      color: var(--color-text);
      font-family: var(--font-body);
      font-size: var(--text-sm);
      font-weight: var(--font-weight-strong);
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    /* group-fold's timing (only while the root says `product-fold`, so no other View Transition changes): every box
       moves and resizes from where it was, and the picked sticker flies, on --ease-out; the old and new looks of a
       box crossfade in the same time. */
    @supports (view-transition-name: none) {
      :global(html[data-vt='product-fold']::view-transition-group(*)) {
        animation-duration: 300ms;
        animation-timing-function: var(--ease-out);
      }

      :global(html[data-vt='product-fold']::view-transition-old(*)),
      :global(html[data-vt='product-fold']::view-transition-new(*)) {
        animation-duration: 200ms;
      }
    }

    .product-add {
      position: relative;
      display: grid;
    }

    .product-add__why {
      margin: 0 0 var(--space-2);
      color: var(--color-red-bright);
      font-weight: 900;
      text-align: center;
      text-wrap: balance;
    }

    .product-add__catch {
      position: absolute;
      inset: 0;
      z-index: 2;
      cursor: not-allowed;
    }
  }
</style>
