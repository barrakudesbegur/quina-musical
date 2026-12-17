<script lang="ts">
  // The phone in a Break (Q38, 3 Dec, the user's (b): "a full screen, well designed, page about the break"), in place of
  // the drum and Historial | Cartrons, which it hides (no tabs in a Break). Top to bottom: «Descans» with the Break's
  // nino; the countdown card (the projector's and the console's Break ring, framed and cyan, its arc emptying from the
  // Break's start to its end, with the minutes left, «Ara» once the time is up; «Següent», the coming round's name, and when it should start, the Break's end that the
  // presenters move); the coming round's card and its price, as the projector's Break (D61); the phone's cards for that
  // round, folded (how many play; opened: which play and which don't); then the sponsors' stickers, every one in the
  // centred flow (D343 (b): no cards to push down here). Nothing about the prizes (the user: "dont show that the prizes
  // are hidden"). No cards: the home's empty state (EmptyCards, D290) in the cards' place. The garland, the header, the
  // corners and the bottom slot («+ Cartró» or the order pill) stay where they are; «+ Cartró» shows, as on Cartrons
  // (homeUi.addShare): the Break is when cards are sold. Motion: ANIMATIONS.md `break-page` (its blocks rise in one after
  // another as the Break starts, the sponsors after them; the home fades back in as it ends, home.css), `break-minute`
  // and `break-now` (the ring's face), `break-cards` (the disclosure). It stays through the Intro of every round after
  // the first (logic/break.ts introLook; the user, 4 Dec): an Intro isn't a «Descans», so the title is the round being
  // introduced («Quina 4», «Quina del Desgraciat», as the app names rounds elsewhere) and the countdown card goes (no
  // end, so no ring and no time, and «Següent» would repeat the title).
  import { onMount, type Snippet } from 'svelte';
  import CardTurn from '../../../packages/ui/components/CardTurn.svelte';
  import CardTile from '../../../packages/ui/components/CardTile.svelte';
  import MiniCard from '../../../packages/ui/components/MiniCard.svelte';
  import Nino from '../../../packages/ui/components/Nino.svelte';
  import PriceTag from '../../../packages/ui/components/PriceTag.svelte';
  import Ring from '../../../packages/ui/components/Ring.svelte';
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
  import { CA } from '../../../packages/ui/i18n/ca.ts';
  import { ninoFor } from '../../../packages/ui/concepts.ts';
  import { formatClock } from '../../../packages/rules/time.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { breakMinutesLeft, breakRingLeft, type BreakPage } from '../logic/break.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import type { SavedCard } from '../logic/storage.ts';
  import { S } from '../strings.ts';
  import ClockText from './ClockText.svelte';
  import EmptyCards from './EmptyCards.svelte';
  import Icon from './Icon.svelte';
  import RoundMark from './RoundMark.svelte';
  import Swatch from './Swatch.svelte';
  import '../../../packages/ui/components/mini-card.css';
  import './break.css';

  let {
    page,
    nowMs,
    sponsors,
    open = false,
    onscan,
    onwrite,
    end,
  }: {
    page: BreakPage;
    /** The cloud's clock (PlayerApp.cloudNow): the ring and the words follow it. */
    nowMs: number;
    sponsors: readonly SponsorLogo[];
    /** The cards' disclosure starts open (the design system's page; the app opens it closed). */
    open?: boolean;
    /** The empty state's two pills (no cards): the pad with the camera over it, and the pad. */
    onscan: () => void;
    onwrite: () => void;
    /** After the cards (with cards only): «Instal·la l'app» (InstallPrompt), as at the end of Cartrons. */
    end?: Snippet;
  } = $props();

  const uid = $props.id();
  let root: HTMLElement | undefined = $state();
  /** The ring's minutes (null: the time is up, «Ara»); undefined while the Break's end isn't known. */
  const minutes = $derived(page.endAtMs === null ? undefined : breakMinutesLeft(page.endAtMs, nowMs));
  /** The arc's share still to go, emptying from the Break's start to its end (null: full, from an older feed). */
  const left = $derived(page.endAtMs === null ? null : breakRingLeft(page.sinceMs, page.endAtMs, nowMs));
  const total = $derived(page.playing.length + page.resting.length);
  /** The sponsors' stickers wait for the page's entry (PLAYER_CONFIG.breakStickersAfterMs). */
  let stickers = $state(false);

  // The page starts at its top; «+ Cartró» floats between the corners while it shows, the card hint never (HomeFloats).
  // The home that comes back after the Break starts at its top too.
  onMount(() => {
    const box = root?.closest<HTMLElement>('.player__scroll');
    box?.scrollTo({ top: 0, behavior: 'instant' });
    homeUi.addShare = 1;
    homeUi.following = false;
    homeUi.hint = null;
    homeUi.pick = null;
    const later = setTimeout(() => (stickers = true), PLAYER_CONFIG.breakStickersAfterMs);
    return () => {
      clearTimeout(later);
      box?.scrollTo({ top: 0, behavior: 'instant' });
    };
  });
</script>

{#snippet tiles(cards: readonly SavedCard[])}
  <ul class="break__tiles">
    {#each cards as card (card.id)}
      <li>
        <CardTile compact identity={card.color} label={card.name ?? S.cardNumber(card.id)} role="group" aria-label={card.name ? `${card.name}, ${S.cardNumber(card.id)}` : S.cardNumber(card.id)}>
          {#snippet mark()}<Swatch color={card.color} />{/snippet}
        </CardTile>
      </li>
    {/each}
  </ul>
{/snippet}

<div class="break" bind:this={root} data-anim="break-page" data-testid="break-page">
  <div class="break__head" style:--i="0">
    <h2 class="break__title">{page.intro ? page.round.name : S.interval}</h2>
    <Nino class="break__nino" pose={ninoFor('break', page.round.number)} tilt={5} motion="none" />
  </div>

  {#if !page.intro}
    <section class="break__clock" style:--i="1" aria-labelledby="{uid}-next">
      {#if minutes !== undefined}
        <div class="break__ring" data-now={minutes === null || undefined} data-anim="break-minute">
          <Ring
            framed
            arc={minutes === null ? 'none' : 'progress'}
            color="cyan"
            face="number"
            progress={left}
            value={minutes === null ? S.breakRingNow : String(minutes)}
            unit={minutes === null ? null : S.breakRingUnit}
            label={S.breakRingLabel(minutes)}
          />
        </div>
      {/if}
      <div class="break__next">
        <h3 class="break__kicker" id="{uid}-next">{S.breakNext}</h3>
        <p class="break__round" data-kind={page.round.kind}><RoundMark kind={page.round.kind} /><span class="break__round-name">{page.round.name}</span></p>
        {#if page.endAtMs !== null}
          <p class="break__when"><ClockText text={minutes === null ? S.startsSoon : S.breakStarts(formatClock(page.endAtMs))} /></p>
        {/if}
      </div>
    </section>
  {/if}

  {#if page.turn}
    <section class="break__turn" style:--i="1" data-testid="break-turn">
      <CardTurn turn={page.turn} class="break__turn-card" />
      <div class="break__turn-words">
        <h3 class="break__turn-title">{CA.turnCard}</h3>
        <p class="break__turn-to">{CA.turnCardTo(page.turn.to)}</p>
      </div>
    </section>
  {/if}

  {#if page.price}
    <section class="break__price" style:--i="2" aria-labelledby="{uid}-price">
      <h3 id="{uid}-price">{S.breakPrice}</h3>
      <div class="break__price-row">
        <MiniCard customColor={page.price.color} star={page.price.star} size="label" />
        <p class="break__price-type">{page.price.name}</p>
        <PriceTag class="break__price-tag" amount={page.price.amount} />
      </div>
    </section>
  {/if}

  {#if total}
    <details class="break__cards" style:--i="3" {open}>
      <summary class="break__cards-summary">
        <Icon name="chevron" />
        <span class="break__cards-title">{S.cardsTitle}</span>
        <span class="break__cards-count">{S.breakCardsCount(page.playing.length, total)}</span>
      </summary>
      <div class="break__cards-body">
        {#if page.playing.length}
          <h4 class="break__cards-heading">{S.breakPlaying(page.round.name)}</h4>
          {@render tiles(page.playing)}
        {/if}
        {#if page.resting.length}
          <h4 class="break__cards-heading">{S.breakResting(page.round.name)}</h4>
          {@render tiles(page.resting)}
        {/if}
      </div>
    </details>
    {#if end}<div class="break__end" style:--i="4">{@render end()}</div>{/if}
  {:else}
    <div class="break__empty" style:--i="3"><EmptyCards {onscan} {onwrite} /></div>
  {/if}

  {#if sponsors.length && stickers}
    <!-- After the entry (`breakStickersAfterMs`): it fades in on its own, its stickers as their files are read. -->
    <section class="break__sponsors" aria-labelledby="{uid}-sponsors">
      <h3 id="{uid}-sponsors">{S.thanksSponsors}</h3>
      <SponsorList {sponsors} label={S.thanksSponsors} layout="grid" />
    </section>
  {/if}
</div>
