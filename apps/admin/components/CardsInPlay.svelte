<!-- Cards in play, for long lists typed at a desk (D634, Q18 a): ranges with a live preview, added with «Afegeix»
     (`addCardsInPlay`) or taken out with «Treu» (`removeCardsInPlay`), as the console's «Cartrons venuts» does: the
     engine merges them, so Admin never replaces the whole list and two devices at once keep each other's changes. They
     are Game data (the engine's journal, not the plan): in «La nit». -->
<script lang="ts">
  import LiveCardList from '../../../packages/ui/components/LiveCardList.svelte';
  import type { ShowStore } from '../../../packages/ui/client/show.svelte.ts';
  import type { CommandTracker } from '../state/commands.svelte.ts';
  import { cardTypeLabel, type PrintedCardType } from '../../../packages/ui/data/card-types.ts';
  import type { GamePlan } from '../../../packages/ui/plan.ts';
  import { gameRound } from '../logic/game-round.ts';
  import { RANGES_MAX_LENGTH, previewCardRanges, type CardTypes, type RangesError } from '../logic/cards-preview.ts';
  import { S } from '../strings.ts';
  import CommandStatus from './CommandStatus.svelte';

  let {
    show,
    commands,
    cardTypes,
    catalogFailed,
    types = [],
    plan = null,
  }: {
    show: ShowStore;
    commands: CommandTracker;
    /** Card id → printed type (cards.json). */
    cardTypes: CardTypes | null;
    catalogFailed: boolean;
    /** The types' names (knownCardTypes). */
    types?: readonly PrintedCardType[];
    /** The Game plan: the round the engine's count is for (F73: out of play, the round to come). */
    plan?: GamePlan | null;
  } = $props();

  const engine = $derived(show.state?.cards ?? null);
  /** Who the engine's valid cards count for: the round in play, else the round to come (F73). */
  const forRound = $derived.by(() => {
    const named = show.state ? gameRound(show.state, plan) : null;
    if (!named?.coming) return S.cards.currentRound;
    return named.round ? S.cards.comingRound(S.round(named.round, plan)) : null;
  });
  let text = $state('');

  const preview = $derived(previewCardRanges(text, cardTypes));
  const live = $derived(engine?.liveCards);
  const canSend = $derived(preview.ok && preview.count > 0 && commands.canSend);
  /** The engine's answer to the last add or remove, once its state says it (cards.lastAdd / lastRemove by reqId). */
  let sent = $state<string | null>(null);
  const added = $derived(engine?.lastAdd && engine.lastAdd.reqId === sent ? engine.lastAdd : null);
  const removed = $derived(engine?.lastRemove && engine.lastRemove.reqId === sent ? engine.lastRemove : null);

  function errorText(error: RangesError): string {
    switch (error.kind) {
      case 'token':
        return S.cards.error.token(error.token);
      case 'tooLarge':
        return S.cards.error.tooLarge(error.token);
      case 'tooLong':
        return S.cards.error.tooLong(error.length, RANGES_MAX_LENGTH);
      case 'other':
        return error.message;
    }
  }

  // A new phone can refresh the snapshot while someone is typing the next range.
  const answered = $derived(added?.reqId ?? removed?.reqId ?? null);
  $effect(() => {
    if (answered) text = '';
  });

  function send(cmd: 'addCardsInPlay' | 'removeCardsInPlay') {
    if (!canSend) return;
    sent = commands.send(cmd, null, { ranges: preview.ranges }).reqId;
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    send('addCardsInPlay');
  }
</script>

<section class="panel surface cards-in-play" aria-labelledby="cards-title">
  <h2 class="panel__title" id="cards-title">{S.cards.title}</h2>
  {#if live && engine}
    <p class="panel__help">{engine.liveEditionMismatch ? S.cards.mismatch : live.enabled ? S.cards.live : S.cards.paused} · {S.cards.count(engine.inPlayCount)}</p>
    <LiveCardList
      ranges={engine.inPlay}
      {live}
      typeOf={id => cardTypes?.get(id)}
      standing={show.state?.round.kind === 'desgraciat' && !show.state.outOfPlay}
    />
  {:else}
    <p class="panel__help">{S.cards.help}</p>
  {/if}

  <form class="cards-in-play__form" onsubmit={submit}>
    <label class="field">
      <span class="field__label">{S.cards.label}</span>
      <textarea
        rows="2"
        bind:value={text}
        placeholder="1-180, 200-215, 400-460"
        spellcheck="false"
        autocomplete="off"
        aria-describedby="cards-preview"
        aria-invalid={!preview.ok}
      ></textarea>
    </label>

    <div class="cards-in-play__preview" id="cards-preview" aria-live="polite">
      {#if preview.error}
        <p class="notice notice--error">{errorText(preview.error)}</p>
      {:else if text.trim()}
        <p class="cards-in-play__counts">
          <strong>{S.cards.count(preview.count)}</strong>
          {#if preview.types}
            {#each preview.types.byType as t (t.type)} · {S.cards.ofType(cardTypeLabel(t.type, types).name, t.count)}{/each}
          {/if}
        </p>
        {#if preview.types && preview.types.unknownCount}
          <p class="notice notice--warn">{S.cards.unknown(preview.types.unknownCount, preview.types.unknownRanges)}</p>
        {/if}
        {#if catalogFailed}<p class="panel__help">{S.cards.typesUnknown}</p>{/if}
        <p class="cards-in-play__send">
          {S.cards.willSend}: <code>{preview.ranges || '—'}</code>
        </p>
      {/if}
    </div>

    <div class="panel__actions">
      <button type="submit" data-color="orange" disabled={!canSend}>{S.cards.add}</button>
      <button type="button" onclick={() => send('removeCardsInPlay')} disabled={!canSend}>{live?.enabled ? S.cards.exclude : S.cards.remove}</button>
      <CommandStatus record={commands.last('addCardsInPlay')} />
      <CommandStatus record={commands.last('removeCardsInPlay')} />
    </div>
    {#if added}<p class="notice notice--ok" role="status">{S.cards.added(added.added, added.alreadyIn)}</p>{/if}
    {#if removed}<p class="notice notice--ok" role="status">{removed.excluded ? S.cards.excluded(removed.excluded) : S.cards.removed(removed.removed, removed.notIn)}</p>{/if}
  </form>

  {#if !live}
    <p class="cards-in-play__engine">
      {S.cards.engine}:
      {#if engine && engine.inPlayCount}
        <code>{engine.inPlay}</code> — {S.cards.engineCounts(engine.inPlayCount, engine.validCount, forRound)}.
      {:else}
        {S.cards.engineNone}.
      {/if}
    </p>
  {/if}
</section>

<style>
  @layer app {
  .cards-in-play__form {
    display: grid;
    gap: var(--space-3);
  }
  .cards-in-play__preview {
    display: grid;
    gap: var(--space-2);
  }
  .cards-in-play__counts {
    font-size: var(--text-lg);
  }
  .cards-in-play__send,
  .cards-in-play__engine {
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
  }
</style>
