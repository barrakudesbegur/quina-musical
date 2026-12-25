<script lang="ts">
  // The card the bank keeps (Redsys pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5), under «Targeta»'s tab in
  // «Com pagues?» while the event keeps cards (`redsys.savedCards`), the Cistella's and an order's page's alike. comandes's
  // structure (D632, c10bae0) in our look (D635, the user's pick C, 18 Dec):
  // - a card kept: two ListRows with radios, a hairline between them: the card (CardFace, a paper card with the brand's
  //   mark; «···1234», a screen reader hearing «Visa acabada en 1234», «Caduca 12/29» under it; a bin at the end that
  //   forgets it), or «Una altra targeta» (CardFace dashed, «A la pàgina segura del banc»). With the card, the button
  //   shows only «Demanar i pagar 12,50 €» (a screen reader hears «amb la targeta acabada en 1234» after it); with the
  //   other, «… amb targeta»;
  // - none kept: «A la pàgina segura del banc.» (PayChoices' line), then the Switch «Recorda-la per a la propera», never
  //   on to start with, for this payment only, sent as `saveCard` (consent is the only lawful ground to keep a card: EDPB
  //   Recommendations 02/2021, CJEU Planet49, Visa's and Mastercard's stored-credential rules).
  // Where the card is typed on this page (`redsys.cardForm`, comandes ADR 0021, 23 Dec: `form`), its box (TypedCardBox)
  // takes the place of «A la pàgina segura del banc.»: with none kept, over the switch; with one kept, under the rows once
  // «Una altra targeta» («Escriu-la aquí mateix») is picked. An event that types cards and keeps none shows only the box.
  // Its motion: `kept-card-in` (it drops in as Bizum's panel does, 260 ms; a fade with reduced motion). The button is the
  // pay area's.
  import { tick as afterUpdate } from 'svelte';
  import CardFace from '../../../../packages/ui/components/CardFace.svelte';
  import IconButton from '../../../../packages/ui/components/IconButton.svelte';
  import ListRow from '../../../../packages/ui/components/ListRow.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import Switch from '../../../../packages/ui/components/Switch.svelte';
  import { haptic } from '../haptics.ts';
  import { keptCardExpiry, keptCardTitle } from '../logic/bank-pay.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import type { TypedCardForm } from '../pay/typed-card.svelte.ts';
  import { O } from '../strings.ts';
  import TypedCardBox from './TypedCardBox.svelte';

  interface Props {
    store: OrderingStore;
    /** A payment is on its way: nothing changes. */
    busy: boolean;
    /** The event keeps cards (`redsys.savedCards`): the card kept, and the switch that offers to keep the next one. */
    keeps: boolean;
    /** The card is typed on this page; null: on the bank's. */
    form: TypedCardForm | null;
  }

  let { store, busy, keeps, form }: Props = $props();
  const uid = $props.id();

  const card = $derived(keeps ? store.savedCard : null);
  /** The button pays with the card kept (else the bank's page). */
  const usesKept = $derived(card !== null && !store.otherCard);
  const title = $derived(card === null ? null : keptCardTitle(card));
  const expiry = $derived(card === null ? null : keptCardExpiry(card.expiry));
  let announce = $state('');
  let forgetFailed = $state(false);
  let root: HTMLDivElement | undefined = $state();

  function use(kept: boolean): void {
    haptic('pick');
    store.setOtherCard(!kept);
  }

  async function forget(): Promise<void> {
    haptic('pick');
    announce = '';
    forgetFailed = false;
    const done = store.forgetSavedCard();
    // The rows go with the bin: the focus goes to the switch that offers to keep the next one.
    void afterUpdate().then(() => root?.querySelector<HTMLButtonElement>('[data-testid="kept-card-save"]')?.focus());
    if (await done) {
      announce = O.keptForgotten;
    } else {
      forgetFailed = true;
      haptic('warning');
    }
  }
</script>

<div class="kept-card" inert={busy} data-testid="kept-card" bind:this={root}>
  <p class="visually-hidden" role="status">{announce}</p>
  {#if card !== null && title !== null}
    <div class="kept-card__rows" role="radiogroup" aria-label={O.keptWhich}>
      <ListRow
        mark="radio"
        name="{uid}-card"
        title={title.shown}
        spoken={title.spoken}
        sub={expiry === null ? null : O.keptExpires(expiry)}
        checked={usesKept}
        onselect={() => { use(true); }}
        data-testid="kept-card-row"
        inputTestid="kept-card-use"
      >
        {#snippet leading()}<CardFace brand={card.brand ?? null} />{/snippet}
        {#snippet trailing()}<IconButton icon="trash" label={O.keptForgetLabel(title.spoken)} variant="bare" onclick={() => void forget()} data-testid="kept-card-forget" />{/snippet}
      </ListRow>
      <ListRow
        mark="radio"
        name="{uid}-card"
        title={O.keptOther}
        sub={form === null ? O.keptOtherWhere : O.keptOtherHere}
        checked={!usesKept}
        onselect={() => { use(false); }}
        inputTestid="kept-card-other"
      >
        {#snippet leading()}<CardFace variant="dashed" />{/snippet}
      </ListRow>
    </div>
    {#if forgetFailed}
      <Notice layout="box" color="red" icon="warning" live="assertive" text={O.keptForgetFailed} />
    {/if}
  {/if}
  <!-- One place for the box, so the card being typed stays when the card kept is forgotten. -->
  {#if form !== null && !usesKept}<TypedCardBox {form} />{/if}
  {#if card === null && keeps}
    <Switch
      label={O.keptSave}
      checked={store.saveCardTicked}
      onchange={(on: boolean) => {
        haptic('pick');
        store.setSaveCard(on);
      }}
      data-testid="kept-card-save"
    />
  {/if}
</div>

<style>
  @layer app {
    .kept-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .kept-card__rows {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      margin-block: calc(-1 * var(--space-2));
    }

    @media (prefers-reduced-motion: no-preference) {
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

    :global(.player[data-motion='reduced']) .kept-card {
      animation: kept-card-fade 160ms backwards;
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
