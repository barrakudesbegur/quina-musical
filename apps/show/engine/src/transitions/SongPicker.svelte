<!-- One side of the pair: its song, found by title or artist, and which of its hooks to try. -->
<script lang="ts">
  import Cover from '../../../../../packages/ui/components/Cover.svelte';
  import KeyButton from '../audition/KeyButton.svelte';
  import type { IndexRow } from '../audition/song-data.ts';
  import type { Deck } from './session.svelte.ts';

  interface Props {
    side: 'a' | 'b';
    /** What this side is: «A, the song playing». */
    title: string;
    deck: Deck | null;
    rows: readonly IndexRow[];
    keys: readonly [back: string, on: string];
    /** Its song is changing: the page is loading another. */
    changing?: boolean;
    onsong: (id: number) => void;
    onhook: (choice: number) => void;
    onstep: (step: 1 | -1) => void;
  }
  let { side, title, deck, rows, keys, changing = false, onsong, onhook, onstep }: Props = $props();

  const RESULTS = 8;
  let query = $state('');
  /** Letters as typed on any keyboard: no accents, no case. */
  const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const found = $derived.by(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return words.length ? rows.filter((r) => words.every((w) => plain(`${r.title} ${r.artist}`).includes(w))).slice(0, RESULTS) : [];
  });
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const time = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  function pick(id: number): void {
    query = '';
    onsong(id);
  }
  function onkeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (event.isComposing) return;
    if (event.key === 'Enter' && found[0]) {
      event.currentTarget.blur(); // the page's keys again
      pick(found[0].id);
    } else if (event.key === 'Escape') {
      query = '';
      event.currentTarget.blur();
    }
  }
</script>

<section class="side" aria-label={title} data-testid="side-{side}">
  <h2 class="group__title">{title}</h2>
  {#key deck?.row.id}
    <div class="side__song" data-changing={changing || undefined}>
      <Cover songId={deck?.row.id ?? null} size={72} />
      <div class="side__names">
        <p class="side__title" data-testid="title-{side}">{deck?.row.title ?? '…'}</p>
        <p class="review__artist">{deck?.row.artist ?? ''}{deck ? ` · ${Math.round(deck.analysis.tempo.bpm)} bpm` : ''}</p>
      </div>
    </div>
  {/key}
  <div class="side__search">
    <input type="search" class="side__field" placeholder="Another song: title or artist" aria-label="Find a song for {side.toUpperCase()}" autocomplete="off" spellcheck="false" bind:value={query} {onkeydown} data-testid="search-{side}" />
    {#if found.length}
      <ul class="side__found">
        {#each found as row (row.id)}
          <li><button type="button" class="side__result" onclick={() => pick(row.id)}>{row.title} <span class="song-list__artist">{row.artist}</span></button></li>
        {/each}
      </ul>
    {:else if query.trim()}
      <p class="side__found side__none">No song matches.</p>
    {/if}
  </div>
  <div class="review__row side__hooks" role="group" aria-label="Hooks of {side.toUpperCase()}">
    {#each deck?.choices ?? [] as c, i (c.key)}
      <button type="button" class="candidate" aria-pressed={i === deck?.choice} title={c.words} onclick={() => onhook(i)} data-testid="hook-{side}">{time(c.sec)}</button>
    {/each}
  </div>
  <div class="review__row">
    <KeyButton label="Hook" keys={keys[0]} onclick={() => onstep(-1)} />
    <KeyButton label="Hook" keys={keys[1]} onclick={() => onstep(1)} />
    <p class="side__words">{#if deck}{capital(deck.choices[deck.choice]?.words ?? '')}. <a href="audition.html?song={deck.row.id}" target="hooks">Review its hook</a>{/if}</p>
  </div>
</section>
