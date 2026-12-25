<script lang="ts">
  // The top of Ara, in the drum's place: what is happening now, by scene. In play: the drum with the song playing
  // now (Historial, right under it, lists the rest). A Break has its own page instead of the home (BreakPage, Q38), and
  // so has a round's Intro after the first; the first round's Intro keeps the doors' welcome, and no Intro shows the
  // prizes (the user, 4 Dec: "dont show the prizes. remove that"; the header says the presenters are speaking). After
  // the Game the home gives way to the sponsors' page (EndPage, 5 Dec). The Shuffle shows the round's name
  // over its fan of cards. `compact` shrinks the drum to a strip, so the player's cards get the room; `stopped` freezes
  // it while the phone is offline. (The Heat garland hangs across the top of every screen: App.svelte.)
  import { DEFAULT_SIDE, defaultCardType } from '../feed/public.ts';
  import { formatClock } from '../../../packages/rules/time.ts';
  import { isQuickShuffle } from '../../../packages/rules/shuffle-motion.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { roundOrder, roundSongs } from '../logic/drum.ts';
  import { ninoFor, type NinoMoment } from '../../../packages/ui/concepts.ts';
  import { ninoUrl } from '../../../packages/ui/ninos.ts';
  import { S } from '../strings.ts';
  import ClockText from './ClockText.svelte';
  import Reel from './Reel.svelte';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  import Shuffle from './Shuffle.svelte';

  /** The scene's nino for this round (NINO_FOR; the user's canvas comment #86): a different one from round to round. */
  const sticker = (moment: NinoMoment, seed: number | null | undefined): string | undefined =>
    seed === null || seed === undefined ? undefined : `url("${ninoUrl(ninoFor(moment, seed))}")`;

  let {
    app,
    compact = false,
    stopped = false,
    beatStyle = null,
    marks = [],
    onpick,
  }: {
    app: PlayerApp;
    compact?: boolean;
    stopped?: boolean;
    /** The phone's cards holding the song playing now (their identities), for the drum's strip (§8 Y2). */
    marks?: readonly number[];
    beatStyle?: { period: string; delay: string } | null;
    /** A tap on the drum goes to the first of those cards (`drum-pick`). */
    onpick?: () => void;
  } = $props();
  const startAtMs = $derived(app.nightStartMs);
  /** The first round's Intro looks as the doors did (the welcome), without the start time: the night has started. */
  const welcome = $derived(app.scene === 'before' || app.intro === 'welcome');
  const shuffle = $derived(app.state?.shuffle ?? null);
  // A Shuffle without its show is over in under a second: the round's name, then its drum, with no fan of cards between.
  const shuffling = $derived(shuffle !== null && app.cloudNow < shuffle.endAtMs);
  // The drum (§8 Y1, D237): the projector's tiles in the projector's order, the round's songs (those printed on its card
  // type's side) in drumOrder from its public drumSeed (logic/drum.ts).
  const round = $derived(app.round);
  // Each landing replaces the round snapshot. Only a change of printed side or card type
  // needs another pass over the catalogue, and only the seed or round can reshuffle that set.
  const cardType = $derived(round ? round.cardType ?? defaultCardType(round.kind) : null);
  const side = $derived(round?.side ?? DEFAULT_SIDE);
  const drumSeed = $derived(round?.drumSeed);
  const number = $derived(round?.number);
  const songs = $derived(cardType === null ? [] : roundSongs(app.catalog, cardType, side));
  const order = $derived(number === undefined ? [] : roundOrder(songs, drumSeed, number));
</script>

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
    {#if shuffle && !isQuickShuffle(shuffle)}<Shuffle running={shuffling} />{/if}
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
      {beatStyle}
      {marks}
      {onpick}
    />
  {/if}
</section>
