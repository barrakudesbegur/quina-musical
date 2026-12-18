<script lang="ts">
  // «Com pagues?» (UX.md § 4.5, § 4.7, § 7.1, § 7.5), in two steps (D632, comandes db291d9; the user, 18 Dec: "first pick
  // the payment method, and then the ui changes to that specific payment needs. but the other options are made smaller
  // in case he wants to switch"). Both apps draw comandes's design; the Cistella and an order's page (PayOrder) use it.
  // - **First step** (nothing picked: a phone's first order): the ways to pay as big picture cards, two to a row, a name
  //   each and no sub-line (ChoiceCards), in two labelled groups so the card online and the terminal can't be taken for
  //   each other: «Ara, amb el mòbil» (on Redsys «Bizum», its symbol in the card's ink with its name under it like the
  //   others, and «Targeta», the bank's page; else one «Targeta») and «Quan te la portem» («Quan la recullis» for a
  //   pickup that doesn't say where they are: «Efectiu», «Datàfon»).
  // - **Second step** (one picked, or a later order opening on the way used last): the cards shrink to one row of small
  //   cards (the two pairs side by side, a little more room between them; the group labels for screen readers only; two
  //   rows of two with large text), still one tap to switch, and under them one plain panel (the card surface, a soft
  //   shadow: no tint, border or notch, "it looks like a warning") holds what the picked one needs: on Stripe the
  //   wallets that work here and the card form's pick, the line for the card (`choiceLine`), the pay-first note under a
  //   handover card, and what the caller puts there (`panel`: Bizum's field, the card kept, «Amb què pagaràs?», the
  //   order page's button).
  // Under the card minimum the cards that pay now are disabled with a chip and the panel says why. While the wallets
  // haven't all answered the cards hold their place unseen (`method-in`, 5 s at most). Motion: `pay-step` (the cards
  // fly to their small places, a View Transition, and the panel slides in), ANIMATIONS.md › Ordering.
  import { flushSync, type Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { slide, type TransitionConfig } from 'svelte/transition';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import { unbrokenHyphens } from '../../../../packages/ui/components/choice-cards.ts';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { tick } from '../haptics.ts';
  import { cardOf, choiceLabel, choiceLine, isLater, offeredCards, offeredMethods, whenLabel, type ChoiceRules, type PayCard, type PayChoice } from '../logic/pay-method.ts';
  import { WALLET_WAIT_MS } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    rules: ChoiceRules;
    /** Every wallet has answered, or none can (logic/pay-method.ts `walletsSettled`): the cards can be drawn. */
    settled: boolean;
    /** The way shown picked (null: none yet, the first step; or the wallets still answering). */
    picked: PayChoice | null;
    /** A member brings it (a delivery, or a pickup that says where): «Quan te la portem», else «Quan la recullis». */
    comesToThem: boolean;
    /** Paying now is under the minimum (`0,50 €`): its cards are disabled with this amount, and the panel says why. */
    minimum: string | null;
    /** In a handover card's panel: it'll be collected before it's prepared (checkout.ts `payFirstNote`). */
    firstNote: string | null;
    labelledby: string;
    onpick: (choice: PayChoice) => void;
    /** On the panel, after its line: Bizum's field, the card kept, the notes and coins, a button. */
    panel?: Snippet<[PayCard]> | undefined;
    /** Bumped when «Targeta» should take the focus (Bizum refused more tries: «Paga amb targeta»). */
    focusCard?: number;
    /** «Targeta» pays with the card the bank keeps (KeptCardPanel says it): no line about the bank's page. */
    keptCard?: boolean;
  }

  let { rules, settled, picked, comesToThem, minimum, firstNote, labelledby, onpick, panel, focusCard = 0, keptCard = false }: Props = $props();
  const uid = $props.id();

  const ICONS = { bizum: 'bizum-symbol', card: 'card-pay', cash: 'banknote-coin', terminal: 'pay-terminal' } as const;

  const way = $derived(rules.way);
  const cards = $derived(offeredCards(rules));
  const pickedCard = $derived(picked === null ? null : cardOf(picked));
  /** The second step: a way is picked, the cards are small and its panel is under them. */
  const chosen = $derived(pickedCard !== null);
  const groups = $derived(
    [false, true].map((later) => ({ later, cards: cards.filter((card) => isLater(card) === later) })).filter((group) => group.cards.length > 0),
  );
  const optionsOf = (group: readonly PayCard[]): ChoiceCard<PayCard>[] =>
    group.map((card) => {
      const off = !isLater(card) && rules.nowBlocked;
      return { id: card, label: choiceLabel(card), disabled: off, note: off && minimum !== null ? O.minimumChip(minimum) : null, picture: { kind: 'icon', icon: ICONS[card] } };
    });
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

  /**
   * A card tapped. From the first step, `pay-step`: a same-document View Transition (the root marked
   * `data-vt='pay-step'`, so no other transition's rules apply) in which each card has a name only meanwhile, so it
   * flies from its big place to its small one; the rest of the page changes at once (no root crossfade) and the panel
   * slides in. Only where the browser has View Transitions (Chrome 111, Safari 18; the element-scoped kind is Chrome
   * 147's only) and motion is on, as the product page's `group-fold`; else the change is at once.
   */
  function choose(id: PayCard): void {
    // On Stripe «Targeta» starts on the first wallet that works here (its panel says the rest).
    const next = id === 'card' && stripeMethods.length > 0 ? (stripeMethods[0] ?? 'card') : id;
    if (chosen || root === undefined || !('startViewTransition' in document) || !motionAllowed(root)) {
      onpick(next);
      return;
    }
    const named = [...root.querySelectorAll<HTMLElement>('.choice-cards__card')];
    named.forEach((card, i) => {
      card.style.setProperty('view-transition-name', `pay-${uid.replaceAll(/[^\w-]/g, '')}-${String(i)}`);
    });
    const html = document.documentElement;
    html.dataset['vt'] = 'pay-step';
    const transition = document.startViewTransition(() => {
      onpick(next);
      flushSync();
    });
    transition.ready.catch(() => undefined);
    void transition.finished.finally(() => {
      for (const card of named) card.style.removeProperty('view-transition-name');
      if (html.dataset['vt'] === 'pay-step') delete html.dataset['vt'];
    });
  }

  /** `pay-step`'s panel: it slides open under the small cards (220 ms); with reduced motion it's there at once. */
  function panelIn(node: Element): TransitionConfig {
    return motionAllowed(node) ? slide(node, { duration: 220, easing: cubicOut }) : { duration: 0 };
  }
</script>

<div class="pay-choices" data-testid="pay-choices" data-step={chosen ? 'two' : 'one'} data-held={held || undefined} aria-busy={held || undefined} inert={held} bind:this={root}>
  <div class="pay-choices__groups">
    {#each groups as group (group.later)}
      <div class="pay-choices__group" data-group={group.later ? 'later' : 'now'} style:--group-cards={group.cards.length}>
        <p class="pay-choices__when" class:visually-hidden={chosen} id="{uid}-{group.later ? 'later' : 'now'}">{whenLabel(group.later, comesToThem)}</p>
        <div use:tick={'.choice-cards__card'}>
          <ChoiceCards
            options={optionsOf(group.cards)}
            layout={chosen ? 'row' : 'grid'}
            value={pickedCard !== null && group.cards.includes(pickedCard) ? [pickedCard] : []}
            labelledby="{labelledby} {uid}-{group.later ? 'later' : 'now'}"
            onchange={(ids: PayCard[]) => {
              const id = ids[0];
              if (id !== undefined) choose(id);
            }}
          />
        </div>
      </div>
    {/each}
  </div>
  {#if pickedCard !== null}
    <div class="pay-choices__panel" data-testid="pay-panel" data-card={pickedCard} in:panelIn>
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
      {#if isLater(pickedCard) && firstNote !== null}<p class="pay-choices__note" data-testid="pay-first-note">{unbrokenHyphens(firstNote)}</p>{/if}
      {#if panel}{@render panel(pickedCard)}{/if}
    </div>
  {/if}
</div>

<style>
  @layer app {
    .pay-choices {
      container: pay-choices / inline-size;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .pay-choices__groups {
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

    /* The first step: compact big cards, one picture size for every drawing, two to a row. */
    .pay-choices :global(.choice-cards) {
      --cards-min: 5.5rem;
    }

    .pay-choices :global(.choice-cards__picture) {
      height: 2.75rem;
    }

    .pay-choices :global(.choice-cards[data-pictures] .choice-cards__icon > svg) {
      width: 2.75rem;
      height: 2.75rem;
    }

    /* The second step: one row of small cards, the two pairs side by side with a little more room between them than
       between a pair's cards; icons 24 px over 13 px names. */
    .pay-choices[data-step='two'] .pay-choices__groups {
      display: flex;
      gap: var(--space-3);
    }

    /* Each pair as wide as its cards, so every small card is the same width. */
    .pay-choices[data-step='two'] .pay-choices__group {
      flex: var(--group-cards, 1) 1 0;
      min-width: 0;
      gap: 0;
    }

    .pay-choices[data-step='two'] :global(.choice-cards) {
      --cards-gap: 0.375rem;
      --cards-pad: var(--space-2) var(--space-1);
      --cards-font: 0.8125rem;
      --cards-icon: 1.5rem;
      --cards-min: 3.75rem;
    }

    .pay-choices[data-step='two'] :global(.choice-cards__picture) {
      height: 1.5rem;
    }

    .pay-choices[data-step='two'] :global(.choice-cards__piece) {
      gap: 0.125rem;
    }

    /* Large text: two rows of two, so no name is cut. */
    @container pay-choices (width < 17.5em) {
      .pay-choices[data-step='two'] .pay-choices__groups {
        flex-direction: column;
        gap: var(--space-2);
      }
    }

    /* What the picked one needs: a plain panel on the card surface with a soft shadow; nothing that reads as a warning
       (no tint, no coloured border, no notch). Empty (cash with no «Amb què pagaràs?»): no panel. */
    .pay-choices__panel {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      padding: var(--space-3);
      border-radius: var(--radius-lg);
      background: var(--color-navy);
      box-shadow: var(--shadow-floating);

      &:not(:has(*)) {
        display: none;
      }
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

    /* pay-step's flight (only while the root says `pay-step`, so no other View Transition changes): the cards move and
       shrink to their small places on the spring; the page around them changes at once, and stays tappable. */
    @supports (view-transition-name: none) {
      :global(html[data-vt='pay-step']::view-transition) {
        pointer-events: none;
      }

      :global(html[data-vt='pay-step']::view-transition-old(root)),
      :global(html[data-vt='pay-step']::view-transition-new(root)) {
        animation: none;
      }

      :global(html[data-vt='pay-step']::view-transition-group(*)) {
        animation-duration: 260ms;
        animation-timing-function: var(--ease-bounce);
      }

      @media (prefers-reduced-motion: reduce) {
        :global(html[data-vt='pay-step']::view-transition-group(*)),
        :global(html[data-vt='pay-step']::view-transition-old(*)),
        :global(html[data-vt='pay-step']::view-transition-new(*)) {
          animation: none !important;
        }
      }
    }

    @keyframes pay-choices-in {
      from {
        opacity: 0;
      }
    }
  }
</style>
