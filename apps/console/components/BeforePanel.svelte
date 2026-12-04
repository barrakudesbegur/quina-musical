<!--
  Before the night, at the doors: when it starts, the doors' voices, how to start, and the first round's prizes. No tabs
  at the doors (the user, 4 Dec 2026: "Before starting the night, remove the tabs panel"): in landscape the panel takes
  the rest of the column above Ritme, its prizes scrolling inside it, as the Break's do (D464).
  - «Inici previst: 6:00 pm» and how long until it (the user, 4 Dec 2026: "the time until the quina starts"): whole
    minutes rounded up, as the Break's ring counts them, «Ara» at it, and once past how late, in the Drift chip's words
    and colour («+3 min»);
  - the next voice (the Consola-Veus-Redoble board's «Propera veu: 5 min · 5:55 pm», with its bell; the user: "the time
    until the next voice anoucement"), counting down in m:ss; due but waiting for a quiet moment (D204), and why;
    «Cap més veu abans de l'inici»; «Veus apagades» while the night's voices are off (Sons automàtics), with no buttons;
  - «Fes-la sonar ara» (that voice, now) and «Repeteix · 15 min» (the last one played, named as its recording says it,
    only once one has played): `voicePlay` (the user: "i want to be able to play them earlier, or repeat"). A voice
    playing shows in «Ara sona» (IntervalMusic), with «Salta la veu».
  logic/doors-voices.ts has the rules.
-->
<script lang="ts">
  import Panel from '../../../packages/ui/components/Panel.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import { formatClock, formatCountdown } from '../../../packages/rules/time.ts';
  import type { DoorsVoiceCue } from '@quina/protocol';
  import { ACTIONS } from '../actions.ts';
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { cueWhen, nextVoice, repeatCue, startCountdown } from '../logic/doors-voices.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import PrizeList from './PrizeList.svelte';

  const model = getConsole();
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const startAt = $derived(model.plan?.schedule.startAtMs ?? null);
  const start = $derived(startAt ? startCountdown(startAt, model.show.now) : null);
  const next = $derived(snap ? nextVoice(snap, model.show.now) : null);
  const repeat = $derived(snap ? repeatCue(snap) : null);
  const canPlay = $derived(model.can('voicePlay'));
  const when = (cue: DoorsVoiceCue) => S.voices.when(cueWhen(cue));
  const play = (cue: DoorsVoiceCue) => model.act('voicePlay', { cue });
</script>

<Panel class="before-panel" title={S.before.title}>
  {#if startAt && start}
    <p class="before-panel__line" data-testid="doors-start">
      <Icon name="clock" />
      <span>{S.before.startAt} <strong>{formatClock(startAt)}</strong></span>
      {#if start.kind === 'late'}
        <Chip size="s" color="red" variant="solid" label={S.before.startLate(start.drift)} />
      {:else}
        <span class="before-panel__in" data-state={start.kind}>{start.kind === 'now' ? S.before.startNow : S.before.startIn(start.minutes)}</span>
      {/if}
    </p>
  {/if}
  {#if next}
    <div class="before-panel__voices" data-testid="doors-voices" data-state={next.kind}>
      <p class="before-panel__line" id="{uid}-voice">
        <Icon name="bell" />
        {#if next.kind === 'off'}
          <span>{S.voices.off}</span>
        {:else if next.kind === 'none'}
          <span>{S.voices.none}</span>
        {:else}
          <span>{S.voices.next} <strong>{S.voices.nextAt(when(next.cue), formatClock(next.atMs))}</strong></span>
          {#if next.kind === 'due'}
            <span class="before-panel__in">{S.voices.nextIn(formatCountdown(next.leftSec))}</span>
          {:else}
            <span class="before-panel__in" data-state="waiting">{S.voices.waiting}{next.why ? ` · ${S.voices.why[next.why]}` : ''}</span>
          {/if}
        {/if}
      </p>
      {#if next.kind === 'due' || next.kind === 'waiting' || repeat}
        <div class="before-panel__actions" role="group" aria-label={S.voices.actions}>
          {#if next.kind === 'due' || next.kind === 'waiting'}
            {@const cue = next.cue}
            <Button {...ACTIONS.voicePlay} aria-describedby="{uid}-voice" disabled={!canPlay} data-testid="voice-play" onclick={() => play(cue)} />
          {/if}
          {#if repeat}
            {@const cue = repeat}
            <Button {...ACTIONS.voiceRepeat} label={S.voices.repeatCue(when(cue))} disabled={!canPlay} data-testid="voice-repeat" onclick={() => play(cue)} />
          {/if}
        </div>
      {/if}
    </div>
  {/if}
  <p class="note">{S.before.howToStart}</p>
  <h3 class="panel__subtitle">{S.round(roundAt(model.plan, 1), model.plan)}</h3>
  <PrizeList round={1} />
</Panel>

<style>
  @layer app {
  /* A line of the doors: its icon, its words, and at its end how long until it */
  .before-panel__line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin: 0;
    font-weight: 700;
    text-wrap: pretty;
  }

  .before-panel__line strong {
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .before-panel__in {
    color: var(--panel-muted);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .before-panel__in[data-state='now'] {
    color: var(--color-text);
    font-weight: 900;
  }

  .before-panel__voices {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .before-panel__voices[data-state='off'] .before-panel__line {
    color: var(--panel-muted);
  }

  .before-panel__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  }
</style>
