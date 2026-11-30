<!--
  E8 · StatusSteps: a row of 2–4 steps joined by a line: the done steps filled with a ✓, the current one filled and
  ringed, the rest outlined (apps/player/ordering/COMPONENTS.md). Props say what it draws: `steps` (each its label under
  its dot, and an icon for the dot when it's current), `current` (the current step's index; −1 none), `color` (the
  filled steps' and lines' palette: green, orange, or slate for a stopped one, greyed), `pattern` ('stripes': the line
  after the current step pans R3's stripes while it's on, the bar working on it), `size` (s | m), and `doneLabel` (the
  words a screen reader hears after a done step's label: «fet»; the current one is `aria-current="step"`). An <ol>.
  Motion (ANIMATIONS.md › Ordering `status-step`): the line to the new step fills from the left, then its dot pops in
  with its mark; a step back runs the reverse. Reduced motion: the steps change at once, the stripes stand still.
-->
<script lang="ts" module>
  import type { IconName } from './types.ts';

  /** One step. */
  export interface StatusStep {
    readonly label: string;
    /** The dot's icon while it's the current step (a done step shows ✓). */
    readonly icon?: IconName | null;
  }
</script>

<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import type { Pattern } from './types.ts';
  import './status-steps.css';

  interface Props {
    steps: readonly StatusStep[];
    current: number;
    color?: 'green' | 'orange' | 'slate';
    pattern?: Pattern;
    size?: 's' | 'm';
    doneLabel: string;
    class?: string;
  }

  let { steps, current, color = 'orange', pattern = 'none', size = 'm', doneLabel, class: className = '' }: Props = $props();

  const stateOf = (i: number): 'done' | 'current' | 'todo' => (i < current ? 'done' : i === current ? 'current' : 'todo');
</script>

<ol class="status-steps {className}" data-color={color} data-size={size} data-anim="status-step" style:--steps={steps.length}>
  {#each steps as step, i (i)}
    {@const state = stateOf(i)}
    <li class="status-steps__step" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
      {#if i > 0}
        <span class="status-steps__line" data-filled={i <= current || undefined} aria-hidden="true">
          {#if i === current + 1 && pattern !== 'none' && color !== 'slate'}<span class="ds-pattern" data-pattern={pattern}></span>{/if}
          <span class="status-steps__fill"></span>
        </span>
      {/if}
      <span class="status-steps__dot" aria-hidden="true">
        <span class="status-steps__mark">
          {#if state === 'done'}<Icon name="check" alone />{:else if state === 'current' && step.icon}<Icon name={step.icon} alone />{:else if state === 'current'}<span class="status-steps__pip"></span>{/if}
        </span>
      </span>
      <span class="status-steps__label">{step.label}{#if state === 'done'}<span class="visually-hidden">, {doneLabel}</span>{/if}</span>
    </li>
  {/each}
</ol>
