<script lang="ts">
  // One of the player's cards: its icon (the card's identity), its name, its number ("#123") and the grid, drawn by the
  // design system's PlayerCard. Cards are named by icon and name, never only by number. Naming and removing them is
  // available here and in Ajustos. The header's pill says how many the card still needs (#72; a rosette at 0).
  // In the Desgraciat round (ANIMATIONS.md › The Desgraciat round › Player app) a playing card stands, with a green
  // DEMPEUS badge and a static green outline and glow, or sits: the ASSEGUT badge, a grey veil (an overlay's
  // opacity, never a filter), a slight drop and tilt, and the sitting nino on its header beside the badge (never
  // over the number). The badge takes the count's place (#73). `fall` (its place in the 120 ms stagger) runs
  // `card-fall` as it sits down; `standUp` (its place in the 80 ms stagger) runs `stand-up` as the round starts.
  import PlayerCard from '../../../packages/ui/components/PlayerCard.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import { PLAYER } from '../actions.ts';
  import { songTitle, type Catalog } from '../../../packages/ui/data/catalog.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import type { CardView } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import CardGrid from './CardGrid.svelte';
  import Swatch from './Swatch.svelte';

  let {
    view,
    onedit,
    catalog,
    catalogFailed,
    fresh,
    stagger,
    fall = null,
    standUp = null,
    playing = null,
  }: {
    view: CardView;
    onedit: ((event: MouseEvent) => void) | null;
    catalog: Catalog | null;
    catalogFailed: boolean;
    fresh: ReadonlySet<string>;
    stagger: number;
    /** Falling right now: its place among the cards falling on this landing. */
    fall?: number | null;
    /** Standing up right now (the round just started): its place among the playing cards. */
    standUp?: number | null;
    /** The song playing now (the latest landing), or null. */
    playing?: number | null;
  } = $props();
  const stand = $derived(view.stand);
  const seated = $derived(Boolean(stand?.fall));
  const falling = $derived(seated && fall !== null);
  const standing = $derived(Boolean(stand && !seated));
  const anim = $derived(falling ? 'card-fall' : standing && standUp !== null ? 'stand-up' : undefined);
  const fallDelay = $derived(falling ? (fall ?? 0) * PLAYER_CONFIG.fallStaggerMs : 0);
  /** The card holds the song playing now: its count gets attention (§8 Y1, `card-playing`). */
  const holdsPlaying = $derived(playing !== null && Boolean(view.card?.lines.some((line) => line.includes(playing))));
</script>

<PlayerCard
  identity={view.saved.color}
  name={view.saved.name}
  number={S.cardNumber(view.saved.id)}
  glow={standing || falling ? 'green' : null}
  sunk={seated}
  showRemaining={view.remaining !== null}
  remaining={view.remaining}
  remainingLabel={view.remaining !== null ? S.remaining(view.remaining) : undefined}
  countColor={holdsPlaying ? 'orange' : 'paper'}
  countRing={holdsPlaying ? 'running' : null}
  data-playing={holdsPlaying || undefined}
  data-stand={stand ? (seated ? 'seated' : 'standing') : undefined}
  data-fell-on={stand?.fall?.songId}
  data-anim={anim}
  data-type={view.card?.type ?? 'unknown'}
  style="--fall-delay: {fallDelay}ms; --stand-delay: {(standUp ?? 0) * PLAYER_CONFIG.standUpStaggerMs}ms"
>
  {#snippet mark()}<Swatch color={view.saved.color} />{/snippet}
  {#snippet perched()}
    {#if stand}
      <!-- The sitting nino's place, kept beside the badge so it never lands on the card number. -->
      <span class="player-card__nino-slot" aria-hidden="true">{#if seated}<span class="player-card__nino"></span>{/if}</span>
    {/if}
  {/snippet}
  {#snippet status()}
    <Button
      {...PLAYER.editCard}
      class="player-card__edit"
      aria-label={S.editCard(view.saved.id)}
      aria-haspopup="dialog"
      disabled={!onedit}
      onclick={onedit}
    />
    {#if stand}
      <span class="player-card__stand">
        {#if falling}<span class="stand-badge stand-badge--out" data-state="standing" aria-hidden="true">{S.stand.standing}</span>{/if}
        {#if stand.fall}
          <span class="stand-badge" data-state="seated" role="img" aria-label={S.sankBy(songTitle(catalog, stand.fall.songId))}>{S.stand.seated}</span>
        {:else}
          <span class="stand-badge" data-state="standing">{S.stand.standing}</span>
        {/if}
      </span>
    {/if}
  {/snippet}
  {#if view.card}
    <CardGrid
      card={view.card}
      identity={view.saved.color}
      marks={view.marks}
      crosses={stand !== null}
      {catalog}
      {fresh}
      {playing}
      stagger={falling ? fallDelay : stagger}
    />
  {:else if catalog}
    <p class="player-card__missing">{S.unknownCard}</p>
  {:else}
    <p class="player-card__loading">{catalogFailed ? S.catalogError : S.loadingCards}</p>
  {/if}
</PlayerCard>
