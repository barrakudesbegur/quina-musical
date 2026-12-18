<script lang="ts">
  // The card the bank keeps (Redsys pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5), in «Targeta»'s panel of «Com
  // pagues?» while the event keeps cards (`redsys.savedCards`), the Cistella's and an order's page's alike. As Bizum's
  // panel draws a kept number, in comandes's lighter look (D632, comandes db291d9):
  // - a card kept: one line, a card badge, «Visa ···1234» with «La guarda el banc» under it, and «Oblida-la» at its end;
  //   under the line «Una altra targeta» (the bank's page this time); the button pays with it, «12,50 € amb ···1234»;
  // - «Una altra targeta» picked (or the card refused): «A la pàgina segura del banc.» (PayChoices' line) and the same
  //   link, now «Usa la targeta guardada» (one control for both ways, so the focus stays on it);
  // - none kept: «A la pàgina segura del banc.», then one line, «Recorda-la per a la propera», a checkbox never ticked to
  //   start with, for this payment only, sent as `saveCard` (consent is the only lawful ground to keep a card: EDPB
  //   Recommendations 02/2021, CJEU Planet49, Visa's and Mastercard's stored-credential rules).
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
  {#if card !== null}
    {#if usesKept}
      <div class="kept-card__row" data-testid="kept-card-row">
        <span class="kept-card__badge" aria-hidden="true"><Icon name="card-pay" /></span>
        <span class="kept-card__stack">
          <!-- Read as «Paga amb la targeta ···1234»: the digits alone say little to a screen reader. -->
          <span class="kept-card__name" aria-hidden="true">{shown}</span>
          <span class="visually-hidden">{O.keptPay(keptCardName(card))}</span>
          <span class="kept-card__sub">{O.keptByBank}</span>
        </span>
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
      </div>
    {/if}
    <p class="kept-card__notes">
      <TextLink
        class="kept-card__switch"
        label={usesKept ? O.keptOther : O.keptUse}
        onclick={() => {
          other(usesKept);
        }}
        data-testid={usesKept ? 'kept-card-other' : 'kept-card-back'}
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
  {/if}
</div>

<style>
  @layer app {
    .kept-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-1);
    }

    /* The card kept: one flat line on the panel (the panel is its card), plain words (it isn't a button); only the
       links are. */
    .kept-card__row {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-block-size: 3.25rem;
    }

    /* A card badge: the card drawing in gold on a round, as Bizum's kept number has its phone. */
    .kept-card__badge {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: 2.5rem;
      block-size: 2.5rem;
      border-radius: 50%;
      background: color-mix(in oklab, var(--color-gold) 16%, transparent);
      color: var(--color-gold);
      font-size: 1.25rem;
    }

    .kept-card__stack {
      display: grid;
      flex: 1;
      gap: 0.125rem;
      min-inline-size: 0;
    }

    .kept-card__name {
      font-size: 1.125rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kept-card__sub {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 700;
      line-height: 1.2;
    }

    /* «Oblida-la» ends at the panel's edge (TextLink's own inset pulled back). */
    .kept-card__row :global(.kept-card__forget) {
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
