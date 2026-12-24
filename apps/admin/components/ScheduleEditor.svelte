<!-- The Schedule: when the doors open and the cards go on sale (D150, D152: the phones' Horari starts with it; never
     after the start), when the first round starts (this device's local time), when the last one should end (which sets
     the rounds' average length, `roundMinutes`), how long Intervals should last, and the planned Throws (D136, D192: the
     length of the break after some rounds), which the show's expected end and the Interval's countdown allow for. Below,
     when each round should start, by its own expected length (D672). -->
<script lang="ts">
  import { formatClock } from '../../../packages/rules/time.ts';
  import type { PlanSession } from '../state/plan-session.svelte.ts';
  import { errorsAt } from '../logic/plan-check.ts';
  import { doorsAfterStart, fromNightInput, plannedEndMs, plannedTimes, roundMinutesForEnd, throwSlots, toNightInput, withThrow, withoutThrow } from '../logic/plan-edit.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';

  let { session }: { session: PlanSession } = $props();
  const schedule = $derived(session.draft.schedule);
  const end = $derived(plannedEndMs(session.draft));
  /** Each round's planned start, while the plan checks. */
  const times = $derived(session.check.ok ? plannedTimes(session.check.plan) : null);
  const doorsLate = $derived(doorsAfterStart(schedule));
  /** An end with no room for the rounds: their average would be under a minute. */
  const endTooEarly = $derived(schedule.startAtMs !== null && schedule.roundMinutes < 1);
  /** The plan check's errors, but the two the fields say in Catalan. */
  const errors = $derived(
    errorsAt(session.errors, 'plan.schedule').filter((e) => !(doorsLate && e.startsWith('plan.schedule.doorsAtMs:')) && !(endTooEarly && e.startsWith('plan.schedule.roundMinutes:'))),
  );
  const average = $derived(Number.isFinite(schedule.roundMinutes) ? Math.round(100 * schedule.roundMinutes) / 100 : '');
  const throws = $derived(schedule.throws ?? []);
  const slots = $derived(throwSlots(session.draft));
  /** A Throw's round, which the schedule keeps by its number in the plan. */
  const roundName = (n: number) => S.round(roundAt(session.draft, n), session.draft);
  let addAfter = $state<number | null>(null);
  const addable = $derived(addAfter !== null && slots.includes(addAfter) ? addAfter : (slots[0] ?? null));

  /** An empty or junk doors' time leaves the field out, as a plan without it reads (the protocol's `doorsAtMs?`). */
  function setDoors(value: string): void {
    const ms = fromNightInput(value);
    if (ms === null) delete session.draft.schedule.doorsAtMs;
    else session.draft.schedule.doorsAtMs = ms;
  }
  /** The end sets the rounds' average; the plan's check says when it's out of range. */
  function setEnd(value: string): void {
    const ms = fromNightInput(value);
    const minutes = ms === null ? null : roundMinutesForEnd(session.draft, ms);
    if (minutes !== null) session.draft.schedule.roundMinutes = minutes;
  }
  function addThrow(): void {
    if (addable === null) return;
    session.draft.schedule.throws = withThrow(session.draft.schedule.throws, addable);
    addAfter = null;
  }
  function setMinutes(i: number, minutes: number): void {
    const list = session.draft.schedule.throws;
    if (list?.[i] && Number.isFinite(minutes)) list[i].minutes = minutes;
  }
  function removeThrow(afterRound: number): void {
    session.draft.schedule.throws = withoutThrow(session.draft.schedule.throws, afterRound);
  }
</script>

<section class="panel surface schedule" aria-labelledby="schedule-title">
  <h2 class="panel__title" id="schedule-title">{S.schedule.title}</h2>
  <div class="field-row schedule__times">
    <div class="field">
      <label class="field__label" for="schedule-doors">{S.schedule.doors}</label>
      <input
        id="schedule-doors"
        type="datetime-local"
        value={toNightInput(schedule.doorsAtMs ?? null)}
        max={toNightInput(schedule.startAtMs) || undefined}
        aria-invalid={doorsLate}
        aria-describedby={doorsLate ? 'schedule-doors-late' : undefined}
        onchange={(e) => setDoors(e.currentTarget.value)}
      />
      {#if doorsLate}<p class="notice notice--error" id="schedule-doors-late">{S.schedule.doorsAfterStart}</p>{/if}
      {#if schedule.doorsAtMs != null}
        <button type="button" class="schedule__clear" onclick={() => setDoors('')}>{S.schedule.clearDoors}</button>
      {/if}
    </div>
    <div class="field">
      <label class="field__label" for="schedule-start">{S.schedule.start}</label>
      <input id="schedule-start" type="datetime-local" value={toNightInput(schedule.startAtMs)} onchange={(e) => (session.draft.schedule.startAtMs = fromNightInput(e.currentTarget.value))} />
      {#if schedule.startAtMs !== null}
        <button type="button" class="schedule__clear" onclick={() => (session.draft.schedule.startAtMs = null)}>{S.schedule.clearStart}</button>
      {/if}
    </div>
    <label class="field">
      <span class="field__label">{S.schedule.intervalMinutes}</span>
      <input type="number" min="0" max="120" step="1" bind:value={session.draft.schedule.intervalMinutes} />
    </label>
    {#if schedule.startAtMs !== null}
      <div class="field">
        <label class="field__label" for="schedule-end">{S.schedule.plannedEnd}</label>
        <input
          id="schedule-end"
          type="datetime-local"
          value={toNightInput(end)}
          min={toNightInput(schedule.startAtMs)}
          aria-invalid={endTooEarly}
          aria-describedby={endTooEarly ? 'schedule-end-early' : 'schedule-end-help'}
          onchange={(e) => setEnd(e.currentTarget.value)}
        />
        {#if endTooEarly}<p class="notice notice--error" id="schedule-end-early">{S.schedule.endTooEarly}</p>
        {:else}<p class="panel__help" id="schedule-end-help">{S.schedule.plannedEndHelp}</p>{/if}
      </div>
    {/if}
    <label class="field">
      <span class="field__label">{S.schedule.roundMinutes}</span>
      <!-- To two decimals here only: the plan keeps the exact average, so the end stays on the minute picked. -->
      <input type="number" min="1" max="240" step="any" value={average} onchange={(e) => (session.draft.schedule.roundMinutes = e.currentTarget.valueAsNumber)} />
    </label>
  </div>
  <fieldset class="schedule__throws" data-testid="schedule-throws">
    <legend class="field__label">{S.schedule.throws}</legend>
    <p class="panel__help">{S.schedule.throwsHelp}</p>
    {#if throws.length}
      <ul class="schedule__throw-list">
        {#each throws as t, i (t.afterRound)}
          <li class="schedule__throw">
            <span>{S.schedule.throwAfter(roundName(t.afterRound))}</span>
            <label class="field field--inline">
              <span class="visually-hidden">{S.schedule.throwMinutes(roundName(t.afterRound))}</span>
              <input type="number" min="1" max="60" step="1" value={t.minutes} oninput={(e) => setMinutes(i, e.currentTarget.valueAsNumber)} />
              <span aria-hidden="true">min</span>
            </label>
            <button type="button" onclick={() => removeThrow(t.afterRound)}>{S.schedule.removeThrow}</button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="panel__help">{S.schedule.noThrows}</p>
    {/if}
    {#if slots.length}
      <div class="field-row">
        <label class="field">
          <span class="field__label">{S.schedule.addThrowAfter}</span>
          <select value={addable} onchange={(e) => (addAfter = Number(e.currentTarget.value))}>
            {#each slots as n (n)}<option value={n}>{roundName(n)}</option>{/each}
          </select>
        </label>
        <button type="button" class="schedule__add" onclick={addThrow}>{S.schedule.addThrow}</button>
      </div>
    {/if}
  </fieldset>
  {#if schedule.startAtMs === null}
    <p class="panel__help">{S.schedule.noStart}</p>
  {:else if times}
    <div class="schedule__times-list" data-testid="schedule-rounds">
      <p class="field__label" id="schedule-rounds-title">{S.schedule.times}</p>
      <ol aria-labelledby="schedule-rounds-title">
        {#each session.draft.rounds as round (round.number)}
          <li><span>{roundName(round.number)}</span> <span>{formatClock(times.starts.get(round.number) ?? times.endMs)}</span></li>
        {/each}
      </ol>
    </div>
  {/if}
  <ul class="error-list">
    {#each errors as error, i (i)}<li>{error}</li>{/each}
  </ul>
</section>

<style>
  @layer app {
  /* A time's clear button or its error doesn't stretch the fields beside it. */
  .schedule__times {
    align-items: start;
  }
  .schedule__clear,
  .schedule__add {
    justify-self: start;
    align-self: end;
  }
  .schedule__throws {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .schedule__throw-list {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .schedule__throw {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .schedule__throw input {
    width: 5rem;
  }
  .schedule__times-list ol {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: var(--space-1) var(--space-4);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }
  .schedule__times-list li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    font-variant-numeric: tabular-nums;
  }
  .schedule__times-list li span:last-child {
    white-space: nowrap;
  }
  }
</style>
