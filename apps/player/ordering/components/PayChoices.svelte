<script lang="ts">
  // «Com pagues?» (UX.md § 4.5, § 4.7, § 7.1, § 7.5; D632, comandes c10bae0), the Cistella's and an order's page's
  // (PayOrder). The user, 18 Dec: "first pick the payment method, and then the ui changes to that specific payment
  // needs. but the other options are made smaller in case he wants to switch", then "could look like a button group,
  // tabs… so we win some space back and they look related".
  // - **Folder tabs** (a way picked: always in the Cistella, the way used last or Bizum; D635, the user's pick C of
  //   «Com pagues?» round 3, 18 Dec): the ways as the console's folder tabs stacked for a phone (OptionTabs
  //   look='folder': icon over name, evenly spaced, «Ara, amb el mòbil» and «Quan te la portem» for screen readers
  //   only), the picked tab raised and joined to the ink-outlined Tray under it, which holds what the picked way needs:
  //   on Stripe the wallets that work here and the card form's pick, the line for the card (`choiceLine`), the pay-first
  //   note under a handover way, and the caller's `panel` (Bizum's field, the card kept, «Amb què pagaràs?», the order
  //   page's button). With large text the icons go and the names stay (OptionTabs' container query).
  // - **The big cards** only where nothing is known (an order's page that never said how it would be paid): picture
  //   cards two to a row in their two labelled groups (ChoiceCards); a pick turns them into the card above.
  // Under the card minimum the ways that pay now are disabled (the panel says why). While the wallets haven't all
  // answered it holds its place unseen (`method-in`, 5 s at most). Motion: `pay-step` (ANIMATIONS.md › Ordering): the
  // big cards' first pick slides the needs open; a tab's rise is OptionTabs' `option-rise`.
  import type { Snippet } from 'svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import { unbrokenHyphens } from '../../../../packages/ui/components/choice-cards.ts';
  import OptionTabs, { type OptionTab } from '../../../../packages/ui/components/OptionTabs.svelte';
  import Tray from '../../../../packages/ui/components/Tray.svelte';
  import { tick } from '../haptics.ts';
  import { cardOf, choiceLabel, choiceLine, isLater, offeredCards, offeredMethods, whenLabel, type ChoiceRules, type PayCard, type PayChoice } from '../logic/pay-method.ts';
  import { WALLET_WAIT_MS } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    rules: ChoiceRules;
    /** Every wallet has answered, or none can (logic/pay-method.ts `walletsSettled`): the ways can be drawn. */
    settled: boolean;
    /** The way shown picked (null: none yet, the big cards; or the wallets still answering). */
    picked: PayChoice | null;
    /** A member brings it (a delivery, or a pickup that says where): «Quan te la portem», else «Quan la recullis». */
    comesToThem: boolean;
    /** Paying now is under the minimum (`0,50 €`): its ways are disabled, and the panel says why. */
    minimum: string | null;
    /** In a handover way's panel: it'll be collected before it's prepared (checkout.ts `payFirstNote`). */
    firstNote: string | null;
    labelledby: string;
    onpick: (choice: PayChoice) => void;
    /** Under the tabs, after the line: Bizum's field, the card kept, the notes and coins, a button. */
    panel?: Snippet<[PayCard]> | undefined;
    /** Bumped when «Targeta» should take the focus (Bizum refused more tries: «Paga amb targeta»). */
    focusCard?: number;
    /** «Targeta»'s panel says where the card is paid (a card kept, or typed on this page: KeptCardPanel): no line about the bank's page. */
    cardSaid?: boolean;
  }

  let { rules, settled, picked, comesToThem, minimum, firstNote, labelledby, onpick, panel, focusCard = 0, cardSaid = false }: Props = $props();
  const uid = $props.id();

  const ICONS = { bizum: 'bizum-symbol', card: 'card-pay', cash: 'banknotes', terminal: 'pay-terminal' } as const;

  const way = $derived(rules.way);
  const cards = $derived(offeredCards(rules));
  const pickedCard = $derived(picked === null ? null : cardOf(picked));
  /** A way is picked: the one card with its tabs (else the big cards). */
  const chosen = $derived(pickedCard !== null);
  const groups = $derived(
    [false, true].map((later) => ({ later, cards: cards.filter((card) => isLater(card) === later) })).filter((group) => group.cards.length > 0),
  );
  const off = (card: PayCard): boolean => !isLater(card) && rules.nowBlocked;
  const optionsOf = (group: readonly PayCard[]): ChoiceCard<PayCard>[] =>
    group.map((card) => ({
      id: card,
      label: choiceLabel(card),
      disabled: off(card),
      note: off(card) && minimum !== null ? O.minimumChip(minimum) : null,
      picture: { kind: 'icon', icon: ICONS[card] },
    }));
  /** On Stripe, «Targeta»'s panel picks between the wallets that work here and the card form. */
  const stripeMethods = $derived(way.kind === 'stripe' ? offeredMethods(way, rules.wallets) : []);
  const line = $derived(pickedCard === null || (pickedCard === 'card' && cardSaid) ? null : choiceLine(pickedCard, way, comesToThem));

  // The ways wait for the wallets only while they could show, and never longer than the flow waits for an element.
  let waitedOut = $state(false);
  const waiting = $derived(way.kind === 'stripe' && !rules.nowBlocked && !settled);
  $effect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => (waitedOut = true), WALLET_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  });
  const held = $derived(waiting && !waitedOut);

  let root: HTMLDivElement | undefined = $state();
  let focusSeen = 0;
  $effect(() => {
    if (focusCard === focusSeen) return;
    focusSeen = focusCard;
    root?.querySelector<HTMLInputElement>('input[data-option="card"]')?.focus();
  });

  /** The folder tabs: the ways in their order, a way under the minimum disabled. */
  const tabs = $derived(
    groups.flatMap((group): OptionTab<PayCard>[] =>
      group.cards.map((card) => ({
        id: card,
        label: choiceLabel(card),
        icon: ICONS[card],
        disabled: off(card),
        describedby: `${uid}-${group.later ? 'later' : 'now'}`,
      })),
    ),
  );

  /** A way tapped (a disabled one can't be: its radio is disabled). On Stripe «Targeta» starts on the first wallet. */
  function choose(id: PayCard): void {
    if (off(id) || id === pickedCard) return;
    onpick(id === 'card' && stripeMethods.length > 0 ? (stripeMethods[0] ?? 'card') : id);
  }

</script>

<div class="pay-choices" data-testid="pay-choices" data-step={chosen ? 'two' : 'one'} data-held={held || undefined} aria-busy={held || undefined} inert={held} bind:this={root}>
  {#if !chosen}
    <div class="pay-choices__ways pay-choices__groups">
      {#each groups as group (group.later)}
        <div class="pay-choices__group" data-group={group.later ? 'later' : 'now'}>
          <p class="pay-choices__when" id="{uid}-{group.later ? 'later' : 'now'}">{whenLabel(group.later, comesToThem)}</p>
          <div use:tick={'.choice-cards__card'}>
            <ChoiceCards
              options={optionsOf(group.cards)}
              value={[]}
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
  {:else if pickedCard !== null}
    {#each groups as group (group.later)}
      <span class="visually-hidden" id="{uid}-{group.later ? 'later' : 'now'}">{whenLabel(group.later, comesToThem)}</span>
    {/each}
    <div class="pay-choices__folder" use:tick={'.option-tabs__option'}>
      <OptionTabs class="pay-choices__ways" options={tabs} value={pickedCard} {labelledby} name="{uid}-way" onchange={choose} />
      <Tray line="ink" padding="s">
        <div class="pay-choices__needs" data-testid="pay-panel" data-card={pickedCard}>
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
      </Tray>
    </div>
  {/if}
</div>

<style>
  @layer app {
    .pay-choices {
      container: pay-choices / inline-size;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    /* ---- the big cards (an order's page that never said how) ---- */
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

    /* ---- the folder tabs over the outlined Tray (OptionTabs look='folder', Tray line='ink') ---- */
    .pay-choices__folder {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    .pay-choices__needs {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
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

    /* method-in: held, the ways keep their place unseen; drawn, they come in at once (a fade in full motion). */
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
