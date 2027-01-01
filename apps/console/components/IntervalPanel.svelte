<!--
  The Break's time (the user's F50, F51, 30 Nov): a short panel of one row, −5 −1 [«Acaba a les» and the end, in a
  native time field in the DS's field look] +1 +5, and at its right a small ring with the minutes left, as the
  projector's (the generic Ring, E1, bare and cyan, emptying towards the end; whole minutes rounded up, the last one «1»,
  and «Ara» breathing once the time is up: F31, D398). Each press or pick changes the show at once (`intervalEnd`, D391:
  a tap per step is the press; the field sends when its value is committed), and the projector's and the phones'
  countdowns follow it; logic/break-end.ts has the rules. The rounds always start by hand: the time is only a guide.
  The next round's prizes are their own panel under it (RoundPrizes, F50, F53); its name is the header's (F67).
  A countdown «Auto» chose, steering the night (`interval.steered`, while its end is still Auto's), says so on a line
  under the row, its exact length: «Descans de 2:25: anem tard.» (shorter than planned), «… anem d'hora.» (longer); it
  goes once the presenters move the end (the approved console of 19 Dec 2026).
-->
<script lang="ts">
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Ring from '../../../packages/ui/components/Ring.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import { NOTICES } from '../actions.ts';
  import { getConsole } from '../context.ts';
  import { BREAK_END_STEPS, breakEndAt, breakRing, readTimeField, shiftBreakEnd, timeFieldValue } from '../logic/break-end.ts';
  import { S } from '../strings.ts';

  const model = getConsole();
  const uid = $props.id();
  const interval = $derived(model.show.flow.interval);
  const canEnd = $derived(model.can('intervalEnd'));
  const ring = $derived(interval ? breakRing(interval, model.show.now) : null);
  const EARLIER = BREAK_END_STEPS.filter((m) => m < 0);
  const LATER = BREAK_END_STEPS.filter((m) => m > 0);

  function step(minutes: number): void {
    if (interval) model.act('intervalEnd', { endMs: shiftBreakEnd(interval, minutes, model.show.now) });
  }

  /** A clock time committed in the field: the end moves to it at once (an emptied field sends nothing). */
  function pick(value: string): void {
    const at = readTimeField(value);
    if (interval && at) model.act('intervalEnd', { endMs: breakEndAt(interval, at.hour, at.minute) });
  }
</script>

{#snippet steps(list: readonly number[])}
  {#each list as minutes (minutes)}
    <MiniButton size="xs" label={S.interval.step(minutes)} aria-label={S.interval.stepLabel(minutes)} disabled={!canEnd} data-step={minutes} onclick={() => step(minutes)} />
  {/each}
{/snippet}

{#if interval && ring}
  <section class="panel break-time" aria-label={S.interval.endsGroup} data-testid="break-end">
    <div class="break-time__row" role="group" aria-label={S.interval.endsGroup}>
      {@render steps(EARLIER)}
      <label class="break-time__field" for="{uid}-end">
        <span class="break-time__label">{S.interval.endsAt}</span>
        <input
          id="{uid}-end"
          class="break-time__input"
          type="time"
          value={timeFieldValue(interval.guideEndMs)}
          disabled={!canEnd}
          data-testid="break-end-time"
          onchange={(e) => pick(e.currentTarget.value)}
        />
      </label>
      {@render steps(LATER)}
    </div>
    {#if model.stale}
      <Ring class="break-time__ring" arc="none" color="slate" face="number" value="–" label={S.offline.timer} size={64} />
    {:else}
    <Ring
      class="break-time__ring{ring.minutes === null ? ' break-time__ring--now' : ''}"
      arc="progress"
      color="cyan"
      face="number"
      pulse={ring.minutes === null}
      progress={ring.left}
      value={ring.minutes === null ? S.interval.ringNow : String(ring.minutes)}
      unit={ring.minutes === null ? null : S.interval.ringUnit}
      label={S.interval.ringLabel(ring.minutes)}
      size={64}
    />
    {/if}
    {#if interval.steered}
      <Notice {...NOTICES.breakSteered} class="break-time__steered" text={S.interval.steered(interval.steered.sec, interval.steered.sec < interval.steered.plannedSec)} />
    {/if}
  </section>
{/if}

<style>
  @layer app {
  /* One short row: the steps round the field, the ring at its right */
  .break-time {
    flex: none;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-2) var(--space-3);
    padding-block: var(--space-2);
    container: break-time / inline-size;
  }

  /* The steps round the field in one row, in the user's order (−5 −1 [field] +1 +5); on a narrow panel (a small
     tablet) the field's words are only spoken, and on a phone the ring goes under it too */
  .break-time__row {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-width: 0;
  }

  /* The DS's field look (TextField's box, B9: the paper fill, the ink line, the faint inset at its top), its words
     inside it before the time; the native picker opens on a tap */
  .break-time__field {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    box-sizing: border-box;
    min-height: var(--tap-dense, 44px);
    padding-inline: var(--space-3) var(--space-2);
    border: var(--line-width) solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-paper);
    box-shadow: inset 0 3px 0 rgb(23 19 43 / 0.1);
    color: var(--color-text-on-paper, var(--color-ink));
  }

  .break-time__field:has(:focus-visible) {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }

  .break-time__field:has(:disabled) {
    opacity: 0.55;
  }

  .break-time__label {
    font-size: var(--text-sm);
    font-weight: 900;
    white-space: nowrap;
  }

  @container break-time (width < 32rem) {
    .break-time__label {
      position: absolute;
      overflow: hidden;
      width: 1px;
      height: 1px;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .break-time__field {
      padding-inline: var(--space-2) var(--space-1);
    }
  }

  .break-time__input {
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-strong);
    font-variant-numeric: tabular-nums;
    color-scheme: var(--paper-scheme);
    accent-color: var(--color-orange);
  }

  .break-time__input:focus-visible {
    outline: none;
  }

  /* Auto's countdown, on its own line under the row */
  :global(.break-time__steered) {
    flex: 1 1 100%;
  }

  /* Smaller than the projector's: its value sized to the ring (the unit stays 0.6 of it, in its own case, D114) */
  :global(.break-time__ring) {
    --ring-value-size: 1.375rem;
    flex: none;
  }

  /* «Ara»: the arc is empty, and its round cap's dot at the top goes too (as the projector's, F31) */
  :global(.break-time__ring--now .ring__fill) {
    visibility: hidden;
  }
  }
</style>
