<!--
  Always visible, in three panels (they stack on a phone):
  - the round: "Quina N" (or "Quina Especial", or "Desgraciat", the Quina del Desgraciat's short name: D251), how many of
    its songs have played under it («12 cançons», F29: in view without opening Estat, next to the round it counts), and
    the real Heat, with the Phase marked on it (HeatMeter); before the night (no round yet) and after it (D365) «Quina
    Musical» and the bar empty and unnamed. In the Break, and at the next round's intro before its Shuffle, only the
    round to come, its name larger, with no meter and no count (the user's F52, F67; F73: no round is in play there,
    logic/status.ts headerRound); without valid cards in play for the round it is switched off, «Sense cartrons en
    joc» (D335, logic/no-cards.ts);
  - the time: the clock, the round's and the night's expected ends (flag, moon: out of play the engine counts them from
    when the next round can start, F73), and the night's Drift chip beside the moon's end (the approved console of 19 Dec
    2026, option A, in place of the round's Drift chip): the night's forecast end against the plan's «Final previst», in
    every scene with a target, the Break included; «a l'hora» within ±2 min, gold late, cyan early, red only more than
    10 min late with Auto out of room (logic/status.ts nightDriftChip). Where the panel is too narrow for the chip
    beside the ends (the tablet upright, 820 × 1180), the chip goes under the ends, inside the panel (the questions page's
    Q17, the user's note: "the pill can be placed under the end time"; console.css › header-time);
  - the links: the connection chips and the menu. This device's label lives in the menu; it still names
    who pressed what.
-->
<script lang="ts">
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import { ICONS } from '../actions.ts';
  import { clockParts, formatClock } from '../../../packages/rules/time.ts';
  import { getConsole, getWii } from '../context.ts';
  import { HEAT_BANDS } from '../logic/engine-rules.ts';
  import { heatMeterLook } from '../logic/no-cards.ts';
  import { phaseZones } from '../logic/phase-zones.ts';
  import { roundInPlay } from '@quina/protocol';
  import { HEADER_CHIPS, nightDriftChip, headerChips, heatPercent, linksOf, headerRound, phonesCount, playedCount } from '../logic/status.ts';
  import { S } from '../strings.ts';
  import ConnChip from './ConnChip.svelte';
  import HeatMeter from './HeatMeter.svelte';
  import Icon from './Icon.svelte';

  let { onmenu }: { onmenu: () => void } = $props();

  const ZONES = phaseZones(HEAT_BANDS);
  const model = getConsole();
  const wii = getWii();
  const snap = $derived(model.show.state);
  const flow = $derived(model.show.flow);
  const inPlay = $derived(snap !== null && roundInPlay(snap, model.plan));
  const named = $derived(headerRound(snap, model.plan));
  const round = $derived(named.round);
  const upcoming = $derived(named.upcoming);
  const played = $derived(playedCount(snap, model.plan));
  /** The night's Drift chip, the menu's too. */
  const drift = $derived(snap ? nightDriftChip(snap.schedule) : null);
  const look = $derived(snap ? heatMeterLook(inPlay, snap.cards.validCount) : 'empty');
  const clock = $derived(clockParts(model.show.now));
  const chips = $derived(headerChips(linksOf(model.show.connected, model.show.showOnline, wii.linkStatus, model.cloud)));
  const phones = $derived(phonesCount(model.show.connected, model.cloud));
</script>

<header class="header" data-scene={flow.scene} data-stale={!model.online || undefined}>
  <div class="header__panel header__panel--round" data-upcoming={upcoming ? '' : undefined}>
    <div class="header__round-block">
      <p class="header__round">{round ? S.roundShort(round, model.plan) : S.header.noRound}</p>
      {#if played !== null}
        <p class="header__played" data-testid="played-count" title={S.header.playedLong(played)}>
          <span class="visually-hidden">{S.header.playedLong(played)}</span><span aria-hidden="true">{S.header.played(played)}</span>
        </p>
      {/if}
    </div>
    {#if snap && !upcoming}
      <HeatMeter
        percent={look === 'on' ? heatPercent(snap.heat) : null}
        phase={look === 'empty' ? null : snap.phase}
        off={look === 'off'}
        zones={ZONES}
        fixed={snap.game.phaseOverride !== null}
        climbing={snap.cards.climbingTo}
      />
    {/if}
  </div>

  <div class="header__panel header__panel--time">
    <p class="header__clock">
      <span class="visually-hidden">{S.header.clock}: </span>
      {#if clock}<time>{clock.time}<span class="header__period"> {clock.period}</span></time>{:else}—{/if}
    </p>
    {#if snap}
      <div class="header__times">
        <p class="header__ends">
          <span class="header__end" title={S.header.roundEnd}>
            <Icon name="flag" /><span class="visually-hidden">{S.header.roundEnd}: </span>{formatClock(snap.schedule.roundEndMs)}
          </span>
          <span class="header__end header__end--night" title={S.header.gameEnd}>
            <Icon name="moon" /><span class="visually-hidden">{S.header.gameEnd}: </span>{formatClock(snap.schedule.gameEndMs)}
          </span>
        </p>
        {#if drift}
          <p class="header__drift" data-tone={drift.tone} title={S.header.drift}>
            <span class="visually-hidden">{S.header.drift}: </span>{drift.text}
          </p>
        {/if}
      </div>
    {/if}
  </div>

  <div class="header__panel header__panel--links">
    <ul class="header__links" aria-label={S.links.title}>
      {#each HEADER_CHIPS as id (id)}
        <!-- The phones on the feed, "Mòbils 312", or "Mòbils —" while not known. -->
        <ConnChip {id} label={S.links.chips[id]} link={chips[id]} value={id === 'feed' ? phones : undefined} />
      {/each}
    </ul>
    {#if model.show.demo}<span class="header__demo">{S.header.demo(model.show.demo)}</span>{/if}
    <IconButton {...ICONS.menu} class="header__menu" aria-haspopup="dialog" onclick={onmenu} />
  </div>
</header>
