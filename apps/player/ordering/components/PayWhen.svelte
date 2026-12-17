<script lang="ts">
  // «Com pagues?» on a Redsys event (P6; UX.md § 4.5; mockups a4, a5): two picture cards side by side, as «Com t'ho
  // donem?»'s, each a monocolour line drawing in the card's ink: «Paga ara» (a fist holding up a phone, a bank card on
  // its screen: `phone-hand`; sub «Bizum o targeta», or «Targeta o Bizum» without Bizum from this page) and «En rebre-ho»
  // (an open hand with a banknote and a coin: `cash-hand`; sub «Efectiu o targeta»), only where the event allows unpaid
  // orders, disabled with today's reasons past its limits («Ja en tens una per pagar»). One «Paga ara» card alone when
  // paying later isn't offered, but with Bizum, where the panel says it all. Under the cards, `under` (the Bizum panel while «Paga ara» is picked), then one quiet line:
  // a disabled card's reason (red) or what «En rebre-ho» means.
  import type { Snippet } from 'svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import { O } from '../strings.ts';

  type When = 'now' | 'later';
  interface Props {
    /** The card picked (null: neither can be: nothing takes payments and paying later is blocked). */
    picked: When | null;
    /** «Paga ara»'s sub says Bizum first (`redsys.bizumRequest`). */
    bizum: boolean;
    /** Paying now is under the card minimum: «Paga ara» disabled with this reason. */
    minimumNote: string | null;
    /** «En rebre-ho»: offered (`note`: why it can't be picked now, or null), or null: not offered. */
    later: { readonly note: string | null } | null;
    /** The Bizum panel is the only way here: no cards. */
    bizumAlone: boolean;
    labelledby: string;
    onpick: (when: When) => void;
    /** Under the cards while «Paga ara» is picked: the Bizum panel. */
    under?: Snippet | undefined;
  }

  let { picked, bizum, minimumNote, later, bizumAlone, labelledby, onpick, under }: Props = $props();
  const uid = $props.id();

  const options = $derived.by((): ChoiceCard<When>[] => {
    const cards: ChoiceCard<When>[] = [{ id: 'now', label: O.payNow, sub: bizum ? O.payNowBizum : O.payNowBank, picture: { kind: 'icon', icon: 'phone-hand' }, disabled: minimumNote !== null }];
    if (later !== null) cards.push({ id: 'later', label: O.payLater, sub: O.payLaterShort, picture: { kind: 'icon', icon: 'cash-hand' }, disabled: later.note !== null });
    return cards;
  });
  const note = $derived(minimumNote ?? later?.note ?? null);
  /** One choice with Bizum is no choice (an order placed, to pay): the section is «Paga amb Bizum» (the page's title). */
  const cardsShown = $derived(!bizumAlone);
  /** A disabled card's reason first, else what «En rebre-ho» means. */
  const caption = $derived(note ?? (picked === 'later' ? O.payLaterSub : null));
</script>

<div class="pay-when" data-testid="pay-when" data-alone={later === null || undefined}>
  {#if cardsShown}<ChoiceCards
    {options}
    value={picked === null ? [] : [picked]}
    {labelledby}
    describedby={caption === null ? undefined : `${uid}-caption`}
    onchange={(ids: When[]) => {
      const choice = ids.at(-1);
      if (choice !== undefined) onpick(choice);
    }}
  />{/if}
  {#if caption !== null}
    <p class="pay-when__caption" id="{uid}-caption" data-note={note !== null || undefined} data-testid="pay-when-caption">{caption}</p>
  {/if}
  {#if under}{@render under()}{/if}
</div>

<style>
  @layer app {
    .pay-when {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .pay-when__caption {
      margin: 0;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
      text-wrap: pretty;
    }

    .pay-when__caption[data-note] {
      color: var(--color-danger-on-night);
    }
  }
</style>
