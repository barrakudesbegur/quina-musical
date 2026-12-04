<!--
  Pace (the Consola-Joc board, Q35): the label above the picker, and auto-advance («Avança sol») as a toggle on the
  right. The picker's first option is «Auto», the show's own Pace: the recommended one at every round, which it bends to
  recover the Schedule; then −, the presets and +. A press on a preset (or − / +) picks the Pace by hand: it stays,
  across rounds and Breaks, until the presenters pick another or «Auto». So the Pace in use has two looks: pressed gold
  when picked by hand (it won't change), raised green, as «Auto» is, when Auto plays it (it may change by itself). The
  presets are named by speed ("Ràpid") with their seconds small and faded underneath (a preset without a name in
  strings.ts shows only its seconds). The round's recommended preset is drawn with a dashed border (title
  "Recomanat"), whatever is selected. The current value is named next to the label only when it isn't a preset. At the
  title row's end, «Cançons noves: 22 s»: a song's first play in the Game gets the Pace × 22/14 (D174). While Auto bends
  the Pace to recover the Schedule, an orange notice says how much each song changes (only while a round is in play: none
  at the doors, in a Break or at an intro). It shows only on the round's screen (in play, and its Shuffle): not at the
  doors, in a Break or at a round's intro (the user, 4 Dec 2026: "the ritme panel is not needed when outside a round");
  a Pace picked still stays across rounds and Breaks (Q35), and + and − still change it anywhere. Auto-advance is the
  same in every Phase (D387).
-->
<script lang="ts">
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import { MINI } from '../actions.ts';
  import { PACE_FINE_STEP_SEC, PACE_PRESETS_SEC, roundInPlay } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { DEFAULT_PACE_SEC } from '../logic/engine-rules.ts';
  import { recommendedPreset, recoveryNotice } from '../logic/pace-panel.ts';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import { S } from '../strings.ts';
  import { NOTICES } from '../actions.ts';
  import Icon from './Icon.svelte';

  const model = getConsole();
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const paceOk = $derived(model.can('setPace'));
  const gameOk = $derived(model.can('setGame'));
  // The snapshot's default Pace when the engine reports it, else the shared rule.
  const recommended = $derived(snap ? recommendedPreset(snap.pace.defaultSec ?? DEFAULT_PACE_SEC, PACE_PRESETS_SEC) : null);
  // Only while a round is in play: out of play (the doors, a Break, an intro) there is no Schedule to recover (F73).
  const notice = $derived(snap ? recoveryNotice(snap.pace, roundInPlay(snap, model.plan)) : null);
  const onPreset = $derived(snap ? (PACE_PRESETS_SEC as readonly number[]).includes(snap.pace.sec) : false);
  const auto = $derived(snap?.pace.auto ?? false);
  const presets = PACE_PRESETS_SEC.map((sec) => ({ sec, name: S.pace.names[sec] ?? null }));
</script>

{#if snap}
  <section class="panel pace" aria-labelledby="{uid}-title">
    <div class="pace__body">
      <div class="pace__main">
        <h2 class="panel__label pace__title" id="{uid}-title">
          <Icon name="gauge" />{S.pace.title}
          <output class="pace__value" class:visually-hidden={onPreset} aria-live="polite">{S.pace.value(snap.pace.sec)}</output>
          <span class="pace__first" title={S.pace.firstPlayNote} data-testid="pace-first-play">{S.pace.firstPlay} <b>{S.pace.value(Math.round(snap.pace.firstPlaySec))}</b></span>
        </h2>
        <div class="pace__row" role="group" aria-label={S.pace.presets}>
          <MiniButton
            {...MINI.paceAuto}
            class="pace__auto"
            data-pace="auto"
            title={S.pace.autoNote}
            aria-label={S.pace.autoLabel(auto, snap.pace.sec)}
            pressed={auto}
            disabled={!paceOk}
            onclick={() => model.act('setPace', { auto: true })}
          />
          <MiniButton {...MINI.paceMinus} class="pace__step" disabled={!paceOk} aria-label={S.pace.minusLabel(PACE_FINE_STEP_SEC)} onclick={() => model.act('setPace', { delta: -PACE_FINE_STEP_SEC })} />
          {#each presets as preset (preset.sec)}
            {@const isRecommended = preset.sec === recommended}
            {@const inUse = snap.pace.sec === preset.sec}
            <MiniButton
              class="pace__preset"
              label={preset.name ?? S.pace.value(preset.sec)}
              sub={preset.name ? S.pace.value(preset.sec) : null}
              variant={isRecommended ? 'dashed' : 'solid'}
              color={inUse && auto ? 'green' : 'grey'}
              data-pace={preset.sec}
              data-named={preset.name !== null || undefined}
              data-by={inUse ? (auto ? 'auto' : 'hand') : undefined}
              title={isRecommended ? S.pace.recommended : undefined}
              aria-label={S.pace.presetLabel(preset.name, preset.sec, isRecommended, inUse && auto)}
              pressed={inUse && !auto}
              disabled={!paceOk}
              onclick={() => model.act('setPace', { pace: preset.sec })}
            />
          {/each}
          <MiniButton {...MINI.pacePlus} class="pace__step" disabled={!paceOk} aria-label={S.pace.plusLabel(PACE_FINE_STEP_SEC)} onclick={() => model.act('setPace', { delta: PACE_FINE_STEP_SEC })} />
        </div>
      </div>
      <div class="pace__toggles">
        <MiniButton {...MINI.advance} class="pace__toggle" data-toggle="advance" pressed={snap.game.autoAdvance} title={S.pace.advanceNote} disabled={!gameOk} onclick={() => model.act('setGame', { autoAdvance: !snap.game.autoAdvance })} />
      </div>
    </div>
    {#if notice}
      <Notice {...NOTICES.recovery} class="pace__notice" text={S.pace.recovery(notice)} />
    {/if}
  </section>
{/if}
