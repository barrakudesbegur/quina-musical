<script lang="ts">
  // One line of the Cistella (UX.md § 4.5; the user's pick (b), 4 Dec: "One row, tap the item to change it", after "the
  // cistella items are wrong. they are too high and too much whitespace"): one row of about 55 px. The item (the
  // sticker, the line name, comandes ADR 0011: «Estrella», «Gintònic», the «18» sign on an alcohol line, and a small
  // gold pencil when it has choices), with the generic name and what the name doesn't say faded under it («Birra»,
  // «Combinat · Nestea», the note); then the stepper (its − at 1 is the bin and removes the line: `line-remove`) and the
  // line's total. Tapping the item opens its product page to change it (a button named «Canvia Estrella»); a line with
  // nothing to choose (an Aigua) is plain words, its stepper all there is to change. The name keeps two lines at most
  // (as the mock wraps «Vodka Red Bull»; one line cut «Estrella» to «Est…» at 360 px), the sign and the pencil after
  // its last word, and then ends in an ellipsis; the total never does. A line that can't be ordered as it is gets a red edge, its reason and its
  // one-tap fix («Treu-ho», «Deixa'n 2», «Canvia») under the row. A price that changed shows struck through over the new
  // one (`price-changed`). A card carried on past a Quina (ADR 0013: its label and price changed) glows for a few
  // seconds and says so under the row («El teu cartró ara és des de la Quina 4, i costa menys.», `card-carried-on`)
  // until the player orders.
  import QuantityStepper from '../../../../packages/ui/components/QuantityStepper.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { haptic, tick } from '../haptics.ts';
  import type { CartLine, CartLineView } from '../logic/cart.ts';
  import { carriedOnNote, editable, fixLabel, lineDetails, lineName, lineProblem, lineSub, type LineFix, type LineProblem } from '../logic/checkout.ts';
  import { euro } from '../logic/money.ts';
  import { O } from '../strings.ts';
  import AdultsMark from './AdultsMark.svelte';

  interface Props {
    view: CartLineView;
    /** Every line (a limited entry's stock is shared by its lines). */
    cart: readonly CartLine[];
    /** What a refusal said of this line (checkout.ts `refusedLine`), while the menu doesn't say it itself. */
    refused: LineProblem | null;
    /** The stepper's top (cart.ts `lineMax`: the stock left beyond the other lines, its stock items' included). */
    max: number;
    /** Placing or paying: the line can't change. */
    locked: boolean;
    /** The order button was tapped while this line can't be ordered: the missing pick's red ring (1 s). */
    ring?: boolean;
    onquantity: (quantity: number) => void;
    onfix: (fix: LineFix) => void;
  }

  let { view, cart, refused, max, locked, ring = false, onquantity, onfix }: Props = $props();

  const name = $derived(lineName(view));
  /** The faded second line: the generic name, the other picks, the note («Combinat · Nestea · «sense gel»»). */
  const quiet = $derived([lineSub(view), lineDetails(view)].filter((part) => part !== '').join(' · '));
  const problem = $derived(lineProblem(view, cart, refused));
  const carried = $derived(problem === null ? carriedOnNote(view) : null);
  /** The item opens its product page: it has choices and nothing to fix first. */
  const canEdit = $derived(problem === null && editable(view.entry));
  const alcohol = $derived(view.entry?.alcohol === true);
  const sticker = $derived(view.illustration !== null && view.illustration.level !== 'placeholder' ? view.illustration.illustration.url : null);

  function step(next: number): void {
    haptic('step');
    onquantity(next);
  }
</script>

{#snippet item()}
  <span class="cart-line__sticker">
    {#if sticker !== null}
      <StickerImage src={sticker} size="xs" loading="eager" />
    {:else}
      <span class="cart-line__placeholder" aria-hidden="true"><Icon name="basket" alone /></span>
    {/if}
  </span>
  <span class="cart-line__words">
    <span class="cart-line__title">
      <span class="cart-line__name">{name}</span>{#if alcohol || canEdit}<span class="cart-line__marks">
          {#if alcohol}<AdultsMark />{/if}
          {#if canEdit}<span class="cart-line__pencil" aria-hidden="true"><Icon name="pencil" /></span>{/if}
        </span>{/if}
    </span>
    {#if quiet !== ''}<span class="cart-line__quiet" data-testid="cart-line-sub">{quiet}</span>{/if}
  </span>
{/snippet}

<div
  class="cart-line"
  data-problem={problem === null ? undefined : ''}
  data-changed={view.previousUnitCents === null ? undefined : ''}
  data-carried={carried === null ? undefined : ''}
  data-ring={ring ? 'red' : undefined}
  data-testid="cart-line"
  inert={locked}
  use:tick={'button'}
>
  {#if carried !== null}
    <!-- card-carried-on: the line glows orange and fades back over 4 s (a colour, no movement), again for a new label. -->
    {#key view.relabel?.to}<span class="cart-line__glow" aria-hidden="true"></span>{/key}
  {/if}
  {#if canEdit}
    <button
      type="button"
      class="cart-line__item"
      aria-label={O.editLabel(name)}
      data-touch="small"
      data-testid="cart-line-edit"
      onclick={() => {
        onfix({ kind: 'edit' });
      }}>{@render item()}</button
    >
  {:else}
    <div class="cart-line__item">{@render item()}</div>
  {/if}
  <QuantityStepper
    class="cart-line__stepper"
    value={view.line.quantity}
    min={0}
    {max}
    removeIcon
    size="s"
    lessLabel={O.lessLabel(name)}
    moreLabel={O.moreLabel(name)}
    valueLabel={O.inCart(view.line.quantity)}
    onchange={step}
  />
  <span class="cart-line__total">
    {#if view.previousUnitCents !== null && view.unitCents !== null}
      <s class="cart-line__was">{euro(view.previousUnitCents * view.line.quantity)}</s>
    {/if}
    <RollingNumber value={euro(problem === null ? view.totalCents : (view.unitCents ?? 0) * view.line.quantity)} font="body" size="s" />
  </span>
  {#if carried !== null}
    {#key carried}<p class="cart-line__carried" role="status" data-testid="cart-line-carried">{carried}</p>{/key}
  {/if}
  {#if problem !== null}
    <p class="cart-line__problem">
      {#if problem.text !== ''}<span class="cart-line__problem-text">{problem.text}</span>{/if}
      <TextLink label={fixLabel(problem.fix)} color="red" data-testid="cart-line-fix" onclick={() => { onfix(problem.fix); }} />
    </p>
  {/if}
</div>

<style>
  @layer app {
    /* One row (the user's (b)): the item, the stepper, the total; about 55 px. Under it, when there is one, the
       carried-on note and the problem with its fix. */
    .cart-line {
      --cart-line-edge: transparent;
      --ds-radius: var(--radius-sm);
      position: relative;
      isolation: isolate;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      column-gap: var(--space-2);
      row-gap: var(--space-1);
      align-items: center;
      padding: var(--space-2) var(--space-1);
      border-inline-start: 4px solid var(--cart-line-edge);
      border-radius: var(--radius-sm);
    }

    .cart-line[data-carried] {
      --cart-line-edge: var(--color-orange);
    }

    /* card-carried-on: an orange wash behind the line that fades back to the night (colour only, so it runs with
       reduced motion too; the note and the edge stay). */
    .cart-line__glow {
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: inherit;
      background: rgb(255 130 0 / 0.22);
      opacity: 0;
      animation: cart-line-glow 4s var(--ease-out);
      pointer-events: none;
    }

    @keyframes cart-line-glow {
      0%,
      30% {
        opacity: 1;
      }
      100% {
        opacity: 0;
      }
    }

    .cart-line[data-problem] {
      --cart-line-edge: var(--color-danger-on-night);
      background: rgb(232 54 61 / 0.1);
    }

    /* The item: the sticker and the words; a button when it has choices (it opens the product page). */
    .cart-line__item {
      display: grid;
      grid-template-columns: 2.25rem minmax(0, 1fr);
      align-items: center;
      column-gap: var(--space-2);
      min-inline-size: 0;
      min-block-size: 44px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      text-wrap: wrap;
      -webkit-tap-highlight-color: transparent;
    }

    button.cart-line__item {
      cursor: pointer;
      touch-action: manipulation;
    }

    .cart-line__sticker {
      --sticker-image-size: 2.25rem;
      display: grid;
      place-items: center;
      inline-size: 2.25rem;
      block-size: 2.25rem;
    }

    .cart-line__placeholder {
      display: grid;
      place-items: center;
      inline-size: 2.25rem;
      block-size: 2.25rem;
      border-radius: 50%;
      background: var(--color-surface-raised);
      color: var(--color-text-muted);
    }

    .cart-line__words {
      display: grid;
      min-inline-size: 0;
    }

    /* The name: two lines at most (a 360 px phone leaves it about 80 px beside the stepper and the total), an ellipsis
       past them; the «18» sign and the pencil follow its last word in the flow, kept together, so a short name keeps
       its line and they wrap under it («Estrella» / «🔞 ✎») as the mock's «Vodka Red» / «Bull 🔞 ✎». */
    .cart-line__title {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      font-size: 1rem;
      font-weight: 900;
      line-height: 1.25;
      text-wrap: pretty;
    }

    .cart-line__marks {
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
      margin-inline-start: 0.3em;
      vertical-align: middle;
      white-space: nowrap;
    }

    .cart-line__pencil {
      display: inline-grid;
      flex: none;
      inline-size: 0.95rem;
      block-size: 0.95rem;
      color: var(--color-gold);
    }

    /* The icon fills the pencil's box: at its own 24 px it hung below the line, past the title's two-line clamp, which cut its bottom half off. */
    .cart-line__pencil > :global(.icon) {
      inline-size: 100%;
      block-size: 100%;
    }

    /* The generic name and what the name doesn't say, quiet, one line. */
    .cart-line__quiet {
      overflow: hidden;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      font-weight: 800;
      line-height: 1.25;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* The total: whole, at the end, its column as wide as «12,00 €». */
    .cart-line__total {
      display: grid;
      justify-items: end;
      min-inline-size: 3.6rem;
      font-size: 1rem;
      font-weight: 900;
      white-space: nowrap;
    }

    .cart-line__was {
      position: relative;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      line-height: 1.1;
      text-decoration: none;

      /* price-changed: the strike is drawn from left to right. */
      &::after {
        content: '';
        position: absolute;
        inset-inline: 0;
        inset-block-start: 52%;
        block-size: 2px;
        background: currentColor;
        transform-origin: left center;
      }
    }

    .cart-line__carried {
      grid-column: 1 / -1;
      margin: 0;
      padding-inline-start: calc(2.25rem + var(--space-2));
      color: var(--color-orange);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }

    .cart-line__problem {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-1) var(--space-3);
      margin: 0;
      padding-inline-start: calc(2.25rem + var(--space-2));
      color: var(--color-danger-on-night);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }

    /* The item's press (R4's travel, D215): its sticker and words sink 2 px and spring back. */
    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) button.cart-line__item > :global(*) {
        transition: translate var(--dur-press-up) var(--ease-bounce);
      }

      :global(.player[data-motion='full']) button.cart-line__item:active > :global(*) {
        translate: 0 2px;
        transition-duration: var(--dur-press);
        transition-timing-function: var(--ease-out);
      }

      /* price-changed (ANIMATIONS.md › Ordering): the strike from left to right, the new price rolls in after it, and
         the line's edge flashes orange once. Reduced motion: the struck price and the new one show at once. */
      :global(.player[data-motion='full']) .cart-line[data-changed] {
        animation: cart-line-flash 400ms var(--ease-out);
      }

      :global(.player[data-motion='full']) .cart-line__was::after {
        animation: cart-line-strike 200ms var(--ease-out) backwards;
      }
    }

    @keyframes cart-line-strike {
      from {
        transform: scaleX(0);
      }
    }

    @keyframes cart-line-flash {
      0%,
      100% {
        border-inline-start-color: var(--cart-line-edge);
      }
      40% {
        border-inline-start-color: var(--color-orange);
      }
    }
  }
</style>
