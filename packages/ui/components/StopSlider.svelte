<!--
  B23 · StopSlider (19 Dec 2026, the console's Pace, the user's approved round 13): a value picked on a rail of drawn
  stops, `[lead] [‹] rail [›]`, with no frame round the row.
  - The rail: a faded line with each stop's icon on it, the line ending 6 px short of every icon. The stops are evenly
    spaced and the `steps` between two of them (not drawn) divide that gap evenly, so the rail isn't linear in value
    (stop-slider.ts).
  - The handle: a solid white square the height of the row's buttons (a MiniButton's 52 px, its line and its 4 px drop),
    the nearest stop's icon in ink, with a V dent in its top edge. It sits at `value`, any value (between two steps
    too: the console's Auto at 13,2 s); a presenter's tap on the rail, a drag, ‹ › or the arrow keys settle on a step.
  - The mark (`mark`): a small solid navy triangle pointing down at the line, drawn behind the handle a little above
    it, so at the handle's own value it shows through and above the dent with an even gap.
  - The ring (`ring`): the stop the mark visibly sits on (within its ring's radius plus the mark's half-width, on the
    rail as drawn: stop-slider.ts ringedStop) gets a ring in the line's colour and thickness, on the rail, under the
    handle.
  - `lead`: a control of the app's before ‹ (the console's «Auto»).
  ‹ and › step to the next step that way (disabled at the ends). A tap or a drag on the rail settles on the nearest
  step (a tie goes to the left one) and is sent when the finger lifts (`onchange`); the handle follows the finger from
  step to step meanwhile. Each time a presenter's tap, drag, ‹ › or key lands the handle on a step it plays the
  keypad's `digit` tick (an exception to D139's silent sliders, the user's pick of 19 Dec); never when `value` moves
  by itself. Motion: ANIMATIONS.md › `stop-glide`.
  For assistive technology the handle is the slider (role, its value in `valueText`), focusable; ← and ↑ step like ‹,
  → and ↓ like ›. Not a native <input type="range"> (modern-web-guidance `slider` prefers one): its value is placed
  off any step, on a non-linear rail, and iOS Safari moves a native range only from its thumb, never on a tap on the
  track, the gesture this control is for.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../icons/Icon.svelte';
  import { touchTap } from '../sounds/touch.ts';
  import MiniButton from './MiniButton.svelte';
  import { knots, nearestStep, nearestStop, placeOf, ringedStop, stepFrom, type SliderStop } from './stop-slider.ts';
  import './stop-slider.css';

  interface Props {
    /** The drawn stops, left → right. */
    stops: readonly SliderStop[];
    /** Every value a pick settles on, left → right, the stops among them. */
    steps: readonly number[];
    /** Where the handle sits: any value. */
    value: number;
    /** The triangle, or null for none. */
    mark?: number | null;
    /** Ring the stop the mark sits on. */
    ring?: boolean;
    /** The slider's accessible name. */
    label: string;
    /** The value in words (`aria-valuetext`). */
    valueText: (value: number, adjusting: boolean) => string;
    /** ‹ and ›'s names, given the step they go to (null at that end). */
    lessLabel: (to: number | null) => string;
    moreLabel: (to: number | null) => string;
    disabled?: boolean;
    lead?: Snippet;
    onchange?: (value: number) => void;
    class?: string;
  }

  let { stops, steps, value, mark = null, ring = false, label, valueText, lessLabel, moreLabel, disabled = false, lead, onchange, class: className = '' }: Props = $props();

  const ks = $derived(knots(stops.map((s) => s.value), steps));
  const stopValues = $derived(stops.map((s) => s.value));
  const values = $derived(ks.map((k) => k.value));

  /** The step the finger is on while it's down, else null. */
  let dragging = $state<number | null>(null);
  /** A pick sent, shown until `value` moves (the engine's answer) or a moment passes. */
  let held = $state<number | null>(null);
  let heldTimer: ReturnType<typeof setTimeout> | undefined;
  let railWidth = $state(0);
  let rail: HTMLDivElement | undefined = $state();

  $effect(() => {
    void value;
    held = null;
  });

  const shown = $derived(dragging ?? held ?? value);
  const place = $derived(placeOf(shown, ks));
  const less = $derived(stepFrom(shown, -1, ks));
  const more = $derived(stepFrom(shown, 1, ks));
  const ringed = $derived(ring || dragging !== null || held !== null ? ringedStop(mark, stopValues, ks, railWidth) : null);
  const handleStop = $derived(stops.find((s) => s.value === nearestStop(shown, stopValues, ks)) ?? null);
  /** The value too: Auto's may lie past the end stops (its fastest Pace is 9,8 s). */
  const min = $derived(Math.min(shown, ...values));
  const max = $derived(Math.max(shown, ...values));
  /** The line's pieces between the stops, each ending short of the icons (and reaching past the rail's two ends). */
  const segments = $derived.by(() => {
    const at = [0, ...stopValues.map((v) => placeOf(v, ks)), 1];
    return at.slice(0, -1).map((a, i) => ({ a, b: at[i + 1]!, first: i === 0, last: i === at.length - 2 }));
  });

  function pick(to: number | null): void {
    if (to === null || disabled) return;
    touchTap('digit', false);
    held = to;
    clearTimeout(heldTimer);
    heldTimer = setTimeout(() => (held = null), 2500);
    onchange?.(to);
  }

  function stepAt(clientX: number): number | null {
    if (!rail) return null;
    const r = rail.getBoundingClientRect();
    return r.width > 0 ? nearestStep(Math.min(1, Math.max(0, (clientX - r.left) / r.width)), ks) : null;
  }

  function down(e: PointerEvent): void {
    if (disabled || e.button !== 0) return;
    const to = stepAt(e.clientX);
    if (to === null) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging = to;
    touchTap('digit', false);
  }

  function move(e: PointerEvent): void {
    if (dragging === null) return;
    const to = stepAt(e.clientX);
    if (to !== null && to !== dragging) {
      dragging = to;
      touchTap('digit', false);
    }
  }

  function up(): void {
    if (dragging === null) return;
    const to = dragging;
    dragging = null;
    held = to;
    clearTimeout(heldTimer);
    heldTimer = setTimeout(() => (held = null), 2500);
    onchange?.(to);
  }

  function cancel(): void {
    dragging = null;
  }

  function key(e: KeyboardEvent): void {
    const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
    if (!dir) return;
    // Handled here: the page's own keys (the console's → is Següent) never see it.
    e.preventDefault();
    e.stopPropagation();
    pick(dir < 0 ? less : more);
  }
</script>

<div class="stop-slider {className}" data-disabled={disabled || undefined}>
  {@render lead?.()}
  <MiniButton icon="chevron-left" class="stop-slider__step" sound={null} aria-label={lessLabel(less)} disabled={disabled || less === null} onclick={() => pick(less)} />
  <div class="stop-slider__band" role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onlostpointercapture={up}>
    <div class="stop-slider__rail" bind:this={rail} bind:clientWidth={railWidth}>
      {#each segments as s, i (i)}
        <span class="stop-slider__line" data-first={s.first || undefined} data-last={s.last || undefined} style:--from={s.a} style:--to={s.b}></span>
      {/each}
      {#each stops as stop (stop.value)}
        <span class="stop-slider__stop" data-ringed={stop.value === ringed || undefined} style:--at={placeOf(stop.value, ks)} title={stop.label}><Icon name={stop.icon} /></span>
      {/each}
      {#if mark !== null}
        <svg class="stop-slider__mark" style:--at={placeOf(mark, ks)} viewBox="0 0 16 10" aria-hidden="true"><path d="M1.5 1.5h13L8 9z" /></svg>
      {/if}
      <span
        class="stop-slider__handle"
        style:--at={place}
        data-dragging={dragging !== null || undefined}
        role="slider"
        tabindex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={Math.round(min * 10) / 10}
        aria-valuemax={Math.round(max * 10) / 10}
        aria-valuenow={Math.round(shown * 10) / 10}
        aria-valuetext={valueText(shown, dragging !== null || held !== null)}
        aria-disabled={disabled || undefined}
        onkeydown={key}
      >
        <svg class="stop-slider__face" viewBox="0 0 52 56" aria-hidden="true">
          <path class="stop-slider__drop" d="M13.5 1.5H17L26 10.5L35 1.5H38.5A11 11 0 0 1 50.5 13.5V36.5A11 11 0 0 1 38.5 48.5H13.5A11 11 0 0 1 1.5 36.5V13.5A11 11 0 0 1 13.5 1.5Z" transform="translate(0 4)" />
          <path class="stop-slider__fill" d="M13.5 1.5H17L26 10.5L35 1.5H38.5A11 11 0 0 1 50.5 13.5V36.5A11 11 0 0 1 38.5 48.5H13.5A11 11 0 0 1 1.5 36.5V13.5A11 11 0 0 1 13.5 1.5Z" />
        </svg>
        {#if handleStop}<span class="stop-slider__handle-icon"><Icon name={handleStop.icon} /></span>{/if}
      </span>
    </div>
  </div>
  <MiniButton icon="chevron-right" class="stop-slider__step" sound={null} aria-label={moreLabel(more)} disabled={disabled || more === null} onclick={() => pick(more)} />
</div>
