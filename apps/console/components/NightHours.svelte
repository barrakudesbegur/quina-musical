<!--
  The guide's «Horari» tab (the user, 24 Dec 2026: "i want that in the console guide it has a tab with the realtime
  schedule"): the night's times at a glance, for a presenter with the microphone in one hand.
  - On top, how the night will end against the plan («Acabarem 20 min tard», both clock times) and what Auto does about
    it, or that a Pace picked by hand switched it off.
  - Under it, every round with its start and, at the row's end, how far that start is from the plan's, as a speedrun
    timer shows its splits: «+8 min» on gold, «−3 min» on cyan, «a l'hora» with no colour. The gold is strong where minutes were
    lost on the way there from the round before, and pale where they weren't, so the column shows where the time goes and
    where Auto wins it back. The rounds over have a ✓ and their real start, the one going on is on a wash with «Ara» and its expected end,
    and the coming ones have a «~»; those say nothing while they are on time.
  - Two columns, each read down, that never mix the night's halves (the user, 24 Dec: "i want 1-5 + desgraciat on the left,
    and the resd on the right, not mixed"): the first ends with the long Descans, right under the Desgraciat, and the
    last round takes that height in the second, so the rounds line up and both columns end together. A short Break marks
    the round it leads to.
  Every time comes from the state and the plan (logic/night-schedule.ts), so it follows the night by itself, through a
  reload and through the cloud. All of it is information: nothing here is pressed or looks it. A changed time fades in
  where it is (ANIMATIONS.md › time-settle), and no row changes its height as the night moves on.
-->
<script lang="ts">
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { clockParts, formatClock, formatDrift } from '../../../packages/rules/time.ts';
  import { getConsole } from '../context.ts';
  import { autoNote, nightColumns, nightEnd, nightRows, shownStarts, type BreakRow, type RoundRow, type StartDelta } from '../logic/night-schedule.ts';
  import { lineParts } from '../logic/night-script.ts';
  import { autoText } from '../script-text.ts';
  import { S } from '../strings.ts';

  const T = S.hours;
  const model = getConsole();
  const snap = $derived(model.show.state);
  const rows = $derived(snap ? nightRows(snap, model.plan) : []);
  const columns = $derived(nightColumns(rows));
  const end = $derived(snap ? nightEnd(snap) : null);
  const auto = $derived(snap ? autoNote(snap, model.plan) : null);
  /** The minutes shown for the starts to come: each stays put until its forecast really moves. */
  const minutes = new Map<number, number>();
  const starts = $derived(shownStarts(rows, minutes, model.show.now));
  /** Some round says how far it is from the plan: the minutes need their heading. */
  const compared = $derived([...starts.values()].some((s) => s.delta));

  /** «+8» and « min», which a narrow screen drops. */
  function deltaText({ way, minutes: m }: StartDelta): { value: string; unit: string } {
    const text = formatDrift((way === 'early' ? -m : way === 'late' ? m : 0) * 60);
    const unit = text.endsWith(' min') ? '\u00a0min' : '';
    return { value: text.slice(0, text.length - unit.length), unit };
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

{#snippet deltaMark(delta: StartDelta)}
  {@const { value, unit } = deltaText(delta)}
  {#key value}
    <span class="hours__delta hours__settle" data-anim="time-settle" data-way={delta.way} data-losing={delta.losing || undefined}>
      <span class="visually-hidden">{T.delta[delta.way](delta.minutes)}</span>
      <span aria-hidden="true">{value}{#if unit}<span class="hours__unit">{unit}</span>{/if}</span>
    </span>
  {/key}
{/snippet}

{#snippet roundRow(row: RoundRow)}
  {@const start = starts.get(row.number)}
  {@const under = row.endMs !== null ? (row.won ? T.won : T.ends)(formatClock(row.endMs)) : row.afterBreakNow ? T.breakNow : null}
  <li class="hours__row" data-state={row.state} data-here={row.state === 'now' || row.afterBreakNow || undefined} data-round={row.number}>
    <span class="hours__mark">
      {#if row.state === 'done'}<Icon name="check" /><span class="visually-hidden">{`${T.done}: `}</span>{:else if row.state === 'now'}{T.now}{:else if row.afterBreakNow}<Icon name="cup" />{/if}
    </span>
    <span class="hours__time">
      {#if start}
        {#key start.atMs}
          <span class="hours__settle" data-anim="time-settle">
            {#if row.state === 'next'}<span class="hours__about" aria-hidden="true">{T.expected}</span><span class="visually-hidden">{`${T.expectedLong} `}</span>{/if}{@render time(start.atMs)}
          </span>
        {/key}
      {:else}<span class="hours__unknown">{T.unknown}</span>{/if}
    </span>
    <span class="hours__name">{S.roundShort({ number: row.number, kind: row.roundKind }, model.plan)}</span>
    {#if under}<span class="hours__under">{@render settling(under)}</span>{/if}
    {#if start?.delta}{@render deltaMark(start.delta)}{/if}
  </li>
{/snippet}

{#snippet longBreak(row: BreakRow)}
  <li class="hours__break" data-state={row.state} data-break={row.afterRound}>
    <span class="hours__mark">
      {#if row.state === 'done'}<Icon name="check" /><span class="visually-hidden">{`${T.done}: `}</span>{:else if row.state === 'now'}{T.now}{:else}<Icon name="cup" />{/if}
    </span>
    <span>{T.break}</span>
    {#if row.minutes !== null}<span class="hours__length">{T.minutes(row.minutes)}</span>{/if}
  </li>
{/snippet}

{#if snap && end}
  {@const side = end.over ? 'over' : 'coming'}
  <div class="hours" data-testid="script-hours">
    <section class="hours__now" data-tone={end.target?.drift.tone ?? 'none'} aria-label={S.header.drift}>
      {#if end.target}<p class="hours__drift" data-testid="hours-drift">{@render settling((end.over ? T.ended : T.drift)[end.target.drift.way](end.target.drift.minutes))}</p>{/if}
      <dl class="hours__ends">
        <div>
          <dt>{(end.target ? T.end : T.endAlone)[side]}</dt>
          <dd>{#key formatClock(end.endMs)}<span class="hours__settle" data-anim="time-settle">{@render time(end.endMs)}</span>{/key}</dd>
        </div>
        {#if end.target}
          <div>
            <dt>{T.target}</dt>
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
    <div class="hours__night">
      {#each columns as column, c (c)}
        {#if column.length}
          <div class="hours__column">
          {#if compared}<p class="hours__key" aria-hidden="true">{T.deltaTitle}</p>{/if}
          <ol class="hours__list">
            {#each column as row (row.kind === 'round' ? `r${row.number}` : `b${row.afterRound}`)}
              {#if row.kind === 'round'}{@render roundRow(row)}{:else}{@render longBreak(row)}{/if}
            {/each}
          </ol>
          </div>
        {/if}
      {/each}
    </div>
  </div>
{:else}
  <p class="hours__waiting">{S.alerts.waiting}</p>
{/if}

<style>
  @layer app {
  /* Read at arm's length: the times the biggest. Everything fits the tablet's panel; where it scrolls (a phone), its end
     keeps clear of the panel's edge. */
  .hours {
    --hours-row: 4.125rem;
    --hours-pad: var(--space-3);
    --hours-mark: 2.5rem;
    --hours-time: 8.625rem;
    --hours-cell: 6rem;
    --hours-gap: var(--space-2);
    --hours-line: var(--line-width-thin) dashed var(--color-track);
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

  .hours__period,
  .hours__unit {
    font-size: 0.68em;
    font-weight: 800;
  }

  .hours__unit {
    font-size: 0.8em;
  }

  .hours__settle {
    animation: fade-in var(--dur-time-settle) var(--ease-out);
  }

  /* ---- how will it end? A flat wash, its colour the header's Drift chip's; the words say it too ---- */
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

  /* With no plan's end to compare with, its own end says it all, big */
  .hours__now[data-tone='none'] .hours__ends {
    font-size: 1.75rem;
    font-weight: 900;
  }

  .hours__now[data-tone='none'] .hours__ends > div {
    justify-content: start;
    grid-template-columns: auto auto;
  }

  .hours__auto {
    grid-column: 1 / -1;
    margin: 0;
    font-size: 1.25rem;
    text-wrap: pretty;
  }

  /* ---- the rounds: the start first, as in any timetable, then the name; at the end, how far from the plan ---- */
  .hours__night {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: var(--space-5);
    font-size: 1.625rem;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .hours__column {
    display: flex;
    flex-direction: column;
  }

  /* What the minutes are measured against, over their cells */
  .hours__key {
    margin: 0 0 var(--space-1);
    color: var(--color-text-muted);
    font-size: 1.125rem;
    font-weight: 800;
    text-align: end;
  }

  /* Rows of one height, so the rounds of both columns line up; the last one takes what the Descans takes beside it */
  .hours__list {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    overflow: clip;
    margin: 0;
    padding: 0;
    border-radius: var(--radius-md);
    list-style: none;
  }

  .hours__row,
  .hours__break {
    display: grid;
    grid-template-columns: var(--hours-mark) var(--hours-time) minmax(0, 1fr) var(--hours-cell);
    column-gap: var(--hours-gap);
    align-content: center;
    align-items: center;
    border-radius: var(--radius-md);
  }

  .hours__row {
    position: relative;
    flex: none;
    box-sizing: border-box;
    min-height: var(--hours-row);
    padding-inline-start: var(--hours-pad);
  }

  .hours__row:last-child {
    flex: 1 0 auto;
  }

  /* The line between two rounds: a short Break. It stops at the cells, which are one strip */
  .hours__row:not(:first-child, [data-here], [data-here] + *) {
    border-block-start: var(--hours-line);
    border-start-start-radius: 0;
    border-start-end-radius: 0;
  }

  .hours__row:not(:first-child, [data-here], [data-here] + *) > .hours__delta {
    inset-block-start: calc(-1 * var(--line-width-thin));
  }

  /* Over: quieter, so the eye goes to what goes on and what comes */
  .hours__row[data-state='done'] {
    color: var(--color-text-muted);
  }

  /* Where the night is: the round going on, or the one its short Break leads to */
  .hours__row[data-here] {
    background: color-mix(in srgb, var(--color-gold) 38%, var(--color-surface));
  }

  /* Its cell goes on in the column's strip */
  .hours__row[data-here]:has(.hours__delta:not([data-way='onTime'])) {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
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

  .hours__unknown {
    color: var(--color-text-muted);
  }

  .hours__row:has(.hours__under) > :is(.hours__mark, .hours__time) {
    grid-row: 1 / 3;
  }

  /* Under the name: when the round going on should end, or that its Break is on */
  .hours__under {
    grid-row: 2;
    grid-column: 3;
    padding-inline-start: var(--space-1);
    font-size: 1.125rem;
    font-weight: 800;
    white-space: nowrap;
  }

  /* How far from the plan: a table's column of cells, the row's whole height and one under the other, so it never looks
     like a button and the eye runs down it */
  .hours__delta {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    display: grid;
    place-content: center;
    width: var(--hours-cell);
    color: var(--color-text);
    font-size: 1.5rem;
    white-space: nowrap;
  }

  .hours__delta[data-way='onTime'] {
    color: inherit;
    font-size: 1.25rem;
    font-weight: 800;
  }

  /* Strong where minutes were lost on the way there, pale where they weren't */
  .hours__delta[data-way='late'] {
    background: color-mix(in srgb, var(--color-gold) 30%, var(--color-surface));
  }

  .hours__delta[data-way='late'][data-losing] {
    background: var(--color-gold);
    color: var(--color-ink);
  }

  .hours__delta[data-way='early'] {
    background: color-mix(in srgb, var(--color-cyan) 45%, var(--color-surface));
  }

  /* ---- the long Descans: a lower row under the round before it ---- */
  .hours__break {
    flex: none;
    min-height: 3.25rem;
    margin-block-start: var(--space-2);
    padding-inline: var(--hours-pad);
    background: color-mix(in srgb, var(--color-cyan) 24%, var(--color-surface));
  }

  .hours__break:not(:last-child) {
    margin-block-end: var(--space-2);
  }

  .hours__break[data-state='done'] {
    color: var(--color-text-muted);
  }

  .hours__break[data-state='now'] {
    background: color-mix(in srgb, var(--color-gold) 38%, var(--color-surface));
  }

  .hours__length {
    grid-column: 3 / -1;
    text-align: end;
    white-space: nowrap;
  }

  /* The strip of cells ends rounded where the Descans cuts it */
  .hours__row:has(+ .hours__break) > .hours__delta {
    border-end-end-radius: var(--radius-md);
  }

  .hours__break + .hours__row > .hours__delta {
    border-start-end-radius: var(--radius-md);
  }

  /* A lower screen (the browser's bars): everything a step tighter, so it still fits */
  @media (max-height: 48rem) {
    .hours {
      --hours-row: 3.5rem;
      gap: var(--space-3);
    }

    .hours__drift {
      font-size: 2.125rem;
    }

    .hours__break {
      min-height: 2.75rem;
    }
  }

  /* The tablet upright: two columns still, a step smaller */
  @container hours (width < 58rem) {
    .hours__night {
      --hours-pad: var(--space-2);
      --hours-mark: 2rem;
      --hours-time: 6.5rem;
      --hours-cell: 3.5rem;
      --hours-gap: 6px;
      column-gap: var(--space-3);
      font-size: 1.25rem;
    }

    .hours__time {
      font-size: 1.4375rem;
    }

    .hours__mark,
    .hours__delta[data-way='onTime'] {
      font-size: 1.0625rem;
    }

    .hours__delta {
      font-size: 1.1875rem;
      line-height: 1.05;
      text-align: center;
      white-space: normal;
    }

    .hours__delta .hours__unit {
      display: none;
    }

    /* No room under the name: under the start and the name */
    .hours__row:has(.hours__under) > .hours__time {
      grid-row: 1;
    }

    .hours__under {
      grid-column: 2 / 4;
      padding-inline-end: var(--space-1);
      font-size: 1.0625rem;
      text-align: end;
    }
  }

  /* A phone: one column, the panel scrolls */
  @container hours (width < 40rem) {
    /* One column: its heading once */
    .hours__column + .hours__column > .hours__key {
      display: none;
    }

    .hours__now,
    .hours__night {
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
    .hours__night {
      font-size: 1.125rem;
    }

    .hours__night {
      --hours-mark: 1.875rem;
      --hours-time: 6.125rem;
      --hours-cell: 3rem;
      --hours-gap: 4px;
    }

    .hours__time {
      font-size: 1.3125rem;
    }

    .hours__list:has(> .hours__break:last-child) + .hours__list {
      margin-block-start: var(--space-2);
    }
  }
  }
</style>
