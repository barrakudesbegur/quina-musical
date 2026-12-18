<script lang="ts">
  // «Com pagues?» (18 Dec, comandes 142fbdc, both apps; UX.md § 4.5, § 4.7, § 7.1, § 7.5): the ways to pay as picture
  // cards, two to a row, a name each and no sub-line (ChoiceCards, as «Com t'ho donem?»), in two labelled groups so the
  // card online and the terminal can't be taken for each other: «Ara, amb el mòbil» (on Redsys «Bizum», its mark only,
  // and «Targeta», the bank's page; else one «Targeta») and «Quan te la portem» («Quan la recullis» for a pickup that
  // doesn't say where they are: «Efectiu», «Datàfon»). The picked card opens a panel right under its group, in the
  // card's gold, with a notch pointing up at it: on Stripe the wallets that work here and the card form's pick, the line
  // for the card (`choiceLine`), the pay-first note under a handover card, and what the caller puts there (`panel`:
  // Bizum's field, «Amb què pagaràs?», the order page's button). Under the card minimum the cards that pay now are
  // disabled with a chip and the panel says why. While the wallets haven't all answered the cards hold their place unseen
  // (`method-in`, 5 s at most). The Cistella and an order's page (PayOrder) both use it.
  import type { Snippet } from 'svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import { unbrokenHyphens } from '../../../../packages/ui/components/choice-cards.ts';
  import { tick } from '../haptics.ts';
  import { cardOf, choiceLabel, choiceLine, isLater, offeredCards, offeredMethods, whenLabel, type ChoiceRules, type PayCard, type PayChoice } from '../logic/pay-method.ts';
  import { WALLET_WAIT_MS } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    rules: ChoiceRules;
    /** Every wallet has answered, or none can (logic/pay-method.ts `walletsSettled`): the cards can be drawn. */
    settled: boolean;
    /** The way shown picked (null: none, an order that never said, or the wallets still answering). */
    picked: PayChoice | null;
    /** A member brings it (a delivery, or a pickup that says where): «Quan te la portem», else «Quan la recullis». */
    comesToThem: boolean;
    /** Paying now is under the minimum (`0,50 €`): its cards are disabled with this amount, and the panel says why. */
    minimum: string | null;
    /** In a handover card's panel: it'll be collected before it's prepared (checkout.ts `payFirstNote`). */
    firstNote: string | null;
    labelledby: string;
    onpick: (choice: PayChoice) => void;
    /** In the picked card's panel, after its line: Bizum's field, the notes and coins, a button. */
    panel?: Snippet<[PayCard]> | undefined;
    /** Bumped when «Targeta» should take the focus (Bizum refused more tries: «Paga amb targeta»). */
    focusCard?: number;
    /** «Targeta» pays with the card the bank keeps (KeptCardPanel says it): no line about the bank's page. */
    keptCard?: boolean;
  }

  let { rules, settled, picked, comesToThem, minimum, firstNote, labelledby, onpick, panel, focusCard = 0, keptCard = false }: Props = $props();
  const uid = $props.id();

  const BIZUM = { src: new URL('../assets/bizum-mark.svg', import.meta.url).href, width: 168.2, height: 50 };
  const ICONS = { card: 'card-pay', cash: 'banknote-coin', terminal: 'pay-terminal' } as const;

  const way = $derived(rules.way);
  const cards = $derived(offeredCards(rules));
  const pickedCard = $derived(picked === null ? null : cardOf(picked));
  const groups = $derived(
    [false, true].map((later) => ({ later, cards: cards.filter((card) => isLater(card) === later) })).filter((group) => group.cards.length > 0),
  );
  const optionsOf = (group: readonly PayCard[]): ChoiceCard<PayCard>[] =>
    group.map((card) => {
      const off = !isLater(card) && rules.nowBlocked;
      const base = { id: card, label: choiceLabel(card), disabled: off, note: off && minimum !== null ? O.minimumChip(minimum) : null };
      // Bizum's own mark says its name: written once more, it would read twice.
      return card === 'bizum' ? { ...base, labelHidden: true, picture: { kind: 'logo', ...BIZUM } } : { ...base, picture: { kind: 'icon', icon: ICONS[card] } };
    });
  /** Where the notch points: the middle of the picked card's column, two to a row (one alone: the middle). */
  const notchOf = (group: readonly PayCard[]): string => {
    if (group.length === 1) return '50%';
    const index = pickedCard === null ? 0 : group.indexOf(pickedCard);
    return `${String(((index % 2) + 0.5) * 50)}%`;
  };
  /** On Stripe, «Targeta»'s panel picks between the wallets that work here and the card form. */
  const stripeMethods = $derived(way.kind === 'stripe' ? offeredMethods(way, rules.wallets) : []);
  const line = $derived(pickedCard === null || (pickedCard === 'card' && keptCard) ? null : choiceLine(pickedCard, way, comesToThem));

  // The cards wait for the wallets only while they could show, and never longer than the flow waits for an element.
  let waitedOut = $state(false);
  const waiting = $derived(way.kind === 'stripe' && !rules.nowBlocked && !settled);
  $effect(() => {
    if (!waiting) return;
    const off = setTimeout(() => (waitedOut = true), WALLET_WAIT_MS);
    return () => {
      clearTimeout(off);
    };
  });
  const held = $derived(waiting && !waitedOut);

  let root: HTMLDivElement | undefined = $state();
  let focusSeen = 0;
  $effect(() => {
    if (focusCard === focusSeen) return;
    focusSeen = focusCard;
    root?.querySelector<HTMLButtonElement>('[data-option="card"]')?.focus();
  });
</script>

<div class="pay-choices" data-testid="pay-choices" data-held={held || undefined} aria-busy={held || undefined} inert={held} bind:this={root}>
  {#each groups as group (group.later)}
    <div class="pay-choices__group" data-group={group.later ? 'later' : 'now'}>
      <p class="pay-choices__when" id="{uid}-{group.later ? 'later' : 'now'}">{whenLabel(group.later, comesToThem)}</p>
      <div use:tick={'.choice-cards__card'}>
        <ChoiceCards
          options={optionsOf(group.cards)}
          value={pickedCard !== null && group.cards.includes(pickedCard) ? [pickedCard] : []}
          labelledby="{labelledby} {uid}-{group.later ? 'later' : 'now'}"
          onchange={(ids: PayCard[]) => {
            const id = ids[0];
            if (id === undefined) return;
            // On Stripe «Targeta» starts on the first wallet that works here (its panel says the rest).
            onpick(id === 'card' && stripeMethods.length > 0 ? (stripeMethods[0] ?? 'card') : id);
          }}
        />
      </div>
      {#if pickedCard !== null && group.cards.includes(pickedCard)}
        <div class="pay-choices__panel" style:--notch={notchOf(group.cards)} data-testid="pay-panel" data-card={pickedCard}>
          {#if pickedCard === 'card' && stripeMethods.length > 1 && picked !== null}
            <ChoiceChips
              options={stripeMethods.map((method) => ({ id: method, label: choiceLabel(method) }))}
              value={[picked]}
              label={O.payCard}
              onchange={(ids: string[]) => {
                const id = stripeMethods.find((method) => method === ids.at(-1));
                if (id !== undefined) onpick(id);
              }}
            />
          {/if}
          {#if rules.nowBlocked && minimum !== null}<p class="pay-choices__line" data-testid="pay-minimum">{O.amountTooLow(minimum)}</p>{/if}
          {#if line !== null}<p class="pay-choices__line" data-testid="pay-line">{line}</p>{/if}
          {#if group.later && firstNote !== null}<p class="pay-choices__note" data-testid="pay-first-note">{unbrokenHyphens(firstNote)}</p>{/if}
          {#if panel}{@render panel(pickedCard)}{/if}
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  @layer app {
    .pay-choices {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .pay-choices__group {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    .pay-choices__when {
      margin: 0;
      padding-inline: var(--space-1);
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    /* Compact cards: one picture size for the mark and the drawings, two to a row. */
    .pay-choices :global(.choice-cards) {
      --cards-min: 5.5rem;
      --cards-logo: 1.75rem;
    }

    .pay-choices :global(.choice-cards__picture) {
      height: 2.75rem;
    }

    .pay-choices :global(.choice-cards[data-pictures] .choice-cards__icon > svg) {
      width: 2.75rem;
      height: 2.75rem;
    }

    /* Bizum's card has its mark alone: it takes the label's room too. */
    .pay-choices :global([data-option='bizum'] .choice-cards__piece) {
      align-content: center;
    }

    /* The picked card's panel: right under its group, in the card's gold, a notch pointing up at the card. */
    .pay-choices__panel {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      margin-top: var(--space-2);
      padding: var(--space-3);
      border: var(--line-width) solid var(--color-gold);
      border-radius: var(--radius-lg);
      background: color-mix(in oklab, var(--color-gold) 14%, var(--color-navy));
    }

    .pay-choices__panel::before {
      content: '';
      position: absolute;
      inset-block-start: calc(-0.5rem - var(--line-width) / 2);
      inset-inline-start: calc(var(--notch, 50%) - 0.5rem);
      inline-size: 1rem;
      block-size: 1rem;
      border-block-start: var(--line-width) solid var(--color-gold);
      border-inline-start: var(--line-width) solid var(--color-gold);
      background: inherit;
      rotate: 45deg;
    }

    .pay-choices__line,
    .pay-choices__note {
      margin: 0;
      font-size: var(--text-sm);
      text-wrap: pretty;
    }

    .pay-choices__line {
      color: var(--color-text);
      font-weight: 700;
    }

    .pay-choices__note {
      color: var(--color-text);
      font-weight: 800;
    }

    /* method-in: held, the cards keep their place unseen; drawn, they come in at once (a fade in full motion). */
    .pay-choices[data-held] {
      visibility: hidden;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .pay-choices:not([data-held]) {
        animation: pay-choices-in 160ms var(--ease-out);
      }
    }

    @keyframes pay-choices-in {
      from {
        opacity: 0;
      }
    }
  }
</style>
