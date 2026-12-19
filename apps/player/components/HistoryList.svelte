<script lang="ts">
  // Historial: the current round's songs only (the user's decision), with their covers, newest first, in one
  // list the player just scrolls. The song playing now is the first, styled like the rest. A song on one of the player's
  // cards shows that card's icon (never its number), packed zig-zag at the row's right edge (logic/markers.ts). Each
  // row is the design system's SongTile (`row`): long titles hyphenate and stop at two lines, and the cover's corners
  // are concentric with the row's (#81). Near the bottom edge, under the corners, the rows shrink and fade very
  // slightly as they go (ANIMATIONS.md `history-edge`, home.css).
  import { tick, untrack } from 'svelte';
  import { heatLevel } from '../../../packages/ui/motion/garland.ts';
  import { historyAnchor, landHistory } from '../device/history-motion.ts';
  import { pulseGrid } from '../logic/beat.ts';
  import { songTitle } from '../../../packages/ui/data/catalog.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { historyOf, markedIdentities } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import SongMarks from './SongMarks.svelte';
  import SongTile from '../../../packages/ui/components/SongTile.svelte';
  import { homeEmpty } from '../logic/empty-cards.ts';
  import EmptyCards from './EmptyCards.svelte';
  import HistoryEmpty from './HistoryEmpty.svelte';

  let { app, beatStyle = null }: { app: PlayerApp; beatStyle?: { period: string; delay: string } | null } = $props();
  const history = $derived(historyOf(app.state));
  const marks = $derived(markedIdentities(app.views));
  /** No song yet: with no cards «Afegir cartrons», shared with Cartrons and drawn by the home (AraHome); with cards, what
   *  Historial will hold (HistoryEmpty, B3). logic/empty-cards.ts. */
  const empty = $derived(homeEmpty('historial', app.data.cards.length, history?.landings.length ?? 0));

  let list: HTMLOListElement | undefined = $state();
  const newest = $derived(history?.landings[0]);
  const key = $derived(newest ? `${history?.round}:${newest.position}:${newest.atMs}` : null);
  const canMove = $derived(!app.reducedMotion && !app.paused && !app.offline && app.scene === 'play');
  let previous: string | null | undefined;
  $effect.pre(() => {
    const old = previous;
    previous = key;
    if (!canMove || !key || old === undefined || old === key) return;
    const fresh = untrack(() => newest && Math.abs(app.cloudNow - newest.atMs) < 1200);
    if (!fresh) return;
    const before = untrack(() => historyAnchor(list));
    let cancelled = false;
    let animations: Animation[] = [];
    void tick().then(() => {
      if (cancelled || !list) return;
      const heat = heatLevel(app.heat ?? 0);
      const grid = heat === 'hot' || heat === 'fire' ? pulseGrid(app.beat, {
        offsetMs: app.cloudNow - app.localNow, localNowMs: Date.now(), timelineNowMs: performance.now(),
      }) : null;
      animations = landHistory(list, before, grid);
    });
    return () => {
      cancelled = true;
      for (const animation of animations) animation.cancel();
    };
  });
</script>

<section class="history" data-empty={app.state && empty !== 'shared' ? (empty ?? undefined) : undefined}>
  <h2 class="history__heading">{S.historyTitle}</h2>
  {#if !app.state || empty === 'shared'}
    <!-- Opened offline with no state (logic/status.ts homeShown): what has played is unknown, so nothing is said. -->
  {:else if empty === 'addCards'}
    <EmptyCards onscan={() => app.open({ kind: 'pad', scan: true })} onwrite={() => app.open({ kind: 'pad' })} />
  {:else if empty === 'teach' || !history}
    <HistoryEmpty onadd={() => app.open({ kind: 'pad' })} />
  {:else}
    <p class="history__round-title">{S.roundName({ number: history.round, kind: history.kind }, app.plan)} · {S.songCount(history.landings.length)}</p>
    <ol bind:this={list} class="song-list" reversed data-anim="history-edge">
      {#each history.landings as l, i (l.position)}
        {@const identities = marks.get(l.songId) ?? []}
        <!-- The song playing now has no style of its own (the user, 26 Nov): it's simply the first row. -->
        <SongTile
          as="li"
          layout="row"
          class="song-list__item"
          songId={l.songId}
          title={songTitle(app.catalog, l.songId)}
          artist={app.catalog?.songs.get(l.songId)?.artist ?? null}
          coverFallback="empty"
          data-now={l.position === history.nowPosition ? 'true' : undefined}
          data-anim={i === 0 ? 'landing' : undefined}
        >
          {#snippet trailing()}
            {#if identities.length}
              <SongMarks {identities} {beatStyle} initial={i < 12} />
            {/if}
          {/snippet}
        </SongTile>
      {/each}
    </ol>
  {/if}
</section>
