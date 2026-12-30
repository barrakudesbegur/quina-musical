<script lang="ts">
  import { untrack } from 'svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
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
  import Reminder from './Reminder.svelte';
  import type { Reminder as ReminderState } from '../attention.svelte.ts';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import { parseCardRanges, formatCardRanges, type LiveCards } from '@quina/protocol';
  interface Props {
    issue?: ReminderState;
    special?: (id: number) => boolean;
    code?: string | null;
    recovery?: string | null;
    saved?: boolean;
    /** The engine's `cards.inPlay` ("1-210, 400-440") and its count. */
    inPlay: string;
    live?: LiveCards;
    onlive?: (on: boolean) => void;
    liveDisabled?: boolean;
    liveOffline?: boolean;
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
  }

  let {
    issue,
    special = () => false,
    code,
    recovery,
    saved,
    inPlay,
    live,
    onlive,
    liveDisabled,
    liveOffline,
    count,
    rules,
    disabled = false,
    removeDisabled = false,
    outcome = null,
    value = $bindable(''),
    onadd,
    onremove,
  }: Props = $props();
  const uid = $props.id();
  const list = $derived.by(() => {
    const ids = parseCardRanges(inPlay);
    return [ids.filter((id) => !special(id)), ids.filter((id) => special(id))];
  });

  /** The typing is over (the field left, or a button pressed): only then a problem shows, in red (modern-web-guidance
   *  validate-input-after-interaction: «400-» is on its way to a range, not a mistake). */
  let committed = $state(false);
  /** The button that ended the typing (its own problems show too); null when the field was left. */
  let action = $state<'add' | 'remove' | null>(null);
  /** The answer the field was typed in again after (it no longer shows). */
  let dismissed = $state.raw<CardsAddOutcome | null>(null);

  // Keep the ends of each interval together when a long mixed list wraps.
  const numbers = (ids: number[]) => formatCardRanges(ids).replaceAll('-', '‑') || '—';
  const shown = $derived(outcome !== dismissed ? outcome : null);
  const toAdd = $derived(cardsToAdd(inPlay, value, rules));
  const toRemove = $derived(cardsToRemove(inPlay, value, rules, live?.enabled ? live.excluded : undefined));
  const deferred = $derived.by(() => {
    const known = new Set([...parseCardRanges(inPlay), ...(live?.excluded ?? [])]);
    return live?.seen.filter((id) => !known.has(id)) ?? [];
  });
  const manual = $derived.by(() => {
    const seen = new Set(live?.seen);
    return parseCardRanges(inPlay).filter((id) => !seen.has(id));
  });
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
        ? live?.enabled
          ? 'Exclusió aplicada. Per desfer-la, fes servir «Afegeix».'
          : S.cardsAdd.removed({ count: shown.removedCount, ranges: shown.removed }, { count: shown.notInCount, ranges: shown.notIn }, count)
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

<form class="block ledger" id="sold" data-anchor tabindex="-1" onsubmit={submit} data-testid="cards-add">
  <div class="hrow">
    <SectionTitle icon="ticket">{live ? 'Cartrons' : 'Cartrons venuts'}</SectionTitle>{#key count}<Chip
        class="qty"
        size="s"
        color="gold"
        label={count + ' en joc'}
      />{/key}
  </div>
  {#if issue}<Reminder {issue} />{/if}
  {#if onlive}
    <Switch size="s" label="Detecció automàtica" checked={live?.enabled ?? false} disabled={liveDisabled} onchange={onlive}
      note={live?.enabled && liveOffline ? 'Sense connexió al núvol. Pots afegir cartrons a mà.' :
        live && !live.enabled ? 'En pausa. Es conserven els cartrons en joc.' :
        'Afegeix els cartrons que la gent segueix al mòbil. No confirma cap venda.'}
    />
  {/if}
  {#if live}
    <div class="ranges">
      <span>Normals <b>{list[0].length}</b></span>
      <span>Especials <b>{list[1].length}</b></span>
    </div>
  {:else}
    <div class="ranges">
      {#each list as group, i}<span>{i ? 'Especials' : 'Normals'} <b>{group.length ? formatCardRanges(group) : '—'}</b></span>{/each}
    </div>
  {/if}
  <div class="hrow">
    <TextField
      class="short-field quiet-label"
      id={uid + '-entered'}
      name="cards"
      disabled={disabled && removeDisabled}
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
      label={(live?.enabled ? 'Exclou' : 'Treu') + (toRemove.ranges ? ' ' + toRemove.removed.length : '')}
    />
  </div>
  <div id={uid + '-hint'} class="cards-hint" aria-live="polite">
    {#if done}{done}
    {:else if shownError}<b class="bad">{hint}</b>
    {:else if !toAdd.empty && !typingError(toAdd.error)}
      {#if toAdd.ranges}Nous <b>{toAdd.addedRanges}</b>
      {/if}
      {#if toRemove.ranges}{live?.enabled ? 'Per excloure' : 'En joc'} <b>{toRemove.removedRanges}</b>{/if}
    {/if}
  </div>
  {#if live}
    {#if deferred.length}
      <p>Els nous cartrons detectats entraran després del Desgraciat. Fes servir «Afegeix» per incloure’ls ara.</p>
    {/if}
    <details class="live-cards">
      <summary>{live.seen.length} al mòbil · {manual.length} només a mà · {live.excluded.length === 1 ? '1 exclòs' : live.excluded.length + ' exclosos'}</summary>
      <div class="ranges">
        {#if deferred.length}<span>Per a les quines següents <b>{numbers(deferred)}</b></span>{/if}
        <span>Només a mà <b>{numbers(manual)}</b></span>
        <span>Exclosos <b>{numbers(live.excluded)}</b></span>
        {#each list as group, i}
          <span>{i ? 'Especials' : 'Normals'} en joc <b>{numbers(group)}</b></span>
        {/each}
        <span>Vistos al mòbil <b>{numbers(live.seen)}</b></span>
      </div>
      {#if live.excluded.length}<p>Els exclosos només tornen a entrar amb «Afegeix».</p>{/if}
    </details>
  {/if}
  {#if code}
    <div id="code" tabindex="-1" class="hrow code">
      <span>{saved ? 'Últim codi desat' : 'Codi de recuperació'}</span>
      <output class="reveal">{code}</output>
    </div>
    {#if recovery}
      <details class="live-cards recovery">
        <summary>Codi amb els cartrons</summary>
        <label for={uid + '-recovery'}>Copia la línia sencera i enganxa-la a «Recupera amb el codi» del Mac de recanvi.</label>
        <textarea id={uid + '-recovery'} rows="2" readonly value={recovery} onfocus={(e) => e.currentTarget.select()}></textarea>
      </details>
    {/if}
  {/if}
</form>
