<script lang="ts">
  // A countdown to a start in words, as the projector and the console count: whole minutes rounded up («12 min», the
  // last one «1 min»), «1 h 20 min» past an hour (the user, 7 Dec 2026: "before start: falten xx:xx should say minutes
  // or something"), then `doneLabel`. The presenters start by hand, so it never ticks seconds. A new text ticks in
  // (ANIMATIONS.md `countdown`), once a minute at most; the first paint doesn't. A clock time in the label keeps its
  // am/pm lowercase under Londrina's capitals (D114: ClockText's `.unit`).
  import { formatMinutes, minutesLeft } from '../../../packages/rules/time.ts';
  import ClockText from './ClockText.svelte';

  let {
    atMs,
    nowMs,
    label,
    doneLabel,
  }: { atMs: number; nowMs: number; label: (time: string) => string; doneLabel: string } = $props();
  const minutes = $derived(minutesLeft(atMs, nowMs));
  const text = $derived(minutes > 0 ? label(formatMinutes(minutes)) : doneLabel);
  /** The text shown before: only a change ticks in. A plain variable, read and written as `tick` is worked out. */
  let previous: string | null = null;
  const tick = $derived.by(() => {
    const changed = previous !== null && previous !== text;
    previous = text;
    return changed;
  });
</script>

{#key text}
  <span class="countdown" data-anim="countdown" data-state={minutes === 0 ? 'done' : 'running'} data-tick={tick || undefined} role="timer">
    <ClockText {text} />
  </span>
{/key}
