<script lang="ts">
  // The card the bank keeps (Redsys pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5), in «Targeta»'s panel of «Com
  // pagues?» while the event keeps cards (`redsys.savedCards`), the Cistella's and an order's page's alike. As Bizum's
  // panel draws a kept number:
  // - a card kept: its brand and last digits where Bizum shows the number, «Una altra targeta» at the row's end (where
  //   Bizum has «Canviar»), and «Oblida-la» under it (where Bizum has «Oblida'l»); the button pays with it, «12,50 € amb
  //   ···1234»;
  // - none, or «Una altra targeta» picked (or the card refused): «A la pàgina segura del banc.» (PayChoices' line), then
  //   «Recorda-la per a la propera», a checkbox never ticked to start with, sent as `saveCard`; with a card kept, «Paga
  //   amb la targeta ···1234» goes back to it.
  // Its motion: `kept-card-in` (the row drops in as Bizum's panel does, 260 ms; a fade with reduced motion). The button is
  // the pay area's.
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { haptic } from '../haptics.ts';
  import { keptCardName, keptCardShort } from '../logic/bank-pay.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    store: OrderingStore;
    /** A payment is on its way: nothing changes. */
    busy: boolean;
  }

  let { store, busy }: Props = $props();
  const uid = $props.id();

  const card = $derived(store.savedCard);
  /** The button pays with the card kept. */
  const usesKept = $derived(card !== null && !store.otherCard);
  const BRANDS: Readonly<Record<string, string>> = {
    visa: 'Visa',
    mastercard: 'Mastercard',
    amex: 'Amex',
    diners: 'Diners',
    jcb: 'JCB',
    unionpay: 'UnionPay',
  };
  /** What the row shows: «Visa ···1234», else what the button says («···1234», «la Visa», «la targeta desada»). */
  const shown = $derived.by(() => {
    if (card === null) return '';
    const short = keptCardShort(card);
    const brand = card.brand === undefined ? undefined : BRANDS[card.brand];
    return short.startsWith('···') && brand !== undefined ? `${brand} ${short}` : short;
  });
  let announce = $state('');

  function other(on: boolean): void {
    haptic('pick');
    store.setOtherCard(on);
  }
</script>

<div class="kept-card" inert={busy} data-testid="kept-card">
  <p class="visually-hidden" role="status">{announce}</p>
  {#if card !== null && usesKept}
    <div class="kept-card__row" data-testid="kept-card-row">
      <span class="kept-card__icon" aria-hidden="true"><Icon name="card-pay" /></span>
      <!-- Read as «Paga amb la targeta ···1234»: the digits alone say little to a screen reader. -->
      <span class="kept-card__name" aria-hidden="true">{shown}</span>
      <span class="visually-hidden">{O.keptPay(keptCardName(card))}</span>
      <TextLink class="kept-card__other" label={O.keptOther} onclick={() => { other(true); }} data-testid="kept-card-other" />
    </div>
    <p class="kept-card__notes">
      <TextLink
        class="kept-card__forget"
        label={O.keptForget}
        onclick={() => {
          haptic('pick');
          announce = O.keptForgotten;
          void store.forgetSavedCard();
        }}
        data-testid="kept-card-forget"
      />
    </p>
  {:else}
    <label class="kept-card__save" for="{uid}-save">
      <input
        id="{uid}-save"
        class="kept-card__box"
        type="checkbox"
        checked={store.saveCardTicked}
        onchange={(event) => {
          haptic('pick');
          store.setSaveCard(event.currentTarget.checked);
        }}
        data-testid="kept-card-save"
      />
      <span>{O.keptSave}</span>
    </label>
    {#if card !== null}
      <p class="kept-card__notes">
        <TextLink class="kept-card__back" label={O.keptPay(keptCardName(card))} onclick={() => { other(false); }} data-testid="kept-card-back" />
      </p>
    {/if}
  {/if}
</div>

<style>
  @layer app {
    .kept-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-1);
    }

    /* The card kept: plain words (it isn't a button), as tall as a field, as Bizum's kept number; only the links are. */
    .kept-card__row {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-block-size: var(--tap-min);
    }

    .kept-card__icon {
      display: inline-flex;
      color: var(--color-gold);
      font-size: 1.375rem;
    }

    .kept-card__name {
      flex: 1;
      min-inline-size: 0;
      font-size: 1.375rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Their words end at the panel's edge, or start at it (TextLink's own inset pulled back). */
    .kept-card__row :global(.kept-card__other) {
      flex: none;
      margin-inline-end: calc(-1 * var(--space-3));
    }

    .kept-card__notes {
      margin: 0;
      font-size: var(--text-sm);
      font-weight: 700;
      line-height: 1.35;
    }

    /* Its 48 px hit area reaches over the lines' gaps (as Bizum's «Oblida'l»), so the panel keeps its rhythm. */
    .kept-card__notes :global(.text-link) {
      margin-block: calc((1.35em - var(--tap-min)) / 2);
      margin-inline-start: calc(-1 * var(--space-3));
      font-size: inherit;
      vertical-align: baseline;
    }

    /* «Recorda-la per a la propera»: a native checkbox in the panel's gold, the whole line its 48 px target. */
    .kept-card__save {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-block-size: var(--tap-min);
      color: var(--color-text);
      font-weight: 800;
      cursor: pointer;
      text-wrap: pretty;
    }

    .kept-card__box {
      --box: 1.5rem;

      appearance: none;
      display: inline-grid;
      place-content: center;
      flex: none;
      inline-size: var(--box);
      block-size: var(--box);
      min-inline-size: 0;
      min-block-size: 0;
      margin: 0;
      padding: 0;
      border: var(--line-width) solid var(--color-gold);
      border-radius: var(--radius-sm, 6px);
      background: var(--color-navy);
      cursor: pointer;

      &::before {
        content: '';
        inline-size: 1rem;
        aspect-ratio: 1;
        background-color: var(--color-ink);
        mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'><polyline points='20 6 9 17 4 12'/></svg>")
          no-repeat center / contain;
        scale: 0;

        @media (forced-colors: active) {
          background-color: CanvasText;
        }
      }

      &:checked {
        background: var(--color-gold);
      }

      &:checked::before {
        scale: 1;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      /* The ✓ pops in (choice-pick's feel), 150 ms. */
      :global(.player[data-motion='full']) .kept-card__box::before {
        transition: scale 150ms var(--ease-bounce);
      }

      /* kept-card-in: «Targeta» picked, its panel's contents drop in from under it and settle (as bizum-panel-in). */
      :global(.player[data-motion='full']) .kept-card {
        animation: kept-card-in 260ms var(--ease-bounce) backwards;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .kept-card {
        animation: kept-card-fade 160ms backwards;
      }
    }

    @keyframes kept-card-in {
      from {
        opacity: 0;
        translate: 0 -0.75rem;
      }
    }

    @keyframes kept-card-fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
