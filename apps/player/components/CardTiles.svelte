<script lang="ts">
  import { watchTileBeat } from '../device/bob.ts';
  // The collapsed cards (§8 Y2, option A; D289, the user's go of 28 Nov; boards Mobil-Plegats-*): with 2+ cards playing
  // the round, Cartrons shows each as a tile (the design system's CardTile) two to a row, in the player's order. A tile
  // is its card's header (mark, name or number, the count) over its 4 × 3 map: marked songs carry the card's mark, the
  // song playing now CardCell's running dashes (`cell-playing`, in step on every tile that has it), and its header the
  // stripes, its own glow and the orange count (no ring on a tile). When a landing completes a row or the whole card
  // and the presenters announce wins (`announceWins`), «LÍNIA!» or «QUINA!» takes the map's place until the next landing
  // or the validation (`line-card`, `quina-card`); a full card's header keeps its stripes until the Quina is validated.
  // A tap opens the whole card over the home (CardPopover, `tile-open`): the tile's parts morph into the card's (its
  // frame, header, mark, label, count and song slots, each travelling to its place: device/card-morph.ts, the user's
  // B12 of 4 Dec), and back as it closes. The first time tiles show, the new card (or the
  // first) opens by itself once (`tile-peek`), then a scribble says «Toca per veure'l!» until a tile is tapped
  // (`tile-scribble`): in the empty last cell (odd), under the tiles when there is room (even), else above the first
  // row pointing at the second tile (logic/collapsed.ts).
  import { untrack } from 'svelte';
  import { pinToTimelineZero } from '../../../packages/ui/motion/beat-pulse.ts';
  import { motionAllowed } from '../../../packages/ui/motion/allowed.ts';
  import CardTile from '../../../packages/ui/components/CardTile.svelte';
  import Scribble from '../../../packages/ui/components/Scribble.svelte';
  import { PLAYER_CONFIG } from '../config.ts';
  import { CARD_MARKS } from '../logic/marks-identity.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { bigCardOf, peekTarget, quinaUnclaimed, scribbleSlot, teachStep, type ScribbleSlot } from '../logic/collapsed.ts';
  import { tileDance } from '../logic/dance.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import { kernelTilt, type CardView } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import CardMark from './CardMark.svelte';
  import CardPopover from './CardPopover.svelte';
  import Swatch from './Swatch.svelte';
  import './tiles.css';

  let { app, active = true }: { app: PlayerApp; /** Cartrons is the view shown (AraHome). */ active?: boolean } = $props();

  /** The song playing now (#74): the latest landing, while the round plays (not during a Check or a pause). */
  const playing = $derived(app.scene === 'play' && !app.paused ? (app.latest?.songId ?? null) : null);
  const winners = $derived(app.state?.winners ?? []);

  interface Tile {
    view: CardView;
    holds: boolean;
    big: string | null;
    stripes: boolean;
    cells: { marked: boolean; ring: boolean }[];
    songs: number[];
  }

  // Static copies of the ten shapes keep every marked cell painted, including after a jump to
  // the last row. Visibility controls only the motion. One private sprite per mounted grid.
  const uid = $props.id();
  // Stagger the new matches, not all the cards before them. A late card used to wait over two
  // seconds on a busy phone. Keep even a large batch within two stagger intervals.
  const delays = $derived(new Map([...app.freshMarks].map((key, i) => [key, Math.min(i, 2) * PLAYER_CONFIG.markStaggerMs])));
  const tiles = $derived(
    app.playingViews.map((view): Tile => {
      const songs = view.card?.lines.flat() ?? [];
      const marked = view.marks?.marked.flat() ?? songs.map(() => false);
      const holds = playing !== null && songs.includes(playing);
      const wins = { round: app.round, winners, announce: app.announceWins };
      const big = bigCardOf({ card: view.card, marks: view.marks, latest: app.latest?.songId ?? null, ...wins });
      return {
        view,
        holds,
        big: big === 'quina' ? S.bigQuina : big === 'line' ? S.bigLine : null,
        stripes: holds || quinaUnclaimed({ marks: view.marks, ...wins }),
        cells: songs.map((songId, i) => ({ marked: Boolean(marked[i]), ring: Boolean(marked[i]) && songId === playing })),
        songs,
      };
    }),
  );

  // ---- the open card ----------------------------------------------------------------------------------------------
  let opened = $state<{ id: number; peek: boolean } | null>(null);
  let grid: HTMLElement | undefined = $state();
  $effect(() => {
    homeUi.openCard = opened?.id ?? null;
    return () => (homeUi.openCard = null);
  });
  const tileEl = (id: number) => grid?.querySelector<HTMLElement>(`.cards__item[data-card-id='${id}'] .card-tile`) ?? null;

  /** The card opens and closes as a morph while motion is allowed (`tile-open`); else it fades (CardPopover). */
  const morphs = $derived(!app.reducedMotion);

  /** Opens a card: the tile's parts morph into it (`tile-open`). */
  function open(next: { id: number; peek: boolean }): void {
    opened = next;
  }

  function openTile(id: number): void {
    app.noteTilesTaught('tapped');
    open({ id, peek: false });
  }

  function closed(): void {
    if (opened?.peek) app.noteTilesTaught('peeked');
    opened = null;
  }

  // ---- T3: the peek once, then the scribble until a tile is tapped ------------------------------------------------
  const step = $derived(teachStep({ taught: app.data.tilesTaught, tiles: app.tiles, shown: active, busy: app.homeCovered, reduced: app.reducedMotion }));
  $effect(() => {
    if (step !== 'peek' || opened) return;
    const id = untrack(() => peekTarget(tiles.map((t) => t.view.saved.id), app.highlightCard));
    if (id === null) return;
    const t = setTimeout(() => open({ id, peek: true }), PLAYER_CONFIG.peekDelayMs);
    return () => clearTimeout(t);
  });

  /** Where the scribble goes: measured room under the tiles on the screen (at the top of the scroll). */
  let roomUnder = $state(0);
  const slot = $derived<ScribbleSlot>(scribbleSlot(tiles.length, roomUnder, PLAYER_CONFIG.scribbleUnderPx));
  const scribbling = $derived(step === 'scribble' && !opened);

  function measure(): void {
    if (!grid) return;
    const box = grid.closest<HTMLElement>('.player__scroll') ?? (document.scrollingElement as HTMLElement | null);
    if (!box) return;
    const boxRect = box === document.scrollingElement ? { top: 0 } : box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    // Where the tiles end at the top of the scroll, without the note above them (it moves them down while it shows).
    // The last tile's bottom, never the grid's: the grid holds the note under the tiles too, and measured with it the
    // room under shrank by the note's own height, so the note flipped from under to above and back every frame (the
    // user’s phone, 7 Dec).
    const last = grid.querySelector<HTMLElement>(':scope > .tiles__list > .cards__item:last-child');
    if (!last) return;
    const above = grid.querySelector<HTMLElement>(":scope > .tiles__note[data-slot='above']");
    const lift = above ? above.offsetHeight + (parseFloat(getComputedStyle(grid).rowGap) || 0) : 0;
    const bottom = last.getBoundingClientRect().bottom - boxRect.top + box.scrollTop - lift;
    roomUnder = box.clientHeight - (parseFloat(cs.paddingBottom) || 0) - bottom;
  }

  $effect(() => {
    if (!grid || !scribbling) return;
    untrack(measure);
    const ro = new ResizeObserver(() => measure());
    ro.observe(grid);
    addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      removeEventListener('resize', measure);
    };
  });

  const scribbleColor = $derived(app.yourSong ? 'ink' : 'gold');

  // Pin just the ring that started, without scanning every animation after a feed update.
  function syncRing(event: AnimationEvent): void {
    pinToTimelineZero(event, 'card-tile-run');
  }
</script>

<div class="tiles" bind:this={grid} data-scribble={scribbling ? slot : undefined} onanimationstart={syncRing}>
  <svg class="tiles__symbols" aria-hidden="true" focusable="false" width="0" height="0">
    {#each CARD_MARKS as name, i (name)}
      <symbol id="{uid}-mark-{i + 1}"><CardMark identity={i + 1} decorative /></symbol>
    {/each}
  </svg>
  {#if scribbling && slot === 'above'}
    <div class="tiles__note" data-slot="above"><Scribble words={S.tileHint} point="down" color={scribbleColor} data-anim="tile-scribble" /></div>
  {/if}
  <ul class="tiles__list">
    {#each tiles as tile (tile.view.saved.id)}
      {@const v = tile.view}
      {@const label = S.tileLabel(v.saved)}
      {@const count = v.remaining !== null ? S.remaining(v.remaining) : null}
      <li use:watchTileBeat class="cards__item" data-card-id={v.saved.id} data-highlight={app.highlightCard === v.saved.id ? 'true' : undefined}>
        <CardTile
          identity={v.saved.color}
          {label}
          cells={tile.cells}
          count={v.remaining}
          countLabel={count ?? undefined}
          countColor={tile.holds ? 'orange' : 'paper'}
          stamp={tile.big}
          stripes={tile.stripes}
          glow={app.highlightCard === v.saved.id ? 'gold' : tile.holds ? 'own' : null}
          aria-label={S.tile(S.tileName(v.saved), count, tile.holds, tile.big)}
          aria-haspopup="dialog"
          data-playing={tile.holds || undefined}
          data-dance={opened ? undefined : tileDance(tile)}
          data-anim={tile.big ? (tile.big === S.bigQuina ? 'quina-card' : 'line-card') : 'collapsed-grid'}
          data-type={v.card?.type ?? 'unknown'}
          onclick={() => openTile(v.saved.id)}
        >
          {#snippet mark()}<Swatch color={v.saved.color} />{/snippet}
          {#snippet cellMark(c: number)}
            {@const songId = tile.songs[c]}
            {@const stagger = delays.get(`${v.saved.id}:${songId}`)}
            <!-- The beat turns the mark and its shadow together. The SVG owns its tilt and one-off landing. -->
            <span
              class="card-tile__mark card-tile__bob"
              data-bob
              data-anim={stagger !== undefined ? 'mark-in' : undefined}
              style:--tilt="{kernelTilt(v.saved.id, songId)}deg"
              style:--stagger={stagger !== undefined ? `${stagger}ms` : undefined}
            >
              <svg aria-hidden="true" focusable="false"><use href="#{uid}-mark-{v.saved.color}" /></svg>
            </span>
          {/snippet}
        </CardTile>
      </li>
    {/each}
  </ul>
  {#if scribbling && slot === 'cell'}
    <div class="tiles__note" data-slot="cell"><Scribble words={S.tileHint} point="left" color={scribbleColor} data-anim="tile-scribble" /></div>
  {/if}
  {#if scribbling && slot === 'under'}
    <div class="tiles__note" data-slot="under"><Scribble words={S.tileHint} point="up" color={scribbleColor} data-anim="tile-scribble" /></div>
  {/if}
</div>

{#if opened}
  {#key opened.id}
    <CardPopover {app} cardId={opened.id} origin={tileEl(opened.id)} peek={opened.peek} morphs={morphs && grid !== undefined && motionAllowed(grid)} onclosed={closed} />
  {/key}
{/if}
