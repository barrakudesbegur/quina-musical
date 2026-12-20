<script lang="ts">
  import { tick, untrack } from 'svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import {
    cardsToAdd,
    cardsToRemove,
    typingError,
    type CardsAddError,
    type CardsAddOutcome,
    type CardsAddRules,
  } from '../logic/cards-add.ts';
  import { S } from '../strings.ts';

  import SectionTitle from './SectionTitle.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import { parseCardRanges, formatCardRanges } from '@quina/protocol';
  interface Props {
    special?: (id: number) => boolean;
    code?: string | null;
    saved?: boolean;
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

  let {
    special = () => false,
    code,
    saved,
    inPlay,
    count,
    rules,
    disabled = false,
    removeDisabled = false,
    outcome = null,
    value = $bindable(''),
    onadd,
    onremove,
    spot = false,
  }: Props = $props();
  const uid = $props.id();
  const list = $derived.by(() => {
    const ids = parseCardRanges(inPlay);
    return [ids.filter((id) => !special(id)), ids.filter((id) => special(id))];
  });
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

<form class="block ledger" id="sold" data-anchor tabindex="-1" onsubmit={submit} bind:this={section} class:spotted data-testid="cards-add">
  <div class="hrow">
    <SectionTitle icon="ticket">Cartrons venuts</SectionTitle>{#key count}<Chip
        class="qty"
        size="s"
        color="gold"
        label={count + ' en joc'}
      />{/key}
  </div>
  <div class="ranges">
    {#each list as group, i}<span>{i ? 'Especials' : 'Normals'} <b>{group.length ? formatCardRanges(group) : '—'}</b></span>{/each}
  </div>
  <div class="hrow">
    <TextField
      class="short-field quiet-label"
      id={uid + '-entered'}
      name="cards"
      label="Números o intervals"
      placeholder="Ex. 21-30, 42"
      autocomplete="off"
      bind:value
      aria-describedby={uid + '-hint'}
      oninput={() => {
        dismissed = outcome;
        committed = false;
        action = null;
      }}
      onblur={() => (committed = true)}
      invalid={!!shownError}
    />
    <MiniButton
      type="submit"
      class="sell"
      size="xs"
      color="gold"
      disabled={disabled || !toAdd.ranges}
      label={'Afegeix' + (toAdd.ranges ? ' ' + toAdd.added.length : '')}
    />
    <MiniButton
      class="take"
      size="xs"
      disabled={removeDisabled || !toRemove.ranges}
      data-testid="cards-remove"
      onclick={() => press('remove')}
      label={'Treu' + (toRemove.ranges ? ' ' + toRemove.removed.length : '')}
    />
  </div>
  <div id={uid + '-hint'} class="cards-hint" aria-live="polite">
    {#if done}{done}
    {:else if shownError}<b class="bad">{hint}</b>
    {:else if !toAdd.empty && !typingError(toAdd.error)}
      {#if toAdd.ranges}Nous <b>{toAdd.addedRanges}</b>
      {/if}
      {#if toRemove.ranges}En joc <b>{toRemove.removedRanges}</b>{/if}
    {/if}
  </div>
  {#if code}
    <div id="code" tabindex="-1" class="hrow code">
      <span>{saved ? 'Últim codi desat' : 'Codi de recuperació'}</span>
      <output class="reveal">{code}</output>
    </div>
  {/if}
</form>
