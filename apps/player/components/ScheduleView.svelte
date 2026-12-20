<script lang="ts">
  // The Horari tab (the J2 look, D87; board Mobil-B-J2): the night on a line of dots (logic/timeline.ts), each row
  // with its time: when it really began, or "~" when it should, predicted live from the latest real moment (the user,
  // 4 Dec 2026). It opens with "Venda de cartrons" (D152) and the «Benvinguda» (the night's opening, round 1's intro).
  // Rounds: gold and ticked once done, the current one on paper with "Ara", the rest still to come; tapping one turns
  // Info to its prizes (the Premis tab on that round: ordering/components/InfoDrawer.svelte). A planned Throw's break
  // follows its round as «Descans · 10 min» (its minutes from the plan; numbered only when the night has several), and
  // the end ("Fi") closes the list. The doors, the opening, the Descans and the end are quiet: italic, on a dashed dot,
  // each with its icon (a ticket, a mic, a cup, the finish flag); the opening and a Descans going on now are on paper
  // with "Ara", as a round is. Above the list, only what helps now: "not started yet" before the Game, and the
  // Interval's countdown; and while some rows are «~» forecasts, the quiet «En directe» with a green dot (the
  // user, 18 Dec 2026: "discreately indicate that the sehcdule prediction updates in real time"): plain text, never a
  // control and never announced; the dot pings once each time the forecast moves (`forecast-ping`).
  import { formatClock } from '../../../packages/rules/time.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { timelineKey, timelineOf, type TimelineRow } from '../logic/timeline.ts';
  import { roundNameOf } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import Countdown from './Countdown.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  import ScheduleLive from './ScheduleLive.svelte';

  let { app, onround }: { app: PlayerApp; onround: (round: number) => void } = $props();
  /** The cloud's clock to the minute: the predictions move once a minute, not with every tick. */
  const minute = $derived(Math.floor(app.cloudNow / 60_000) * 60_000);
  const rows = $derived(timelineOf(app.plan, app.state, minute));
  const hasRounds = $derived(rows.some((r) => r.kind === 'round'));
  /** The «~» rows the night moves (the doors keep the plan's time). */
  const forecast = $derived(rows.filter((r) => r.predicted && r.kind !== 'doors'));
  /** Changes whenever a «~» time does: the dot's ping plays again. */
  const forecastKey = $derived(forecast.map((r) => `${timelineKey(r)}@${r.atMs}`).join(' '));
  const timeOf = (row: TimelineRow): string => (row.atMs === null ? '' : `${row.predicted ? '~' : ''}${formatClock(row.atMs)}`);
  type Moment = Exclude<TimelineRow, { kind: 'round' }>;
  /** The quiet rows' icon and name. */
  const MOMENT_ICON: Record<Moment['kind'], IconName> = { doors: 'ticket', opening: 'mic', throw: 'cup', end: 'flag' };
  function momentName(row: Moment): string {
    switch (row.kind) {
      case 'doors':
        return S.scheduleDoors;
      case 'opening':
        return S.scheduleOpening;
      case 'throw':
        return row.count > 1 ? S.scheduleThrow(row.order) : S.scheduleBreak;
      case 'end':
        return S.scheduleEnd;
    }
  }
</script>

<section class="schedule">
  {#if app.scene === 'before'}<p class="schedule__note">{S.notStarted}</p>{/if}
  {#if app.scene === 'interval' && app.state?.interval}
    <p class="schedule__note">
      {S.nextRound(roundNameOf(app.state.interval.nextRound, app.state, app.plan))}:
      <Countdown atMs={app.state.interval.guideEndMs} nowMs={app.cloudNow} label={S.startsIn} doneLabel={S.startsSoon} />
    </p>
  {/if}
  {#if hasRounds && forecast.length}<ScheduleLive {forecastKey} />{/if}
  {#if hasRounds}
    <ol class="schedule__rounds">
      {#each rows as row (timelineKey(row))}
        {#if row.kind === 'round'}
          {@const name = S.roundName({ number: row.number, kind: row.roundKind }, app.plan)}
          {@const number = row.number}
          <li class="schedule__round" data-state={row.state} data-kind={row.roundKind}>
            <button type="button" class="schedule__round-button" aria-label={S.prizesOf(name)} onclick={() => onround(number)}>
              <span class="schedule__round-time">{timeOf(row)}</span>
              <span class="schedule__dot">
                {#if row.roundKind !== 'normal'}<RoundMark kind={row.roundKind} />{:else if row.state === 'done'}<Icon name="tick" alone />{/if}
              </span>
              <span class="schedule__round-name">{name}</span>
              {#if row.state === 'current'}<span class="schedule__round-state">{S.roundState.current}</span>{/if}
              <span class="schedule__chevron"><Icon name="chevron" /></span>
            </button>
          </li>
        {:else}
          <li class="schedule__moment" data-state={row.state} data-kind={row.kind}>
            <span class="schedule__round-time">{timeOf(row)}</span>
            <span class="schedule__dot"><Icon name={MOMENT_ICON[row.kind]} alone /></span>
            <span class="schedule__moment-name">
              {momentName(row)}{#if row.kind === 'throw'}<span class="schedule__moment-length">{` · ${S.scheduleMinutes(row.minutes)}`}</span>{/if}
            </span>
            {#if row.state === 'current'}<span class="schedule__round-state">{S.roundState.current}</span>{/if}
          </li>
        {/if}
      {/each}
    </ol>
  {:else}
    <p class="schedule__empty">{S.scheduleNone}</p>
  {/if}
</section>
