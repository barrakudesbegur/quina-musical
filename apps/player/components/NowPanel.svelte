<script lang="ts">
  // The top of Ara, in the drum's place: what is happening now, by scene. In play: the drum with the song playing
  // now (Historial, right under it, lists the rest). A Break has its own page instead of the home (BreakPage, Q38), and
  // so has a round's Intro after the first; the first round's Intro keeps the doors' welcome, and no Intro shows the
  // prizes (the user, 4 Dec: "dont show the prizes. remove that"; the header says the presenters are speaking). The
  // Shuffle shows the round's name over its fan of cards. `compact` shrinks the drum to a strip, so the player's cards
  // get the room; `stopped` freezes it while the phone is offline. (The Heat garland hangs across the top of every
  // screen: App.svelte.)
  import { DEFAULT_SIDE, defaultCardType } from '../feed/public.ts';
  import { formatClock } from '../../../packages/rules/time.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { prizeRounds } from '../logic/view.ts';
  import { roundOrder, roundSongs } from '../logic/drum.ts';
  import { ninoFor, type NinoMoment } from '../../../packages/ui/concepts.ts';
  import { ninoUrl } from '../../../packages/ui/ninos.ts';
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import { S } from '../strings.ts';
  import ClockText from './ClockText.svelte';
  import PrizeLines from './PrizeLines.svelte';
  import Reel from './Reel.svelte';
  import RoundMark from './RoundMark.svelte';
  import Shuffle from './Shuffle.svelte';

  /** The scene's nino for this round (NINO_FOR; the user's canvas comment #86): a different one from round to round. */
  const sticker = (moment: NinoMoment, seed: number | null | undefined): string | undefined =>
    seed === null || seed === undefined ? undefined : `url("${ninoUrl(ninoFor(moment, seed))}")`;

  let {
    app,
    compact = false,
    stopped = false,
    marks = [],
    onpick,
  }: {
    app: PlayerApp;
    compact?: boolean;
    stopped?: boolean;
    /** The phone's cards holding the song playing now (their identities), for the drum's strip (§8 Y2). */
    marks?: readonly number[];
    /** A tap on the drum goes to the first of those cards (`drum-pick`). */
    onpick?: () => void;
  } = $props();
  const prizes = $derived(prizeRounds(app.plan, app.state, app.data.cards.map((c) => c.id)));
  const startAtMs = $derived(app.nightStartMs);
  /** The first round's Intro looks as the doors did (the welcome), without the start time: the night has started. */
  const welcome = $derived(app.scene === 'before' || app.intro === 'welcome');
  const shuffle = $derived(app.state?.shuffle ?? null);
  const shuffling = $derived(shuffle !== null && app.cloudNow < shuffle.endAtMs);
  // The drum (§8 Y1, D237): the projector's tiles in the projector's order, the round's songs (those printed on its card
  // type's side) in drumOrder from its public drumSeed (logic/drum.ts).
  const round = $derived(app.round);
  const songs = $derived(round ? roundSongs(app.catalog, round.cardType ?? defaultCardType(round.kind), round.side ?? DEFAULT_SIDE) : []);
  const order = $derived(round ? roundOrder(songs, round.drumSeed, round.number) : []);
  const sponsors = $derived((app.plan?.sponsors ?? []).map((s) => ({ name: s.name, logo: s.logo })));
</script>

<!-- «Gràcies als col·laboradors» (boards M31, M32): every sponsor's sticker (D309), a tap opens it larger (G4's
     SponsorList). At the end of the night the centred wrapping flow of the Premis drawer's «Col·laboren aquesta nit»
     (D343 (b)), so every sponsor shows without scrolling sideways (the Break's page shows them the same way). -->
{#snippet thanks()}
  {#if sponsors.length}
    <h3 class="now__subheading">{S.thanksSponsors}</h3>
    <SponsorList {sponsors} label={S.thanksSponsors} layout="grid" />
  {/if}
{/snippet}

<section
  class="now"
  data-scene={welcome ? 'before' : app.scene}
  data-size={compact ? 'strip' : 'full'}
  style:--player-sticker-round={sticker('roundIntro', app.focusRound)}
  style:--player-sticker-stand-up={sticker('standUp', app.focusRound)}
>
  {#if welcome}
    <!-- With no cards, the call to add them is the views' empty state under the switch (EmptyCards, D290). The
         countdown to the start is the header's (AppHeader); here the time it should start. -->
    <h2 class="now__heading">{S.welcome}</h2>
    {#if startAtMs && app.scene === 'before'}
      <p class="now__when"><ClockText text={S.startsAround(formatClock(startAtMs))} /></p>
    {/if}
  {:else if app.scene === 'roundStart'}
    {#if app.focusRound !== null}<h2 class="now__heading" data-kind={app.focusKind}><RoundMark kind={app.focusKind} />{S.roundName({ number: app.focusRound, kind: app.focusKind }, app.plan)}</h2>{/if}
    {#if shuffle}<Shuffle running={shuffling} />{/if}
  {:else if app.scene === 'after'}
    <h2 class="now__heading">{S.thanks}</h2>
    <h3 class="now__subheading">{S.summary}</h3>
    <ul class="now__summary">
      {#each prizes.filter((r) => r.lines.some((l) => l.won)) as round (round.number)}
        <li class="now__summary-round">
          <h4 class="now__summary-title">{S.roundName(round, app.plan)}</h4>
          <PrizeLines {round} mine={app.data.cards} brief />
        </li>
      {/each}
    </ul>
    {@render thanks()}
    <p class="now__bye">{S.seeYou}</p>
  {:else}
    <Reel
      spin={app.state?.spin ?? null}
      latest={app.latest}
      catalog={app.catalog}
      {order}
      landings={round?.landings ?? []}
      nowMs={app.cloudNow}
      clockOffsetMs={app.cloudNow - app.localNow}
      reduced={app.reducedMotion}
      {compact}
      {stopped}
      {marks}
      {onpick}
    />
  {/if}
</section>
