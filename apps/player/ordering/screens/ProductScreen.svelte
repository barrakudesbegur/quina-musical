<script lang="ts">
  // The product page (UX.md § 4.4, § 3.2; ANIMATIONS.md › Ordering `sticker-swap`, `choice-pick`, `stepper-tick`,
  // `total-tick`, `add-fly`, `bar-pop`): the big sticker, which follows the picks (comandes's most specific match), the
  // name and price, the quick picks («Suggeriments»: «Gintònic» fills every group in one tap, `quick-pick`), the variant
  // («Quin?») and the option groups as chips with their rules (nothing preselected in a required choice of 2 or more; a
  // group with one required option picked and hidden; sold-out variants and options faded with «Esgotat», few left
  // «Queden 2»; a multi group past its `max` refuses), the note (only with `allowNotes`, at most 140), the quantity, and
  // «Afegeix · 8,00 €» as its footer, ticking with the picks and disabled until every group is valid. A tap on it while
  // disabled shakes it, scrolls to the first group missing a pick and rings it for 1 s («Tria'n un primer»). Adding
  // flies the sticker to the cart bar as the page pops back. From the Cistella's «Canvia» it opens with the line's
  // picks and saves back to it («Desa · 8,00 €»). An entry that goes off sale while it's open says so at the top.
  import { tick, untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import ChoiceChips, { type ChoiceOption } from '../../../../packages/ui/components/ChoiceChips.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import QuantityStepper from '../../../../packages/ui/components/QuantityStepper.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';
  import { LIMITS, type MenuEntry } from '../../../../packages/comandes/index.ts';
  import { AVAILABILITY_CHIP, ORDER } from '../actions.ts';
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

  function chipOf(option: GroupOption): ChoiceOption<string> {
    const price = option.priceCents === null ? null : option.delta ? `${option.priceCents > 0 ? '+' : '−'}${euro(Math.abs(option.priceCents))}` : euro(option.priceCents);
    if (option.soldOut) return { id: option.id, label: option.name, sub: price, disabled: true, note: O.soldOut };
    return { id: option.id, label: option.name, sub: price, note: option.left === null ? null : O.left(option.left), noteColor: 'orange' };
  }

  /** How far apart the groups' chips pop after a quick pick (`quick-pick`). */
  const QUICK_STAGGER_MS = 60;

  /** A quick pick («Gintònic»): every group's picks at once; the chips it picked pop, one group after another. */
  function quickPick(key: string): void {
    const suggestion = quick.find((pick) => pick.key === key)?.suggestion;
    if (entry === null || suggestion === undefined) return;
    const applied = applyQuickPick(entry, picks, suggestion);
    picks = applied.picks;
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
      for (const piece of root.querySelectorAll(`[data-group="${group.id}"] .choice-chips__chip[data-picked] > .choice-chips__piece`)) {
        piece.animate([{ scale: 1.12 }, { scale: 1 }], { duration: 220, delay: index * QUICK_STAGGER_MS, easing, fill: 'backwards' });
      }
    }
  }

  function choose(id: string, ids: string[]): void {
    picks = withPicked(picks, id, ids);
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
    <Notice
      layout="strip"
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
        {#if entry.alcohol}<Chip {...AVAILABILITY_CHIP.alcohol} />{/if}
        <span class="product__price"><RollingNumber value={euro(unit)} font="body" size="m" /></span>
      </div>
      {#if entry.description !== undefined}<p class="product__description">{entry.description}</p>{/if}
    </div>

    {#if quick.length > 0}
      <section class="product__group" aria-labelledby="product-quick-{entryId}" data-testid="product-quick">
        <h3 class="product__group-title" id="product-quick-{entryId}">{O.quickPicks}</h3>
        <div use:iphoneTick={'.choice-chips__chip'}>
          <ChoiceChips
            options={quick.map((pick) => ({ id: pick.key, label: pick.suggestion.label }))}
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

    {#each groups as group (group.id)}
      <section class="product__group" aria-labelledby={groupId(group.id)} data-group={group.id}>
        <h3 class="product__group-title" id={groupId(group.id)} data-ringed={ringed === group.id || undefined}>
          <span>{group.name ?? O.variantTitle}</span>
          <span class="product__rule">· {ruleText(group.rule)}</span>
          {#if ringed === group.id}<span class="product__missing" role="status">{O.pickFirst}</span>{/if}
        </h3>
        <div use:iphoneTick={'.choice-chips__chip'}>
          <ChoiceChips
            options={group.options.map(chipOf)}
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
      </section>
    {/each}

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
