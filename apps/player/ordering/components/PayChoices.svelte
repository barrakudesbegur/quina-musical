<script lang="ts">
  // «Com pagues?» (UX.md § 4.5, § 4.7, § 7.1, § 7.5; D632, comandes c10bae0), the Cistella's and an order's page's
  // (PayOrder). The user, 18 Dec: "first pick the payment method, and then the ui changes to that specific payment
  // needs. but the other options are made smaller in case he wants to switch", then "could look like a button group,
  // tabs… so we win some space back and they look related".
  // - **One card** (a way picked: always in the Cistella, the way used last or Bizum): the ways to pay as a row of tabs
  //   on top (a segmented control: icon 22 px over the name at 13 px), «Ara, amb el mòbil» and «Quan te la portem» split
  //   by a hairline, their names for screen readers only; the picked tab on a soft gold highlight, its icon and name in
  //   gold, the others in the muted text colour. Under a hairline, on the same card, what the picked way needs: on
  //   Stripe the wallets that work here and the card form's pick, the line for the card (`choiceLine`), the pay-first
  //   note under a handover way, and the caller's `panel` (Bizum's field, the card kept, «Amb què pagaràs?», the order
  //   page's button). Two rows of two with large text.
  // - **The big cards** only where nothing is known (an order's page that never said how it would be paid): picture
  //   cards two to a row in their two labelled groups (ChoiceCards); a pick turns them into the card above.
  // Under the card minimum the ways that pay now are disabled (the panel says why). While the wallets haven't all
  // answered it holds its place unseen (`method-in`, 5 s at most). Motion: `pay-step` (ANIMATIONS.md › Ordering).
  import { flushSync, type Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { slide, type TransitionConfig } from 'svelte/transition';
  import ChoiceCards, { type ChoiceCard } from '../../../../packages/ui/components/ChoiceCards.svelte';
  import ChoiceChips from '../../../../packages/ui/components/ChoiceChips.svelte';
  import { unbrokenHyphens } from '../../../../packages/ui/components/choice-cards.ts';
  import { nextEnabled } from '../../../../packages/ui/components/roving.ts';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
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
    /** A card is kept at the bank (KeptCardPanel's two rows say where each pays): no line about the bank's page. */
    keptCard?: boolean;
  }

  let { rules, settled, picked, comesToThem, minimum, firstNote, labelledby, onpick, panel, focusCard = 0, keptCard = false }: Props = $props();
  const uid = $props.id();
  const vt = uid.replaceAll(/[^\w-]/g, '');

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
  /** The tabs' one Tab stop: the picked one, else the first usable. */
  const stop = $derived(cards.find((card) => card === pickedCard && !off(card)) ?? cards.find((card) => !off(card)));
  /** On Stripe, «Targeta»'s panel picks between the wallets that work here and the card form. */
  const stripeMethods = $derived(way.kind === 'stripe' ? offeredMethods(way, rules.wallets) : []);
  const line = $derived(pickedCard === null || (pickedCard === 'card' && keptCard) ? null : choiceLine(pickedCard, way, comesToThem));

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
    root?.querySelector<HTMLButtonElement>('[data-option="card"]')?.focus();
  });

  /**
   * What a pick moves, by a same-document View Transition (`pay-step`): the big cards into their tabs (`cards`), or the
   * highlight to the new tab (`thumb`, each tab's face drawn above it). The names are set only meanwhile, so no other
   * transition takes them for its own.
   */
  let morph = $state<'cards' | 'thumb' | null>(null);

  /**
   * A way tapped. Where the browser has View Transitions (Chrome 111, Safari 18; the element-scoped kind is Chrome 147's
   * only) and motion is on, the root marked `data-vt='pay-step'` so no other transition's rules apply; else at once.
   */
  function choose(id: PayCard): void {
    if (off(id) || id === pickedCard) return;
    // On Stripe «Targeta» starts on the first wallet that works here (its panel says the rest).
    const next = id === 'card' && stripeMethods.length > 0 ? (stripeMethods[0] ?? 'card') : id;
    if (root === undefined || !('startViewTransition' in document) || !motionAllowed(root)) {
      onpick(next);
      return;
    }
    morph = chosen ? 'thumb' : 'cards';
    const named: HTMLElement[] = [];
    if (morph === 'cards') {
      for (const card of root.querySelectorAll<HTMLElement>('.choice-cards__card[data-option]')) {
        card.style.setProperty('view-transition-name', `pay-${vt}-way-${card.dataset['option'] ?? ''}`);
        named.push(card);
      }
    }
    flushSync();
    const html = document.documentElement;
    html.dataset['vt'] = 'pay-step';
    const transition = document.startViewTransition(() => {
      onpick(next);
      flushSync();
    });
    transition.ready.catch(() => undefined);
    void transition.finished.finally(() => {
      for (const card of named) card.style.removeProperty('view-transition-name');
      morph = null;
      if (html.dataset['vt'] === 'pay-step') delete html.dataset['vt'];
    });
  }

  /** The arrow keys move the pick along the tabs (one Tab stop, the radio group pattern), skipping disabled ones. */
  function onkeydown(event: KeyboardEvent, card: PayCard): void {
    const index = nextEnabled(
      cards.map((each) => ({ disabled: off(each) })),
      cards.indexOf(card),
      event.key,
    );
    const target = index === null ? undefined : cards[index];
    if (target === undefined) return;
    event.preventDefault();
    root?.querySelector<HTMLButtonElement>(`.pay-choices__tab[data-option="${target}"]`)?.focus();
    choose(target);
  }

  /** `pay-step`'s needs: they slide open under the tabs (220 ms) the first time; with reduced motion, at once. */
  function needsIn(node: Element): TransitionConfig {
    return motionAllowed(node) ? slide(node, { duration: 220, easing: cubicOut }) : { duration: 0 };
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
  {:else}
    <div class="pay-choices__card">
      {#each groups as group (group.later)}
        <span class="visually-hidden" id="{uid}-{group.later ? 'later' : 'now'}">{whenLabel(group.later, comesToThem)}</span>
      {/each}
      <div class="pay-choices__ways pay-choices__tabs" role="radiogroup" aria-labelledby={labelledby} use:tick={'.pay-choices__tab'}>
        {#each groups as group (group.later)}
          <div class="pay-choices__tab-group" data-group={group.later ? 'later' : 'now'} style:--group-cards={group.cards.length}>
            {#each group.cards as card (card)}
              {@const on = card === pickedCard}
              <button
                type="button"
                class="pay-choices__tab"
                role="radio"
                aria-checked={on}
                aria-disabled={off(card) || undefined}
                aria-describedby="{uid}-{group.later ? 'later' : 'now'}"
                tabindex={card === stop ? 0 : -1}
                data-option={card}
                data-picked={on || undefined}
                data-touch="tab"
                style:view-transition-name={morph === 'cards' ? `pay-${vt}-way-${card}` : undefined}
                onclick={() => {
                  choose(card);
                }}
                onkeydown={(event) => {
                  onkeydown(event, card);
                }}
              >
                {#if on}<span class="pay-choices__thumb" style:view-transition-name={morph === 'thumb' ? `pay-${vt}-thumb` : undefined}></span>{/if}
                <span class="pay-choices__face" style:view-transition-name={morph === 'thumb' ? `pay-${vt}-face-${card}` : undefined}>
                  <span class="pay-choices__icon" aria-hidden="true"><Icon name={ICONS[card]} alone /></span>
                  <span class="pay-choices__name">{choiceLabel(card)}</span>
                </span>
              </button>
            {/each}
          </div>
        {/each}
      </div>
      {#if pickedCard !== null}
        <div class="pay-choices__needs" data-testid="pay-panel" data-card={pickedCard} in:needsIn>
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

    /* ---- the one card: the tabs, a hairline, what the picked way needs ---- */
    .pay-choices__card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      padding: var(--space-1);
      border-radius: var(--radius-lg);
      background: var(--color-navy);
      box-shadow: var(--shadow-floating);
    }

    /* «Ara, amb el mòbil» | «Quan te la portem»: each pair as wide as its tabs, a hairline between them. */
    .pay-choices__tabs {
      display: flex;
    }

    .pay-choices__tab-group {
      display: flex;
      flex: var(--group-cards, 1) 1 0;
      gap: var(--space-1);
      min-width: 0;
    }

    .pay-choices__tab-group + .pay-choices__tab-group {
      margin-inline-start: var(--space-1);
      padding-inline-start: var(--space-1);
      border-inline-start: 1px solid var(--color-divider);
    }

    .pay-choices__tab {
      position: relative;
      display: grid;
      flex: 1 1 0;
      place-items: center;
      min-width: 0;
      min-block-size: 3.25rem;
      padding: 0.375rem 0.125rem 0.3125rem;
      border: 0;
      border-radius: calc(var(--radius-lg) - var(--space-1));
      background: none;
      color: var(--color-text-muted);
      font: inherit;
      cursor: pointer;
      transition: color 120ms var(--ease-out);
    }

    .pay-choices__tab[data-picked] {
      color: var(--color-gold);
    }

    .pay-choices__tab[aria-disabled='true'] {
      cursor: not-allowed;
      opacity: 0.45;
    }

    .pay-choices__tab:focus-visible {
      outline: 3px solid var(--color-focus);
      outline-offset: -3px;
    }

    /* The picked one's soft highlight, under its face. */
    .pay-choices__thumb {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background: color-mix(in oklab, var(--color-gold) 18%, transparent);
      view-transition-class: pay-thumb;
    }

    .pay-choices__face {
      position: relative;
      display: grid;
      justify-items: center;
      gap: 0.1875rem;
      view-transition-class: pay-face;
    }

    .pay-choices__icon {
      display: grid;
      place-items: center;
      height: 1.375rem;
    }

    .pay-choices__icon :global(svg) {
      width: 1.375rem;
      height: 1.375rem;
    }

    .pay-choices__name {
      max-width: 100%;
      font-size: 0.8125rem;
      font-weight: 900;
      line-height: 1.15;
      overflow-wrap: anywhere;
    }

    /* Large text: two rows of two, so no name is cut. */
    @container pay-choices (width < 17.5em) {
      .pay-choices__tabs {
        flex-direction: column;
      }

      .pay-choices__tab-group + .pay-choices__tab-group {
        margin: var(--space-1) 0 0;
        padding: var(--space-1) 0 0;
        border-inline-start: 0;
        border-block-start: 1px solid var(--color-divider);
      }
    }

    /* What the picked way needs, on the same card under a hairline; nothing there (cash with no «Amb què pagaràs?»):
       no hairline either. */
    .pay-choices__needs {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      margin-block-start: var(--space-1);
      padding: var(--space-3) var(--space-2) var(--space-2);
      border-block-start: 1px solid var(--color-divider);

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

    /* method-in: held, the ways keep their place unseen; drawn, they come in at once (a fade in full motion). */
    .pay-choices[data-held] {
      visibility: hidden;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .pay-choices:not([data-held]) {
        animation: pay-choices-in 160ms var(--ease-out);
      }
    }

    /* pay-step (only while the root says so, so no other View Transition changes): the highlight slides to the new
       tab, or the big cards fly into their tabs, on the spring; the tabs' faces are drawn above the highlight; the
       page around them changes at once and stays tappable. */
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

      :global(html[data-vt='pay-step']::view-transition-group(.pay-face)) {
        z-index: 1;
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
