<!--
  E9 · RollingText: a short text that rolls to a new one whole (apps/player/ordering/COMPONENTS.md; ANIMATIONS.md ›
  Ordering `table-saved`, `total-tick`'s roll for words): the old text rises up and out as the new one rises in from
  below, both fading, inside a box that clips them. Props say what it draws: `value` (the text), `lines` (1: one line
  cut with an ellipsis; 2: up to two lines, then an ellipsis; the box keeps the height of `lines` lines, so a longer
  text never moves what's under it), `delay` (ms before the roll starts: `table-saved` waits 120 ms after its drawer
  starts to leave). The first value shows still; reduced motion changes the text at once.
-->
<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import { motionAllowed } from '../motion/allowed.ts';
  import './rolling-text.css';

  interface Props {
    value: string;
    lines?: 1 | 2;
    delay?: number;
    class?: string;
  }

  let { value, lines = 1, delay = 0, class: className = '' }: Props = $props();

  /** The roll's length: total-tick's `--dur-roll`. */
  const ROLL_MS = 260;

  function rollIn(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 0 };
    return { delay, duration: ROLL_MS, easing: cubicOut, css: (t, u) => `translate: 0 ${(u * 100).toFixed(2)}%; opacity: ${t.toFixed(3)}` };
  }

  function rollOut(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 0 };
    return { delay, duration: ROLL_MS, easing: cubicOut, css: (t, u) => `translate: 0 ${(-u * 100).toFixed(2)}%; opacity: ${t.toFixed(3)}` };
  }
</script>

<span class="rolling-text {className}" data-lines={lines} data-anim="table-saved">
  {#key value}
    <span class="rolling-text__face" in:rollIn out:rollOut>{value}</span>
  {/key}
</span>
