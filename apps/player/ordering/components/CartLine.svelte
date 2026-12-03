<script lang="ts">
  // One line of the Cistella (UX.md § 4.5): the sticker, the line name (comandes ADR 0011: «Estrella», «Gintònic») with
  // its price label and the picks the name doesn't say quiet after it on the same line, the note on a second line, the
  // stepper (its − at 1 removes the line: `line-remove`), the line's total, and «Canvia» on a line with choices (the
  // product page on this line). A line that can't be ordered as it is gets a red edge, its reason, and its one-tap fix
  // («Treu-ho», «Deixa'n 2», «Canvia»). A price that changed shows struck through beside the new one (`price-changed`).
  // A card carried on past a Quina (ADR 0013: its label and price changed) glows for a few seconds and says so under
  // its name («El teu cartró ara és des de la Quina 4, i costa menys.», `card-carried-on`) until the player orders.
  import QuantityStepper from '../../../../packages/ui/components/QuantityStepper.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { haptic, tick } from '../haptics.ts';
  import type { CartLine, CartLineView } from '../logic/cart.ts';
  import { carriedOnNote, editable, fixLabel, lineDetails, lineName, lineProblem, lineQuiet, type LineFix, type LineProblem } from '../logic/checkout.ts';
  import { euro } from '../logic/money.ts';
  import { O } from '../strings.ts';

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
    onquantity: (quantity: number) => void;
    onfix: (fix: LineFix) => void;
  }

  let { view, cart, refused, max, locked, onquantity, onfix }: Props = $props();

  const name = $derived(lineName(view));
  const quiet = $derived(lineQuiet(view));
  const details = $derived(lineDetails(view));
  const problem = $derived(lineProblem(view, cart, refused));
  const carried = $derived(problem === null ? carriedOnNote(view) : null);
  const canEdit = $derived(problem === null && editable(view.entry));
  const sticker = $derived(view.illustration !== null && view.illustration.level !== 'placeholder' ? view.illustration.illustration.url : null);

  function step(next: number): void {
    haptic('step');
    onquantity(next);
  }
</script>

<div
  class="cart-line"
  data-problem={problem === null ? undefined : ''}
  data-changed={view.previousUnitCents === null ? undefined : ''}
  data-carried={carried === null ? undefined : ''}
  data-testid="cart-line"
  inert={locked}
>
  {#if carried !== null}
    <!-- card-carried-on: the line glows orange and fades back over 4 s (a colour, no movement), again for a new label. -->
    {#key view.relabel?.to}<span class="cart-line__glow" aria-hidden="true"></span>{/key}
  {/if}
  <span class="cart-line__sticker">
    {#if sticker !== null}
      <StickerImage src={sticker} size="xs" loading="eager" />
    {:else}
      <span class="cart-line__placeholder" aria-hidden="true"><Icon name="basket" alone /></span>
    {/if}
  </span>
  <div class="cart-line__words">
    <p class="cart-line__name">{name}</p>
    {#if quiet !== ''}<p class="cart-line__quiet">{quiet}</p>{/if}
    {#if details !== ''}<p class="cart-line__details">{details}</p>{/if}
    {#if canEdit}
      <TextLink class="cart-line__edit" label={O.edit} onclick={() => { onfix({ kind: 'edit' }); }} />
    {/if}
  </div>
  <div class="cart-line__end">
    <span class="cart-line__total">
      {#if view.previousUnitCents !== null && view.unitCents !== null}
        <s class="cart-line__was">{euro(view.previousUnitCents * view.line.quantity)}</s>
      {/if}
      <RollingNumber value={euro(problem === null ? view.totalCents : (view.unitCents ?? 0) * view.line.quantity)} font="body" size="s" />
    </span>
    <span class="cart-line__stepper" use:tick={'button'}>
      <QuantityStepper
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
    </span>
  </div>
  {#if carried !== null}
    {#key carried}<p class="cart-line__carried" role="status" data-testid="cart-line-carried">{carried}</p>{/key}
  {/if}
  {#if problem !== null}
    <p class="cart-line__problem">
      {#if problem.text !== ''}<span class="cart-line__problem-text">{problem.text}</span>{/if}
      <TextLink label={fixLabel(problem.fix)} color="red" onclick={() => { onfix(problem.fix); }} />
    </p>
  {/if}
</div>

<style>
  @layer app {
    .cart-line {
      --cart-line-edge: transparent;
      position: relative;
      isolation: isolate;
      display: grid;
      /* The sticker's own width and the smaller gap leave the name its line at 360 px («Cartró normal»). */
      grid-template-columns: 2.5rem minmax(0, 1fr) auto;
      column-gap: var(--space-2);
      row-gap: var(--space-1);
      align-items: start;
      padding: var(--space-2) var(--space-3);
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

    /* What the name doesn't say (the picks, a card's price label), quiet on a smaller second line; only when there is
       one, so the name keeps its line («Cartró normal», never «Cartró / normal · Des / de la Quina 4»). */
    .cart-line__quiet {
      margin: 0;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      font-weight: 800;
      line-height: 1.25;
      text-wrap: pretty;
    }

    .cart-line__carried {
      grid-column: 2 / -1;
      margin: 0;
      color: var(--color-orange);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }

    .cart-line[data-problem] {
      --cart-line-edge: var(--color-danger-on-night);
      background: rgb(232 54 61 / 0.1);
    }

    .cart-line__sticker {
      display: grid;
      place-items: center;
      inline-size: 2.5rem;
      block-size: 2.75rem;
    }

    .cart-line__placeholder {
      display: grid;
      place-items: center;
      inline-size: 2.5rem;
      block-size: 2.5rem;
      border-radius: 50%;
      background: var(--color-surface-raised);
      color: var(--color-text-muted);
    }

    .cart-line__words {
      display: grid;
      gap: 2px;
      min-inline-size: 0;
      align-self: center;
    }

    .cart-line__name {
      margin: 0;
      font-weight: 900;
      font-size: 1.0625rem;
      line-height: 1.2;
      text-wrap: balance;
    }

    .cart-line__details {
      margin: 0;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      font-weight: 700;
      line-height: 1.3;
      text-wrap: pretty;
      overflow-wrap: anywhere;
    }

    .cart-line :global(.cart-line__edit) {
      justify-self: start;
      min-height: 36px;
      margin-inline-start: calc(-1 * var(--space-3));
    }

    .cart-line__end {
      display: grid;
      justify-items: end;
      gap: var(--space-1);
    }

    .cart-line__total {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-2);
      font-weight: 900;
    }

    .cart-line__was {
      position: relative;
      color: var(--color-text-muted);
      font-size: 0.875rem;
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

    .cart-line__problem {
      grid-column: 2 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-1) var(--space-3);
      margin: 0;
      color: var(--color-danger-on-night);
      font-size: 0.875rem;
      font-weight: 800;
      text-wrap: pretty;
    }

    /* price-changed (ANIMATIONS.md › Ordering): the strike from left to right, the new price rolls in after it, and the
       line's edge flashes orange once. Reduced motion: the struck price and the new one show at once. */
    @media (prefers-reduced-motion: no-preference) {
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
