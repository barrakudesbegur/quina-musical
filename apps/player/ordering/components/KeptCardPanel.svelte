<script lang="ts">
  // The card the bank keeps (Redsys pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5), under «Targeta»'s tab in
  // «Com pagues?» while the event keeps cards (`redsys.savedCards`), the Cistella's and an order's page's alike. In
  // comandes's c10bae0 look (D632; the user, 18 Dec: the line and a lone link "looked unfinished"):
  // - a card kept: two rows to choose from (radios), a hairline between them: the card (its little face with the
  //   brand's mark, CardArt; «···1234» with «Caduca 12/29» under it; a bin at the end that forgets it), or «Una altra
  //   targeta» (a dashed card outline, «A la pàgina segura del banc»). With the card, the button shows only «Demanar i
  //   pagar 12,50 €» (a screen reader hears «amb la targeta acabada en 1234» after it); with the other, «… amb targeta»;
  // - none kept: «A la pàgina segura del banc.» (PayChoices' line), then one line, «Recorda-la per a la propera», a
  //   checkbox never ticked to start with, for this payment only, sent as `saveCard` (consent is the only lawful ground
  //   to keep a card: EDPB Recommendations 02/2021, CJEU Planet49, Visa's and Mastercard's stored-credential rules).
  // Its motion: `kept-card-in` (it drops in as Bizum's panel does, 260 ms; a fade with reduced motion). The button is the
  // pay area's.
  import { tick as afterUpdate } from 'svelte';
  import IconButton from '../../../../packages/ui/components/IconButton.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { haptic } from '../haptics.ts';
  import { keptCardExpiry, keptCardTitle } from '../logic/bank-pay.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';
  import CardArt from './CardArt.svelte';

  interface Props {
    store: OrderingStore;
    /** A payment is on its way: nothing changes. */
    busy: boolean;
  }

  let { store, busy }: Props = $props();
  const uid = $props.id();

  const card = $derived(store.savedCard);
  /** The button pays with the card kept (else the bank's page). */
  const usesKept = $derived(card !== null && !store.otherCard);
  const title = $derived(card === null ? null : keptCardTitle(card));
  const expiry = $derived(card === null ? null : keptCardExpiry(card.expiry));
  let announce = $state('');
  let checkbox: HTMLInputElement | undefined = $state();

  function use(kept: boolean): void {
    haptic('pick');
    store.setOtherCard(!kept);
  }

  function forget(): void {
    haptic('pick');
    announce = O.keptForgotten;
    void store.forgetSavedCard();
    // The rows go with the bin: the focus goes to the box that offers to keep the next one.
    void afterUpdate().then(() => checkbox?.focus());
  }
</script>

<div class="kept-card" inert={busy} data-testid="kept-card">
  <p class="visually-hidden" role="status">{announce}</p>
  {#if card !== null && title !== null}
    <fieldset class="kept-card__rows">
      <legend class="visually-hidden">{O.keptWhich}</legend>
      <div class="kept-card__row" data-on={usesKept || undefined} data-testid="kept-card-row">
        <label class="kept-card__option">
          <input class="kept-card__radio" type="radio" name="{uid}-card" checked={usesKept} onchange={() => { use(true); }} data-testid="kept-card-use" />
          <span class="kept-card__dot" aria-hidden="true"></span>
          <CardArt brand={card.brand} />
          <span class="kept-card__stack">
            <span class="kept-card__name"><span aria-hidden="true">{title.shown}</span><span class="visually-hidden">{title.spoken}</span></span>
            {#if expiry !== null}<span class="kept-card__sub">{O.keptExpires(expiry)}</span>{/if}
          </span>
        </label>
        <IconButton icon="trash" label={O.keptForgetLabel(title.spoken)} variant="bare" class="kept-card__forget" onclick={forget} data-testid="kept-card-forget" />
      </div>
      <label class="kept-card__row kept-card__option" data-on={!usesKept || undefined}>
        <input class="kept-card__radio" type="radio" name="{uid}-card" checked={!usesKept} onchange={() => { use(false); }} data-testid="kept-card-other" />
        <span class="kept-card__dot" aria-hidden="true"></span>
        <span class="kept-card__blank" aria-hidden="true"><Icon name="card-pay" alone /></span>
        <span class="kept-card__stack">
          <span class="kept-card__name">{O.keptOther}</span>
          <span class="kept-card__sub">{O.keptOtherWhere}</span>
        </span>
      </label>
    </fieldset>
  {:else}
    <label class="kept-card__save" for="{uid}-save">
      <input
        id="{uid}-save"
        class="kept-card__box"
        type="checkbox"
        bind:this={checkbox}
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

    /* The two rows: a hairline between them, the picked one's dot filled gold. */
    .kept-card__rows {
      display: grid;
      margin: calc(-1 * var(--space-1)) 0;
      padding: 0;
      border: 0;
      min-inline-size: 0;
    }

    .kept-card__row {
      display: flex;
      align-items: center;
      min-block-size: 3.75rem;
    }

    .kept-card__row + .kept-card__row {
      border-block-start: 1px solid var(--color-divider);
    }

    .kept-card__option {
      position: relative;
      display: flex;
      flex: 1;
      align-items: center;
      gap: var(--space-3);
      min-inline-size: 0;
      min-block-size: 3.75rem;
      cursor: pointer;
    }

    /* The native radio, invisible over the whole row: keyboards and screen readers use it. */
    .kept-card__radio {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    .kept-card__dot {
      flex: none;
      inline-size: 1.375rem;
      block-size: 1.375rem;
      box-sizing: border-box;
      border: 2px solid var(--color-text-muted);
      border-radius: 50%;
    }

    [data-on] > .kept-card__dot,
    [data-on] .kept-card__option > .kept-card__dot {
      border-width: 7px;
      border-color: var(--color-gold);
    }

    .kept-card__option:has(.kept-card__radio:focus-visible) .kept-card__dot {
      outline: 3px solid var(--color-focus);
      outline-offset: 3px;
    }

    /* Another card: a card's dashed outline where the kept one has its face. */
    .kept-card__blank {
      display: grid;
      flex: none;
      place-items: center;
      inline-size: 46px;
      block-size: 30px;
      box-sizing: border-box;
      border: 1.5px dashed var(--color-text-muted);
      border-radius: 5px;
      color: var(--color-text-muted);
    }

    .kept-card__blank :global(svg) {
      inline-size: 1.125rem;
      block-size: 1.125rem;
    }

    .kept-card__stack {
      display: grid;
      flex: 1;
      gap: 1px;
      min-inline-size: 0;
    }

    .kept-card__name {
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }

    .kept-card__sub {
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1.2;
    }

    /* The bin: its 48 px target ends at the panel's edge. */
    .kept-card__row :global(.kept-card__forget) {
      flex: none;
      margin-inline-end: calc(-1 * var(--space-2));
      color: var(--color-text-muted);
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
