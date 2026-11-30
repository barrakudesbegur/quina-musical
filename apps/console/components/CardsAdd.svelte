<!--
  «Cartrons venuts» in the menu (D234, part 1; logic/cards-add.ts): the presenters add the cards sold on the night to
  the cards in play, a range («400-450») or single numbers («452, 460»), and take out one entered by mistake. One
  field, two buttons under it: «Afegeix» and «Treu». The TextField (B9) previews in its hint what «Afegeix» would add
  and what «Treu» would take out (only «Treu»'s when every typed card is in play already); why they can't shows in red
  once the typing is over, never while a range is half typed: once the field is left, what's wrong for both (a typo, a
  number that isn't a printed card); once a button is pressed, that button's own too (all in play already for
  «Afegeix», none in play for «Treu»). «Afegeix» sends the typed cards (`addCardsInPlay { ranges }`), «Treu» too
  (`removeCardsInPlay { ranges }`); the engine merges them or takes them out, so two consoles at once keep each other's
  changes. Its answer (`outcome`, the model's: `cards.lastAdd` or `cards.lastRemove` for this console's reqId) empties
  the field and shows a green Notice (E4, NOTICES.accepted) with what joined and what was in already, or what was
  taken out and what wasn't in (ANIMATIONS.md › cards-added); a refusal of numbers that aren't printed (`invalid`, the
  numbers in its detail) leaves the typed numbers and names them in the hint, in red. Either stays until the field is
  typed in again. Any other refusal is the console's usual toast. No confirmation: a card taken out by mistake goes
  back with «Afegeix». In the menu's second column, under «La nit». Hooks: data-testid="cards-add",
  data-testid="cards-remove" («Treu»).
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
  import { cardsToAdd, cardsToRemove, typingError, type CardsAddError, type CardsAddOutcome, type CardsAddRules } from '../logic/cards-add.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  interface Props {
    /** The engine's `cards.inPlay` ("1-210, 400-440") and its count. */
    inPlay: string;
    count: number;
    rules: CardsAddRules;
    /** «Afegeix» can't be sent now (`addCardsInPlay`). */
    disabled?: boolean;
    /** «Treu» can't be sent now (`removeCardsInPlay`). */
    removeDisabled?: boolean;
    /** The engine's answer to this console's last add or remove (ConsoleModel.cardsAddOutcome), or null. */
    outcome?: CardsAddOutcome | null;
    /** What's typed (bindable: a parent may start it). */
    value?: string;
    /** Send the typed cards (as ranges) to add; false when the command couldn't leave this device. */
    onadd: (ranges: string) => boolean;
    /** Send the typed cards (as ranges) to take out; false when the command couldn't leave this device. */
    onremove: (ranges: string) => boolean;
    /** Brought into view and highlighted (the no-cards banner opened the menu for it); false again once it closes. */
    spot?: boolean;
  }

  let { inPlay, count, rules, disabled = false, removeDisabled = false, outcome = null, value = $bindable(''), onadd, onremove, spot = false }: Props = $props();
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

  /** The typing is over (the field left, or a button pressed): only then a problem shows, in red (modern-web-guidance
   *  validate-input-after-interaction: «400-» is on its way to a range, not a mistake). */
  let committed = $state(false);
  /** The button that ended the typing (its own problems show too); null when the field was left. */
  let action = $state<'add' | 'remove' | null>(null);
  /** The answer the field was typed in again after (it no longer shows). */
  let dismissed = $state.raw<CardsAddOutcome | null>(null);

  const shown = $derived(outcome !== dismissed ? outcome : null);
  const toAdd = $derived(cardsToAdd(inPlay, value, rules));
  const toRemove = $derived(cardsToRemove(inPlay, value, rules));
  /** The red line: the engine's refusal, else, once the typing is over, the pressed button's problem (or, the field
   *  left, one both buttons share). */
  const typedProblem = $derived.by(() => {
    if (!committed || toAdd.empty) return null;
    if (action === 'add') return toAdd.error;
    if (action === 'remove') return toRemove.error;
    return typingError(toAdd.error) ? toAdd.error : null;
  });
  const shownError = $derived(shown?.kind === 'refused' ? shown.error : typedProblem);
  const hint = $derived(shownError ? errorText(shownError) : previewText());
  const done = $derived(
    shown?.kind === 'added'
      ? S.cardsAdd.done({ count: shown.addedCount, ranges: shown.added }, { count: shown.alreadyCount, ranges: shown.alreadyIn }, count)
      : shown?.kind === 'removed'
        ? S.cardsAdd.removed({ count: shown.removedCount, ranges: shown.removed }, { count: shown.notInCount, ranges: shown.notIn }, count)
        : null,
  );

  // The engine took them: the field empties.
  $effect(() => {
    if (shown?.kind !== 'added' && shown?.kind !== 'removed') return;
    untrack(() => {
      value = '';
      committed = false;
    });
  });

  /** What the buttons would do: «Afegeix»'s preview, with what «Treu» would take out after it; only «Treu»'s when every
   *  typed card is in play already. */
  function previewText(): string {
    if (toAdd.empty || typingError(toAdd.error)) return S.cardsAdd.hint;
    const removable = toRemove.ranges ? toRemove : null;
    if (!toAdd.added.length) return removable ? S.cardsAdd.allIn(removable.removed.length, removable.removedRanges) : S.cardsAdd.hint;
    if (!toAdd.ranges) return S.cardsAdd.hint;
    const add = S.cardsAdd.preview(toAdd.added.length, toAdd.addedRanges, toAdd.already);
    return removable ? add + S.cardsAdd.removeClause(removable.removed.length, removable.removedRanges) : add;
  }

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
      case 'notIn':
        return S.cardsAdd.error.notIn(error.ranges, error.count);
      case 'tooLong':
        return action === 'remove' ? S.cardsAdd.error.tooLongRemove : S.cardsAdd.error.tooLong;
      case 'refused':
        return action === 'remove' ? S.cardsAdd.error.refusedRemove : S.cardsAdd.error.refused;
    }
  }

  /** A button pressed (Enter in the field is «Afegeix»): the typing is over, and the typed cards go when they can. */
  function press(pressed: 'add' | 'remove'): void {
    committed = true;
    action = pressed;
    // A new try: the last answer gives way to this one's.
    dismissed = outcome;
    if (pressed === 'add' && !disabled && toAdd.ranges) onadd(toAdd.ranges);
    if (pressed === 'remove' && !removeDisabled && toRemove.ranges) onremove(toRemove.ranges);
  }

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    press('add');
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
      onblur={() => ((committed = value.trim() !== ''), (action = null))}
    />
    <div class="cards-add__buttons">
      <MiniButton {...MINI.cardsAdd} type="submit" disabled={disabled || toAdd.empty} />
      <MiniButton {...MINI.cardsRemove} disabled={removeDisabled || toRemove.empty} data-testid="cards-remove" onclick={() => press('remove')} />
    </div>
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

  /* The field across the card (the column is narrow), «Afegeix» and «Treu» side by side under its hint. */
  .cards-add__form {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .cards-add__form > :global(.text-field) {
    align-self: stretch;
  }

  .cards-add__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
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
