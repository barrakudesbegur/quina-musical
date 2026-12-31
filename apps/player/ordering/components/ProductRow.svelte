<script lang="ts">
  // A menu row (UX.md § 4.3, § 3.11; COMPONENTS.md ProductRow): the sticker, the name, the description (comandes's
  // optional sub-line), the price («des de» when choices change it, rolling to a new one: `total-tick`), the «18» mark
  // (AdultsMark), its chips («Queden 3», «Esgotat», a reason «Durant la quina»), and its control: the stepper, a lone
  // «+» at 0 (`add-morph`), for an entry that needs no choice; for one with choices the same stepper with › in the +'s
  // place, opening the product page (4 Dec, the user: "a button that looks like the other + buttons, but with a >
  // icon"): «›» alone with none in the cart, «− n ›» while all of it is one configuration (− takes one off that line),
  // «n ›» with several (menu-rows.ts `rowControl`). «+» adds at once (the cart is local) and the sticker flies into the
  // cart bar (`add-fly`). A row that can't add is faded and its «+» or «›» refuses (`refused-tap`); a card
  // entry off sale to players «Durant la quina» (D403, D496) says for 3 s when it comes back; one off sale for good
  // («Ja no es ven», no round left for it) says nothing more than its chip. Coming back on sale, its chip fades out
  // and its control pops back. The sticker and the words are one tap target too, opening the product page for every
  // product: the only way to its optional extras and the note, and a second way in for one with choices (the
  // orchestrator's (b), 30 Nov).
  import { fade } from 'svelte/transition';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import QuantityStepper from '../../../../packages/ui/components/QuantityStepper.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';
  import type { MenuEntry } from '../../../../packages/comandes/index.ts';
  import { AVAILABILITY_CHIP } from '../actions.ts';
  import { haptic, tick as iphoneTick } from '../haptics.ts';
  import { MAX_QUANTITY, entryTitle, rowControl, rowFaded, rowPrice, rowRefuses, rowState } from '../logic/menu-rows.ts';
  import { euro } from '../logic/money.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import type { BarNavigator, OrderingHost } from '../screens/types.ts';
  import { O } from '../strings.ts';
  import AdultsMark from './AdultsMark.svelte';
  import { cartBarOf } from './cart-bar.svelte.ts';
  import { refusedBuzz } from './refuse.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  interface Props {
    store: OrderingStore;
    nav: BarNavigator;
    host: OrderingHost;
    entry: MenuEntry;
    /** A card entry («Cartró normal», «Cartró especial»): its own words off sale (D403). */
    card: boolean;
    /** The event isn't open: nothing can go in. */
    closed: boolean;
  }

  let { store, nav, host, entry, card, closed }: Props = $props();

  /** How long the card's «Es torna a vendre…» stays under the row. */
  const NOTE_MS = 3000;

  const availability = $derived(rowState(entry));
  const control = $derived(rowControl(entry, store.cart, closed, store.entryOf));
  const price = $derived(rowPrice(entry));
  const faded = $derived(rowFaded(availability));
  const refuses = $derived(rowRefuses(availability, closed));
  const priceText = $derived(price.from ? O.from(euro(price.cents)) : euro(price.cents));
  // Keep the original label on the order. The menu names the rate because the card can play immediately.
  const showRate = $derived(host.normalCardsInPlay === true && entry.id === store.config.cardEntries.normal && !faded && !store.block);
  const title = $derived(entryTitle(showRate && entry.priceLabel !== undefined ? { name: entry.name, priceLabel: O.cardRate(entry.priceLabel) } : entry));
  const offSale = $derived(availability.kind === 'unavailable' ? (availability.reason ?? O.unavailable) : null);

  const uid = $props.id();
  let sticker: HTMLSpanElement | undefined = $state();
  let controlBox: HTMLDivElement | undefined = $state();
  let note = $state(false);
  let noteTimer: ReturnType<typeof setTimeout> | null = null;

  function showWhy(): void {
    if (!card || availability.kind !== 'unavailable' || !availability.forPlayers) return;
    note = true;
    if (noteTimer !== null) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note = false;
      noteTimer = null;
    }, NOTE_MS);
  }

  $effect(() => () => {
    if (noteTimer !== null) clearTimeout(noteTimer);
  });

  // Back on sale (the round ended, a restock): the control pops back (1.06-ish spring from 0.6), the note goes.
  let wasRefusing: boolean | null = null;
  $effect(() => {
    const now = refuses;
    const before = wasRefusing;
    wasRefusing = now;
    if (before !== true || now) return;
    note = false;
    const box = controlBox;
    if (box === undefined || !motionAllowed(box)) return;
    box.animate([{ scale: 0.6 }, { scale: 1 }], { duration: 240, easing: motionToken(box, '--ease-bounce', 'ease-out') });
  });

  /** «− n ›»'s −: one off the entry's one line (its last one removes it, folding the stepper back into «›»). */
  function takeOne(next: number): void {
    if (control.kind !== 'choose' || control.lineId === null || next >= control.inCart) return;
    const line = store.cart.find((candidate) => candidate.id === control.lineId);
    if (line === undefined) return;
    store.setQuantity(line.id, line.quantity - (control.inCart - next));
    haptic('step');
  }

  function step(next: number): void {
    if (control.kind !== 'stepper') return;
    const { value, lineId, pick } = control;
    if (next > value) {
      const change = store.add(pick, next - value);
      if (!change.ok) {
        refusedBuzz();
        return;
      }
      haptic(value === 0 ? 'add' : 'step');
      if (sticker !== undefined) void cartBarOf(store).fly(sticker, host);
      return;
    }
    if (lineId === null) return;
    const line = store.cart.find((candidate) => candidate.id === lineId);
    if (line === undefined) return;
    store.setQuantity(lineId, line.quantity - (value - next));
    haptic('step');
  }

  /** A tap the stepper refused (its + at the top, or nothing addable): the delegate shakes it; the buzz and why. */
  function refusedTap(event: MouseEvent): void {
    if (!(event.target instanceof Element) || event.target.closest('[aria-disabled="true"]') === null) return;
    refusedBuzz();
    showWhy();
  }

  /** The sticker and the name, and a row's ›: the product page (its optional extras and the note live there). */
  function open(): void {
    nav.push({ kind: 'product', entryId: entry.id, lineId: null });
  }
</script>

<li class="product-row" data-faded={faded || undefined} data-testid="product-row" data-entry={entry.id}>
  <button
    type="button"
    class="product-row__open"
    aria-label={O.openProduct(title.label)}
    aria-describedby="{uid}-meta"
    data-touch="small"
    data-touch-release="none"
    onclick={open}
  >
    <StickerImage src={stickerSrc(entry.illustration)} size="s" tilt={stickerTilt(entry.id)} bind:element={sticker} class="product-row__sticker" />
    <span class="product-row__text">
      <span class="product-row__name">{title.name}</span>
      {#if title.quiet !== null}<span class="product-row__label" data-testid="price-label">{title.quiet}</span>{/if}
      {#if entry.description !== undefined}<span class="product-row__description">{entry.description}</span>{/if}
      <span class="product-row__meta" id="{uid}-meta">
        <span class="product-row__price"><RollingNumber value={priceText} font="body" size="s" /></span>
        {#if entry.alcohol}<AdultsMark />{/if}
        {#if availability.kind === 'soldOut'}
          <span out:fade={{ duration: 160 }}><Chip {...AVAILABILITY_CHIP.soldOut} size="s" /></span>
        {:else if availability.kind === 'limited' && availability.few}
          <span out:fade={{ duration: 160 }}><Chip {...AVAILABILITY_CHIP.limited} size="s" label={O.left(availability.remaining)} /></span>
        {:else if offSale !== null}
          <span out:fade={{ duration: 160 }}><Chip {...AVAILABILITY_CHIP.unavailable} size="s" label={offSale} /></span>
        {/if}
      </span>
    </span>
  </button>
  <div class="product-row__side">
    <!-- The capture only hears the stepper's own buttons' clicks (keyboard clicks included), for the refused buzz. -->
    <div class="product-row__control" bind:this={controlBox} onclickcapture={refusedTap}>
      {#if control.kind === 'stepper'}
        <div use:iphoneTick={'.quantity-stepper__button'}>
          <QuantityStepper
            value={control.value}
            max={control.max}
            collapse
            removeIcon
            sound={control.value === 0 ? 'iconPick' : 'digit'}
            lessLabel={O.lessLabel(entry.name)}
            moreLabel={O.addLabel(entry.name)}
            valueLabel={O.inCart(control.value)}
            onchange={step}
          />
        </div>
      {:else}
        <!-- With choices: the stepper's + is ›, opening the product page; its top is the stock (refusing: none). -->
        <div use:iphoneTick={'.quantity-stepper__button'}>
          <QuantityStepper
            value={control.inCart}
            max={refuses ? control.inCart : Math.max(MAX_QUANTITY, control.inCart + 1)}
            collapse
            removeIcon
            more="open"
            less={control.inCart === 0 || control.lineId !== null}
            sound={control.inCart === 0 ? 'iconPick' : 'digit'}
            lessLabel={O.lessLabel(entry.name)}
            moreLabel={`${O.choose} ${entry.name}`}
            valueLabel={O.inCart(control.inCart)}
            onchange={takeOne}
            onopen={open}
          />
        </div>
      {/if}
    </div>
  </div>
  {#if note}
    <p class="product-row__note" role="status" transition:fade={{ duration: 160 }}>{O.cardBackSoon}</p>
  {/if}
</li>

<style>
  @layer app {
    .product-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'open side'
        'note note';
      align-items: center;
      column-gap: var(--space-3);
      min-height: 72px;
      padding-block: var(--space-2);
    }

    .product-row + :global(.product-row) {
      border-top: 2px solid rgb(255 255 255 / 0.06);
    }

    /* The sticker and the words: one plain tap target opening the product page (no face of its own: the row is it). */
    .product-row__open {
      grid-area: open;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      column-gap: var(--space-3);
      min-width: 0;
      min-height: 56px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
    }

    .product-row__open:focus-visible {
      outline-offset: 4px;
    }

    /* Faded: the sticker, the words and the price; the chips stay readable and the control says it can't. */
    .product-row[data-faded] :is(:global(.product-row__sticker), .product-row__name, .product-row__label, .product-row__description, .product-row__price) {
      opacity: 0.45;
    }

    /* A card's price label, quiet on a smaller line under its name («Des de la Quina 4»), as an order line's. */
    .product-row__label {
      color: var(--color-text-soft);
      font-size: 0.875rem;
      font-weight: 800;
      line-height: 1.25;
    }

    .product-row__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .product-row__name {
      color: var(--color-text);
      font-weight: 900;
      font-size: 1.0625rem;
      line-height: 1.2;
      text-wrap: balance;
    }

    .product-row__description {
      overflow: hidden;
      color: var(--color-text-soft);
      font-size: 0.875rem;
      font-weight: 700;
      line-height: 1.25;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .product-row__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-2);
    }

    .product-row__side {
      grid-area: side;
      display: flex;
      justify-content: flex-end;
      align-items: center;
    }

    /* A lone «+»: the stepper keeps its full width laid out (add-morph grows into it), but the row gives the words the
       room of its hidden − and number (two of its 2.75rem cells), so a name fits on one line at 360 px. */
    .product-row__side:has(:global(.quantity-stepper[data-collapsed])) {
      margin-inline-start: -5.5rem;
    }

    /* …and the hidden − and number never take a tap meant for the name under them. */
    .product-row__side :global(.quantity-stepper[data-collapsed] :is(.quantity-stepper__less, .quantity-stepper__value)) {
      pointer-events: none;
    }

    .product-row__price {
      color: var(--color-text);
    }

    .product-row__control {
      display: flex;
      justify-content: flex-end;
    }

    .product-row__note {
      grid-area: note;
      margin: var(--space-1) 0 0;
      color: var(--color-text-soft);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }
  }
</style>
