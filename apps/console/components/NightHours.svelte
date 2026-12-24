<!--
  The guide's «Horari» tab (the user, 24 Dec 2026: "i want that in the console guide it has a tab with the realtime
  schedule"): the night's times at a glance, for a presenter with the microphone in one hand.
  - On top, whether the night is on time («Anem 20 min tard»), when it will end and when it should, and what Auto does
    about it, or that a Pace picked by hand switched it off.
  - Under it, every round with its start, in two columns that the long Descans parts: real times with a ✓ and how long
    each took, the round going on on a wash with «Ara» and its expected end, and the coming ones with a «~». The short
    Breaks are the thin lines between them, with how long they took.
  Every time comes from the state (logic/night-schedule.ts), so it follows the night by itself, through a reload and
  through the cloud. All of it is information: nothing here is pressed or looks it. A changed time fades in where it is
  (ANIMATIONS.md › time-settle).
-->
<script lang="ts">
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { clockParts, formatClock } from '../../../packages/rules/time.ts';
  import type { IconName } from '../../../packages/ui/components/types.ts';
  import { getConsole } from '../context.ts';
  import { autoNote, nightColumns, nightEnd, nightRows, steadyMinute, type BreakRow, type RoundRow, type RowState } from '../logic/night-schedule.ts';
  import { lineParts } from '../logic/night-script.ts';
  import { autoText } from '../script-text.ts';
  import { S } from '../strings.ts';

  const T = S.hours;
  const model = getConsole();
  const snap = $derived(model.show.state);
  const columns = $derived(snap ? nightColumns(nightRows(snap, model.plan)) : null);
  const end = $derived(snap ? nightEnd(snap) : null);
  const auto = $derived(snap ? autoNote(snap, model.plan) : null);

  /** The minutes shown for the starts to come: each stays put until its forecast really moves. */
  const shown = new Map<number, number>();
  function start(row: RoundRow): number | null {
    if (row.startMs === null || row.state !== 'next') return row.startMs;
    const minute = steadyMinute(row.startMs, shown.get(row.number), model.show.now);
    shown.set(row.number, minute);
    return minute;
  }
</script>

{#snippet time(ms: number)}
  {@const clock = clockParts(ms)}
  {#if clock}{clock.time}<span class="hours__period">&nbsp;{clock.period}</span>{/if}
{/snippet}

{#snippet settling(text: string)}{#key text}<span class="hours__settle" data-anim="time-settle">{text}</span>{/key}{/snippet}

{#snippet bold(text: string)}
  {#key text}<span class="hours__settle" data-anim="time-settle">{#each lineParts(text) as bit, i (i)}{#if bit.name}<strong class="script__name">{bit.text}</strong>{:else}{bit.text}{/if}{/each}</span>{/key}
{/snippet}

{#snippet mark(state: RowState, coming: IconName | null = null)}
  <span class="hours__mark">
    {#if state === 'done'}<Icon name="check" /><span class="visually-hidden">{`${T.done}: `}</span>{:else if state === 'now'}{T.now}{:else if coming}<Icon name={coming} />{/if}
  </span>
{/snippet}

{#snippet roundRow(row: RoundRow)}
  {@const at = start(row)}
  <li class="hours__row" data-state={row.state} data-round={row.number}>
    {@render mark(row.state)}
    <span class="hours__time">
      {#if at !== null}
        {#key at}
          <span class="hours__settle" data-anim="time-settle">
            {#if row.state === 'next'}<span class="hours__about" aria-hidden="true">{T.expected}</span><span class="visually-hidden">{`${T.expectedLong} `}</span>{/if}{@render time(at)}
          </span>
        {/key}
      {:else}<span class="hours__unknown">{T.unknown}</span>{/if}
    </span>
    <span class="hours__name">{S.roundShort({ number: row.number, kind: row.roundKind }, model.plan)}</span>
    {#if row.endMs !== null}<span class="hours__end">{@render settling((row.won ? T.won : T.ends)(formatClock(row.endMs)))}</span>{/if}
    {#if row.tookMin !== null}<span class="hours__took"><span class="visually-hidden">{`${T.took} `}</span>{T.minutes(row.tookMin)}</span>{/if}
  </li>
{/snippet}

{#snippet breakRow(row: BreakRow)}
  {#if row.long || row.state === 'now'}
    <li class="hours__row hours__row--break" data-state={row.state} data-break={row.afterRound}>
      {@render mark(row.state, 'cup')}
      <span class="hours__name">{T.break}</span>
      {#if row.minutes !== null}<span class="hours__took">{T.minutes(row.minutes)}</span>{/if}
    </li>
  {:else}
    <li class="hours__gap" data-state={row.state} data-break={row.afterRound}>
      <span class="visually-hidden">{T.break}</span>
      {#if row.minutes !== null}<Icon name="cup" /><span>{T.minutes(row.minutes)}</span>{/if}
    </li>
  {/if}
{/snippet}

{#if snap && end && columns}
  <div class="hours" data-testid="script-hours">
    <section class="hours__now" data-tone={end.target?.drift.tone ?? 'none'} aria-label={S.header.drift}>
      {#if end.target}<p class="hours__drift" data-testid="hours-drift">{@render settling((end.over ? T.ended : T.drift)[end.target.drift.way](end.target.drift.minutes))}</p>{/if}
      <dl class="hours__ends">
        <div>
          <dt>{end.over ? T.end.over : T.end.coming}</dt>
          <dd>{#key formatClock(end.endMs)}<span class="hours__settle" data-anim="time-settle">{@render time(end.endMs)}</span>{/key}</dd>
        </div>
        {#if end.target}
          <div>
            <dt>{end.over ? T.target.over : T.target.coming}</dt>
            <dd>{@render time(end.target.endMs)}</dd>
          </div>
        {/if}
      </dl>
      {#if !model.online}
        <p class="hours__auto" role="status">{T.stale}</p>
      {:else if auto}
        <p class="hours__auto" data-testid="hours-auto">{@render bold(autoText(auto))}</p>
      {:else if !end.target && model.plan && model.plan.schedule.startAtMs == null}
        <p class="hours__auto">{T.noStart}</p>
      {/if}
    </section>
    <div class="hours__columns">
      {#each columns as rows, c (c)}
        {#if rows.length}
          <ol class="hours__list" aria-label={c ? T.secondHalf : T.firstHalf}>
            {#each rows as row (row.kind === 'round' ? `r${row.number}` : `b${row.afterRound}`)}
              {#if row.kind === 'round'}{@render roundRow(row)}{:else}{@render breakRow(row)}{/if}
            {/each}
          </ol>
        {/if}
      {/each}
    </div>
  </div>
{:else}
  <p class="hours__waiting">{S.alerts.waiting}</p>
{/if}

<style>
  @layer app {
  /* Read at arm's length: the times the biggest, the short Breaks' lengths the smallest (1rem). Everything fits the tablet's panel; where it scrolls
     (a phone), its end keeps clear of the panel's edge. */
  .hours {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-block-end: var(--space-4);
    container: hours / inline-size;
    font-weight: var(--font-weight-body);
    line-height: 1.2;
  }

  .hours__waiting {
    margin: 0;
    font-size: 1.375rem;
  }

  .hours__period {
    font-size: 0.68em;
    font-weight: 800;
  }

  .hours__settle {
    animation: fade-in var(--dur-time-settle) var(--ease-out);
  }

  /* ---- are we on time? A flat wash, its colour the header's Drift chip's; the words say it too ---- */
  .hours__now {
    --hours-wash: var(--color-track);
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2) var(--space-5);
    align-items: center;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--hours-wash) 38%, var(--color-surface));
  }

  .hours__now[data-tone='late'] {
    --hours-wash: var(--color-gold);
  }

  .hours__now[data-tone='early'] {
    --hours-wash: var(--color-cyan);
  }

  .hours__now[data-tone='outOfReach'] {
    --hours-wash: var(--color-red-bright);
  }

  .hours__drift {
    margin: 0;
    font-size: 2.5rem;
    font-weight: 900;
    line-height: 1.05;
    text-wrap: balance;
  }

  .hours__ends {
    display: grid;
    gap: 0 var(--space-3);
    margin: 0;
    font-size: 1.25rem;
  }

  .hours__ends > div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    column-gap: var(--space-3);
  }

  .hours__ends dd {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
    text-align: end;
    white-space: nowrap;
  }

  .hours__auto {
    grid-column: 1 / -1;
    margin: 0;
    font-size: 1.25rem;
    text-wrap: pretty;
  }

  /* ---- the rounds: the start first, as in any timetable, then the name; at the end, how long ---- */
  .hours__columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4) var(--space-5);
  }

  .hours__list {
    display: grid;
    grid-template-columns: 3.25rem max-content minmax(0, 1fr) auto;
    align-content: start;
    column-gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 1.625rem;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .hours__row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    min-height: 3rem;
    padding-inline: var(--space-3);
    border-radius: var(--radius-md);
  }

  /* Over: quieter, so the eye goes to what goes on and what comes */
  .hours__row[data-state='done'] {
    color: var(--color-text-muted);
  }

  .hours__row[data-state='now'] {
    background: color-mix(in srgb, var(--color-gold) 38%, var(--color-surface));
  }

  .hours__row--break {
    margin-block-end: var(--space-2);

    &:not(:first-child) {
      margin-block-start: var(--space-1);
    }
  }

  .hours__row--break:not([data-state='now']) {
    background: color-mix(in srgb, var(--color-cyan) 24%, var(--color-surface));
  }

  .hours__mark {
    display: flex;
    font-size: 1.25rem;
  }

  .hours__mark :global(svg) {
    width: 1.625rem;
    height: 1.625rem;
  }

  .hours__time {
    min-width: 7.75rem;
    font-size: 1.875rem;
    text-align: end;
    white-space: nowrap;
  }

  .hours__about {
    margin-inline-end: 0.08em;
    font-weight: 700;
  }

  .hours__name {
    padding-inline-start: var(--space-1);
    white-space: nowrap;
  }

  .hours__row[data-state='now']:has(.hours__end) {
    align-content: center;
    min-height: 4rem;

    > :is(.hours__mark, .hours__time) {
      grid-row: 1 / 3;
    }
  }

  .hours__unknown {
    color: var(--color-text-muted);
  }

  .hours__row--break > .hours__name {
    grid-column: 2 / 4;
    padding-inline-start: 0;

    &:last-child {
      grid-column-end: -1;
    }
  }

  /* The round going on: when it should end, under its name */
  .hours__end {
    grid-column: 3 / -1;
    padding-inline-start: var(--space-1);
    font-size: 1.125rem;
    font-weight: 800;
  }

  .hours__took {
    font-size: 1.25rem;
    font-weight: 800;
    text-align: end;
    white-space: nowrap;
  }

  .hours__row--break > .hours__took {
    font-size: inherit;
    font-weight: inherit;
  }

  /* A short Break: the thin line between two rounds, and how long it took */
  .hours__gap {
    display: flex;
    grid-column: 2 / -1;
    align-items: center;
    gap: var(--space-1);
    min-height: 1.375rem;
    padding-inline-end: var(--space-3);
    color: var(--color-text-muted);
    font-size: 1rem;
    font-weight: 800;
    line-height: 1;
  }

  .hours__gap::before {
    content: '';
    flex: 1;
    margin-inline-end: var(--space-1);
    border-block-start: var(--line-width-thin) dashed var(--color-track);
  }

  .hours__gap :global(svg) {
    width: 1.125rem;
    height: 1.125rem;
  }

  /* With no plan's end to compare with, its own end says it all, big */
  .hours__now[data-tone='none'] .hours__ends {
    font-size: 1.75rem;
    font-weight: 900;
  }

  .hours__now[data-tone='none'] .hours__ends > div {
    justify-content: start;
    grid-template-columns: auto auto;
  }

  /* A lower screen (the browser's bars): everything a step tighter, so it still fits */
  @media (max-height: 48rem) {
    .hours,
    .hours__columns {
      gap: var(--space-3) var(--space-5);
    }

    .hours__drift {
      font-size: 2.125rem;
    }

    .hours__row {
      min-height: 2.5rem;
    }

    .hours__row[data-state='now']:has(.hours__end) {
      min-height: 3.5rem;
    }

    .hours__gap {
      min-height: 1.125rem;
    }
  }

  /* The tablet upright: two columns still, a step smaller */
  @container hours (width < 58rem) {
    .hours__list {
      grid-template-columns: 2.75rem max-content minmax(0, 1fr) auto;
      font-size: 1.25rem;
    }

    .hours__columns {
      column-gap: var(--space-3);
    }

    .hours__row {
      padding-inline: var(--space-2);
    }

    .hours__time {
      min-width: 6rem;
      font-size: 1.4375rem;
    }

    .hours__mark,
    .hours__took {
      font-size: 1.0625rem;
    }

    /* No room under the name: under the start and the name */
    .hours__row[data-state='now']:has(.hours__end) > .hours__time {
      grid-row: 1;
    }

    .hours__end {
      grid-column: 2 / -1;
      text-align: end;
    }

    .hours__gap {
      padding-inline-end: var(--space-2);
    }
  }

  /* A phone: one column, the panel scrolls */
  @container hours (width < 40rem) {
    .hours__now,
    .hours__columns {
      grid-template-columns: minmax(0, 1fr);
    }

    .hours__now {
      padding: var(--space-3);
    }

    .hours__drift {
      font-size: 1.875rem;
    }

    .hours__ends {
      font-size: 1.125rem;
    }

    .hours__ends dd {
      font-size: 1.5rem;
    }

    .hours__auto,
    .hours__list {
      font-size: 1.125rem;
    }

    .hours__list {
      grid-template-columns: 2.5rem max-content minmax(0, 1fr) auto;
      column-gap: 6px;
    }

    .hours__time {
      min-width: 5.75rem;
    }
  }
  }
</style>
