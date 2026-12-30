<!--
  The Cerca tab (D162, D170, D187; the Consola-Pestanyes-Noves board, frames ②, ③, b–e), PRIVATE: one tab with a
  «Cançons / Cartró» switch at the right of the search box, in one row (the user's F38; it was on the tab). Each mode's
  box has its visible label above it, so the switch stays in the same place as the mode changes under the finger.
  - Cançons (D-f, the user's #43: the presenters find a song fast while they talk): a real search field, its
    visible label above it and the hint inside, big text, a clear button; the results' count is read out (a live
    region), and the keyboard reaches the results (↓ from the field, the arrows between them, Escape back).
    With nothing typed, the round's played songs, newest first. Typing filters the round's songs with the
    fuzzy search (logic/fuzzy.ts), the matched letters marked, each saying whether it played («Ha sonat: la 14a, fa
    9», «Encara no ha sonat»), never when it will. While the box has the focus the tab grows over the column, so the
    tablet's keyboard doesn't cover the results (HelperTabs' data-typing).
  - Cartró: the number on the tab's own keypad, in one row (the tablet's keyboard never opens), the phone's smart keypad
    (F43: a digit that can't lead to a printed card's number is disabled); ↵ shows the card
    (CardPeek). «Mostra el futur» is the card's own, apart from the Futur tab's reveal.
  Its state lives in the model (`search`), so it survives a tab switch or a Check.
-->
<script lang="ts">
  import { roundCardType, roundSide } from '@quina/protocol';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { knownCardTypes } from '../../../packages/ui/data/card-types.ts';
  import { typeChip } from '../logic/check.ts';
  import { peekCard, roundSongIds, searchSongs } from '../logic/lookup.ts';
  import { padEnabled, padKeyFromKeyboard, padPress, padValue, type PadKey } from '../logic/numpad.ts';
  import { hasPlayed, type SongStatus } from '../logic/upcoming.ts';
  import { S } from '../strings.ts';
  import CardPeek from './CardPeek.svelte';
  import Icon from './Icon.svelte';
  import PlayedList from './PlayedList.svelte';
  import SongRow from './SongRow.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import NumberPad from '../../../packages/ui/components/NumberPad.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';

  const model = getConsole();
  const uid = $props.id();
  const search = model.search;
  const snap = $derived(model.show.state);
  const songs = $derived(model.roundSongs);
  const limits = $derived({ maxDigits: CONSOLE.cardDigits, max: CONSOLE.cardMax, catalog: model.padCatalog });
  /** The digits that can still lead to a printed card's number (F43: the others are disabled, as on the phone). */
  const enabled = $derived(padEnabled(search.digits, limits));
  const MODES = ['songs', 'card'] as const;

  function setMode(mode: 'songs' | 'card'): void {
    search.mode = mode;
    search.typing = false;
  }

  // ---- Cançons
  const query = $derived(search.query.trim());
  const ids = $derived(songs ? roundSongIds(songs, model.roundCards) : []);
  const hits = $derived(songs && query ? searchSongs(query, ids, (id) => model.songInfo.get(id) ?? null, songs) : []);
  const statusText = (s: SongStatus) =>
    s.state === 'now' ? S.cerca.status.now : s.state === 'played' ? S.cerca.status.played(s.place, s.ago) : s.state === 'earlier' ? S.cerca.status.earlier : s.state === 'unknown' ? S.cerca.status.unknown : S.cerca.status.notYet;

  // ---- Cartró
  const peek = $derived(
    snap && songs && search.cardId !== null
      ? peekCard({
          printed: model.catalog?.cards ?? null,
          cardId: search.cardId,
          cardType: roundCardType(snap.round),
          side: roundSide(snap.round),
          inPlay: model.inPlay,
          songs,
          lineConfirmed: snap.round.lineConfirmed,
          excluded: model.excludedLines.get(search.cardId),
          forecast: snap.round.kind === 'desgraciat' ? null : model.forecast,
          standing: snap.round.kind === 'desgraciat' ? { cardIds: snap.standing?.cardIds ?? null } : null,
        })
      : null,
  );
  const otherType = $derived(peek?.status === 'otherRound' ? (typeChip(peek.type, knownCardTypes(model.catalog?.cardTypes), model.plan)?.name.toLowerCase() ?? peek.type) : '');

  // ---- the keyboard (D-f): ↓ from the field goes into the results, the arrows move between them, ↑ from the first
  // or Escape comes back; Escape in the field empties it, then leaves it; Enter closes the tablet's keyboard.
  let field: HTMLInputElement | HTMLTextAreaElement | undefined = $state();
  let results: HTMLUListElement | undefined = $state();
  const rows = (): HTMLElement[] => [...(results?.querySelectorAll<HTMLElement>(':scope > .song-row') ?? [])];

  function onFieldKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' && rows().length) {
      e.preventDefault();
      rows()[0].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (search.query) search.query = '';
      else (e.currentTarget as HTMLElement).blur();
    } else if (e.key === 'Enter' && !e.isComposing) {
      (e.currentTarget as HTMLElement).blur();
    }
  }

  function onResultsKey(e: KeyboardEvent): void {
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to = e.key === 'ArrowDown' ? Math.min(at + 1, all.length - 1) : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : e.key === 'Escape' ? -1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0) field?.focus();
    else all[to].focus();
  }

  // The box loses its focus without a blur when the tab closes: the column comes back.
  $effect(() => () => {
    search.typing = false;
  });

  function press(key: PadKey | 'enter'): void {
    if (key !== 'enter') {
      search.digits = padPress(search.digits, key, limits);
      return;
    }
    const id = padValue(search.digits, limits);
    if (id === null) return;
    search.cardId = id;
    search.digits = '';
    search.cardFuture = false;
  }

  function clearCard(): void {
    search.cardId = null;
    search.digits = '';
    search.cardFuture = false;
  }

  /** A laptop's keyboard on the card's keypad: digits, ⌫, Delete and ↵. */
  function onkeydown(e: KeyboardEvent): void {
    if (search.mode !== 'card' || search.cardId !== null) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      press('enter');
      return;
    }
    const key = padKeyFromKeyboard(e.key);
    if (key === null) return;
    e.preventDefault();
    press(key);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions: the keys reach it from the keypad's buttons -->
<div class="search-tab" data-mode={search.mode} data-private="true" {onkeydown}>
  <div class="search-tab__bar">
    {#if search.mode === 'songs'}
      <search class="search-tab__search">
        <TextField
          bind:element={field}
          type="search"
          size="l"
          class="search-tab__field"
          label={S.cerca.label}
          placeholder={S.cerca.placeholder}
          prefixIcon="magnifier"
          clearable
          clearLabel={S.cerca.clear}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="search"
          bind:value={search.query}
          onfocus={() => (search.typing = true)}
          onblur={() => (search.typing = false)}
          onkeydown={onFieldKey}
        />
      </search>
    {:else}
      <div class="search-tab__card">
        <span class="search-tab__label" id="{uid}-number">{S.cerca.number}</span>
        <div class="search-tab__card-row">
          <div class="search-box search-box--card">
            <span class="search-box__hash" aria-hidden="true">#</span>
            <output class="search-box__number" aria-labelledby="{uid}-number" aria-live="polite" data-state={search.cardId !== null ? 'shown' : 'typing'}>
              {search.cardId ?? search.digits}
            </output>
            {#if search.cardId !== null}
              <button type="button" class="search-box__clear" aria-label={S.cerca.clearCard} onclick={clearCard}><Icon name="close" /></button>
            {/if}
          </div>
          {#if peek?.status === 'ok'}
            <Switch layout="inline" class="search-tab__future" icon="eye" label={S.cerca.showFuture} checked={search.cardFuture} onchange={(on) => (search.cardFuture = on)} />
          {/if}
        </div>
      </div>
    {/if}
    <SegmentedControl
      size="s"
      class="search-tab__modes"
      label={S.cerca.modeLabel}
      options={MODES.map((mode) => ({ id: mode, label: S.cerca.modes[mode], icon: mode === 'songs' ? 'music' : 'grid' }))}
      value={search.mode}
      onchange={setMode}
    />
  </div>

  {#if search.mode === 'songs'}
    <!-- The count is a live region that's always there, so each new count is read out (D-f). -->
    <p class="search-tab__count" id="{uid}-count" aria-live="polite">
      {#if query}<span class="panel__label">{S.cerca.count(hits.length)}</span> <span class="played__sub">{S.cerca.ofRound(ids.length)}</span>{/if}
    </p>
    {#if !query}
      <PlayedList sub={S.played.newestInOrder} scrollKey="search" />
    {:else if hits.length === 0}
      <p class="note">{S.cerca.noMatch(query)}</p>
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions: the arrows move between the results (D-f) -->
      <ul class="song-list search-tab__results" aria-labelledby="{uid}-count" bind:this={results} onkeydown={onResultsKey}>
        {#each hits as hit (hit.song.songId)}
          {@const played = hasPlayed(hit.status)}
          <SongRow songId={hit.song.songId} title={hit.song.title} artist={hit.song.artist} match={hit} state={hit.status.state === 'now' ? 'now' : null} tabindex={-1}>
            {#snippet aside()}
              <span class="song-status" data-played={played || undefined}>{#if played}<Icon name="check" />{/if}{statusText(hit.status)}</span>
            {/snippet}
          </SongRow>
        {/each}
      </ul>
    {/if}
  {:else if search.cardId === null}
    <NumberPad row label={S.cerca.keypad} backLabel={S.cerca.erase} {enabled} canDelete={search.digits !== ''} enter enterLabel={S.cerca.enter} canEnter={padValue(search.digits, limits) !== null} onkey={press} />
    <p class="note">{S.cerca.hint}</p>
  {:else if peek?.status === 'ok' && snap}
    <CardPeek {peek} side={roundSide(snap.round)} future={search.cardFuture} />
  {:else if peek?.status === 'unknown'}
    <p class="note note--warning">{S.cerca.unknownCard(peek.cardId)}</p>
  {:else if peek?.status === 'otherRound'}
    <p class="note note--warning">{S.cerca.otherRound(peek.cardId, otherType)}</p>
  {:else if peek?.status === 'noCards'}
    <p class="note note--warning">{S.cerca.noCards}</p>
  {/if}
</div>
