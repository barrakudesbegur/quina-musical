<!--
  The Interval: the next round and its prizes to announce, and the guide countdown (rounds always start by hand). The
  round starts from the cluster's big «Comença la quina» (ThumbCluster, D195); the Interval music has its own panel at
  the column's top (IntervalMusic, D196).
  When the Break ends (the user's F31): «Acaba a les 10:14 pm», its −5 / −1 / +1 / +5 minutes, and an exact time on the
  console's 12-hour clock (hour, minutes, am/pm). Each press or pick changes the show at once (`intervalEnd`, D391: a tap
  per step is the press), and the projector's and the phones' countdown follow it; logic/break-end.ts has the rules.
-->
<script lang="ts">
  import { formatClock, formatCountdown } from '../../../packages/rules/time.ts';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { getConsole } from '../context.ts';
  import { BREAK_END_STEPS, breakEndAt, clock12, hour24, shiftBreakEnd, type Clock12 } from '../logic/break-end.ts';
  import { guideCountdown } from '../logic/countdown.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import PrizeList from './PrizeList.svelte';

  const model = getConsole();
  const uid = $props.id();
  const interval = $derived(model.show.flow.interval);
  const guide = $derived(guideCountdown(interval, model.show.now));
  const canEnd = $derived(model.can('intervalEnd'));
  /** The end on the picker's 12-hour clock. */
  const at = $derived(interval ? clock12(interval.guideEndMs) : null);
  const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
  const MINUTES = Array.from({ length: 60 }, (_, i) => i);
  const PERIODS = [
    { id: 'am', label: 'am' },
    { id: 'pm', label: 'pm' },
  ] as const;

  function step(minutes: number): void {
    if (interval) model.act('intervalEnd', { endMs: shiftBreakEnd(interval, minutes, model.show.now) });
  }

  /** A part of the exact time picked: the end moves to that clock time at once. */
  function pick(change: Partial<Clock12>): void {
    if (!interval || !at) return;
    const next = { ...at, ...change };
    model.act('intervalEnd', { endMs: breakEndAt(interval, hour24(next), next.minute) });
  }
</script>

{#if interval}
  <section class="panel interval-panel" aria-labelledby="{uid}-title">
    <h2 class="panel__title" id="{uid}-title">{S.interval.title}</h2>
    <p class="interval-panel__next">{S.round(roundAt(model.plan, interval.nextRound), model.plan)}</p>

    {#if guide}
      <p class="interval-panel__guide" data-state={guide.done ? 'over' : 'running'}>
        <Icon name="clock" />
        <span>{S.interval.guide}:</span>
        <strong role="timer">{guide.done ? S.interval.over(formatCountdown(guide.overSec)) : formatCountdown(guide.secondsLeft)}</strong>
      </p>
    {/if}

    <div class="interval-panel__end" role="group" aria-labelledby="{uid}-ends" data-testid="break-end">
      <p class="interval-panel__ends" id="{uid}-ends">{S.interval.ends(formatClock(interval.guideEndMs))}</p>
      <div class="interval-panel__steps">
        {#each BREAK_END_STEPS as minutes (minutes)}
          <MiniButton size="s" label={S.interval.step(minutes)} aria-label={S.interval.stepLabel(minutes)} disabled={!canEnd} data-step={minutes} onclick={() => step(minutes)} />
        {/each}
      </div>
      {#if at}
        <div class="interval-panel__exact" role="group" aria-labelledby="{uid}-exact">
          <span class="interval-panel__exact-label" id="{uid}-exact">{S.interval.exact}</span>
          <select aria-label={S.interval.hour} value={at.hour} disabled={!canEnd} data-testid="break-end-hour" onchange={(e) => pick({ hour: Number(e.currentTarget.value) })}>
            {#each HOURS as h (h)}<option value={h}>{h}</option>{/each}
          </select>
          <span aria-hidden="true">:</span>
          <select aria-label={S.interval.minute} value={at.minute} disabled={!canEnd} data-testid="break-end-minute" onchange={(e) => pick({ minute: Number(e.currentTarget.value) })}>
            {#each MINUTES as m (m)}<option value={m}>{String(m).padStart(2, '0')}</option>{/each}
          </select>
          <SegmentedControl size="s" label={S.interval.period} options={PERIODS} value={at.period} disabled={!canEnd} onchange={(period) => pick({ period })} />
        </div>
      {/if}
    </div>

    <h3 class="panel__subtitle">{S.roundStart.announce}</h3>
    <PrizeList round={interval.nextRound} />
  </section>
{/if}
