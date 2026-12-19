<!--
  Pace (the user's approved console, 19 Dec 2026, round 13: temp/schedule-forecast-2026-12-18/console/options-13.html):
  one row with no frame, `[Auto] [‹] rail [›]`, the DS StopSlider with «Auto» as its lead.
  - The rail's stops, slow on the left: snail 30 s, turtle 21, walker 17, rabbit 14, rocket 11 (PACE_PRESETS_SEC), and
    the sub-steps 25, 19 and 15 between them, not drawn. ‹ › step to the next stop or sub-step (‹ slower), a tap on the
    rail or a drag settles on the nearest one (a tie goes to the slower) and picks the Pace by hand: Auto goes off,
    and the Pace stays, across rounds and Breaks, until the presenters pick another or «Auto» (Q35). Each pick ticks
    (the keypad's `digit`), never Auto's moves.
  - The handle: with Auto on at Auto's exact Pace (no snapping: 13,2 s), by hand at the Pace picked.
  - The mark: Auto's exact Pace, the recommended one with the night's steering (the Especial's own 17 s), on or off
    (logic/pace-panel.ts autoPace: `steer` in Auto, `wouldSteer` by hand).
  - The ring: only with a Pace picked by hand, on the rail icon the mark sits on.
  - «Auto»: navy with white words when on, white when off; under its word, its recommendation, «↑ 6%» gold or «↓ 5%»
    cyan (a small chip with ink words when off, for contrast), the lock in the Especial and the Desgraciat (never
    steered); nothing when it changes nothing.
  Auto-advance («Avança sol») is the switch on Següent's corner (ThumbCluster). The row shows only on the round's screen
  (in play, and its Shuffle): not at the doors, in a Break or at a round's intro (the user, 4 Dec 2026).
-->
<script lang="ts">
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import StopSlider from '../../../packages/ui/components/StopSlider.svelte';
  import { MINI } from '../actions.ts';
  import { getConsole } from '../context.ts';
  import { PACE_RAIL_STEPS_SEC, PACE_STOP_ICONS, PACE_STOPS_SEC, autoPace, handleSec } from '../logic/pace-panel.ts';
  import { S } from '../strings.ts';

  const model = getConsole();
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const paceOk = $derived(model.can('setPace'));
  const auto = $derived(snap?.pace.auto ?? false);
  const rec = $derived(snap ? autoPace(snap.pace, snap.schedule, snap.round.kind) : null);
  const stops = PACE_STOPS_SEC.map((sec) => ({ value: sec, icon: PACE_STOP_ICONS[sec as keyof typeof PACE_STOP_ICONS], label: S.pace.stopLabel(S.pace.names[sec], sec) }));
</script>

{#if snap && rec}
  <section class="pace" aria-labelledby="{uid}-title" data-auto={auto || undefined}>
    <h2 class="visually-hidden" id="{uid}-title">{S.pace.title}</h2>
    <StopSlider
      {stops}
      steps={PACE_RAIL_STEPS_SEC}
      value={handleSec(snap.pace, rec)}
      mark={rec.sec}
      ring={!auto}
      label={S.pace.title}
      valueText={(sec, adjusting) => S.pace.valueText(sec, auto && !adjusting)}
      lessLabel={S.pace.slowerLabel}
      moreLabel={S.pace.fasterLabel}
      disabled={!paceOk}
      onchange={(pace) => model.act('setPace', { pace })}
    >
      {#snippet lead()}
        <MiniButton
          {...MINI.paceAuto}
          class="pace__auto"
          data-pace="auto"
          title={S.pace.autoNote}
          aria-label={S.pace.autoLabel(auto, rec.bend)}
          pressed={auto}
          disabled={!paceOk}
          onclick={() => model.act('setPace', { auto: true })}
        >
          {#if rec.bend}
            <span class="pace__bend" data-tone={rec.bend.kind === 'faster' ? 'late' : rec.bend.kind === 'slower' ? 'early' : 'own'} aria-hidden="true">
              <Icon name={rec.bend.kind === 'own' ? 'lock' : rec.bend.kind === 'faster' ? 'arrow-up' : 'arrow-down'} />{#if rec.bend.kind !== 'own'}{rec.bend.pct}%{/if}
            </span>
          {/if}
        </MiniButton>
      {/snippet}
    </StopSlider>
  </section>
{/if}
