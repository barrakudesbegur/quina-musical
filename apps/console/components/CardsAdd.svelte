<!--
  «Cartrons venuts» in the menu (D234, part 1; logic/cards-add.ts): the presenters add the cards sold on the night to
  the cards in play, a range («400-450») or single numbers («452, 460»). The TextField (B9) previews what «Afegeix»
  would add in its hint; why it can't (a typo, a number that isn't a printed card, all in play already) shows in red
  once the typing is over (the field left, or «Afegeix» pressed), never while a range is half typed. «Afegeix» sends
  the typed cards (`addCardsInPlay { ranges }`); the engine merges them, so two consoles adding at once keep both.
  Its answer (`outcome`, the model's: `cards.lastAdd` for this console's reqId) empties the field and shows a green
  Notice (E4, NOTICES.accepted) with what joined and what was in already (ANIMATIONS.md › cards-added); a refusal of
  numbers that aren't printed (`invalid`, the numbers in its detail) leaves the typed numbers and names them in the
  hint, in red. Either stays until the field is typed in again. Any other refusal is the console's usual toast. In the
  menu's second column, under «La nit». Hooks: data-testid="cards-add".
  `spot` (D335, ANIMATIONS.md › cards-spot): the console's «Cap cartró en joc» banner opened the menu for this card.
  It scrolls into the middle of the menu, takes the focus (its field is next) and, once the scroll is over, an orange
  ring that fades; with reduced motion it jumps there and the ring stays still until the menu closes.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import { MINI, NOTICES } from '../actions.ts';
  import { cardsToAdd, type CardsAddError, type CardsAddOutcome, type CardsAddRules } from '../logic/cards-add.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  interface Props {
    /** The engine's `cards.inPlay` ("1-210, 400-440") and its count. */
    inPlay: string;
    count: number;
    rules: CardsAddRules;
    disabled?: boolean;
    /** The engine's answer to this console's last add (ConsoleModel.cardsAddOutcome), or null. */
    outcome?: CardsAddOutcome | null;
    /** What's typed (bindable: a parent may start it). */
    value?: string;
    /** Send the typed cards (as ranges); false when the command couldn't leave this device. */
    onadd: (ranges: string) => boolean;
    /** Brought into view and highlighted (the no-cards banner opened the menu for it); false again once it closes. */
    spot?: boolean;
  }

  let { inPlay, count, rules, disabled = false, outcome = null, value = $bindable(''), onadd, spot = false }: Props = $props();
  const uid = $props.id();
  let section = $state<HTMLElement | null>(null);
  /** The ring is on: after the scroll that `spot` asked for (cards-spot). */
  let spotted = $state(false);
  /** The latest scroll asked for: an older one finishing late doesn't ring (modern-web-guidance scroll-completion-effects). */
  let spotRun = 0;

  $effect(() => {
    if (!spot) {
      spotted = false;
      return;
    }
    untrack(() => void bringIntoView(++spotRun));
  });

  async function bringIntoView(run: number): Promise<void> {
    // The menu's dialog opens in the same update: wait for it to be shown and laid out.
    await tick();
    await new Promise(requestAnimationFrame);
    if (run !== spotRun || !section) return;
    const smooth = matchMedia('(prefers-reduced-motion: no-preference)').matches;
    // A promise where scroll methods return one (Chrome); elsewhere the ring starts as the scroll does.
    await section.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'instant' });
    if (run !== spotRun || !spot) return;
    section.focus({ preventScroll: true });
    spotted = true;
  }

  /** The typing is over (the field left, or «Afegeix» pressed): only then a problem shows, in red (modern-web-guidance
   *  validate-input-after-interaction: «400-» is on its way to a range, not a mistake). */
  let committed = $state(false);
  /** The answer the field was typed in again after (it no longer shows). */
  let dismissed = $state.raw<CardsAddOutcome | null>(null);

  const shown = $derived(outcome !== dismissed ? outcome : null);
  const preview = $derived(cardsToAdd(inPlay, value, rules));
  const shownError = $derived(shown?.kind === 'refused' ? shown.error : committed && !preview.empty ? preview.error : null);
  const hint = $derived(
    shownError
      ? errorText(shownError)
      : preview.empty || preview.error
        ? S.cardsAdd.hint
        : S.cardsAdd.preview(preview.added.length, preview.addedRanges, preview.already),
  );
  const done = $derived(
    shown?.kind === 'added'
      ? S.cardsAdd.done({ count: shown.addedCount, ranges: shown.added }, { count: shown.alreadyCount, ranges: shown.alreadyIn }, count)
      : null,
  );

  // The engine took them: the field empties.
  $effect(() => {
    if (shown?.kind !== 'added') return;
    untrack(() => {
      value = '';
      committed = false;
    });
  });

  function errorText(error: CardsAddError): string {
    switch (error.kind) {
      case 'token':
        return S.cardsAdd.error.token(error.token);
      case 'tooLarge':
        return S.cardsAdd.error.tooLarge(error.token);
      case 'unknown':
        return S.cardsAdd.error.unknown(error.ranges, error.count);
      case 'already':
        return S.cardsAdd.error.already;
      case 'tooLong':
        return S.cardsAdd.error.tooLong;
      case 'refused':
        return S.cardsAdd.error.refused;
    }
  }

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    committed = true;
    // A new try: the last answer gives way to this one's.
    dismissed = outcome;
    if (disabled || !preview.ranges) return;
    onadd(preview.ranges);
  }
</script>

<section class="menu-group cards-add" aria-labelledby="{uid}-title" data-testid="cards-add" tabindex="-1" data-anim="cards-spot" data-spot={spotted || undefined} bind:this={section}>
  <h3 class="menu-group__title" id="{uid}-title"><Icon name="cards" />{S.cardsAdd.title}</h3>
  <p class="cards-add__now">
    {#if count > 0}
      <strong>{S.cardsAdd.inPlay(count)}</strong><span class="cards-add__ranges">{inPlay}</span>
    {:else}
      {S.cardsAdd.none}
    {/if}
  </p>
  <form class="cards-add__form" onsubmit={submit}>
    <TextField
      label={S.cardsAdd.field}
      placeholder={S.cardsAdd.placeholder}
      autocomplete="off"
      spellcheck={false}
      enterkeyhint="done"
      {hint}
      invalid={shownError !== null}
      bind:value
      oninput={() => ((dismissed = outcome), (committed = false))}
      onblur={() => (committed = value.trim() !== '')}
    />
    <MiniButton {...MINI.cardsAdd} type="submit" disabled={disabled || preview.empty} />
  </form>
  {#if done}<Notice {...NOTICES.accepted} class="cards-add__done" text={done} />{/if}
</section>

<style>
  @layer app {
  .cards-add__now {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px var(--space-2);
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text);
  }

  .cards-add__ranges {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
  }

  /* The field across the card (the column is narrow), «Afegeix» under its hint. */
  .cards-add__form {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .cards-add__form > :global(.text-field) {
    align-self: stretch;
  }

  /* cards-added: the Notice fades in (opacity, so either way). */
  .cards-add :global(.cards-add__done) {
    animation: cards-added 200ms var(--ease-out) both;
  }

  @keyframes cards-added {
    from {
      opacity: 0;
    }
  }

  /* cards-spot (D335): the default action's orange ring round the card, with a light orange wash, held a moment and
     faded (opacity only); still with reduced motion. The card takes the focus: after a tap it draws no focus ring
     (:focus-visible), after a key it does. */
  .cards-add {
    position: relative;
  }

  .cards-add[data-spot]::after {
    content: '';
    position: absolute;
    inset: calc(-1 * var(--ring-gap) - var(--line-width));
    border: var(--ring-width) solid var(--default-ring);
    border-radius: calc(var(--radius-lg) + var(--ring-gap));
    background: color-mix(in srgb, var(--default-ring) 12%, transparent);
    pointer-events: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .cards-add[data-spot]::after {
      animation: cards-spot var(--dur-cards-spot) linear both;
    }
  }

  @keyframes cards-spot {
    0% {
      opacity: 0;
    }

    8%,
    55% {
      opacity: 1;
    }

    100% {
      opacity: 0;
    }
  }
  }
</style>
