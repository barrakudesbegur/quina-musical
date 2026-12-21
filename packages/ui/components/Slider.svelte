<!--
  B10 · Slider: a value on a track, the volumes' (components-v2.md § 3 › B10; comments-27nov.md D-m, #60–#63).

  A native <input type="range"> (modern-web-guidance `slider`: keyboard, touch and screen readers for free), its
  visible <label> and its value in an <output> («80%», no space, #62) at the head's right end, flush with the
  track's (#60): the head spans the track's column only, between the − and + buttons. − and + step by 1 (#61); the
  keyboard: the arrows 1, Page Up / Page Down 10, Home / End the ends. `defaultValue` draws a notch on the track
  with its value under it, and the fill past it turns gold (D157). The thumb is a paper disc with no drop, so its
  focus ring keeps one gap all round (#63, R1). The value is the parent's: `oninput` on every step, `onchange` when
  the finger lifts (the parent may show the engine's value again).
  No UI sound (D139): the sliders and their buttons are silent.
-->
<script lang="ts">
  import ControlHint from './ControlHint.svelte';
  import Icon from '../icons/Icon.svelte';
  import './slider.css';
  import { repeatStep } from './repeat-step.ts';

  interface Props {
    label: string;
    hint?: string | null;
    labelAction?: { label: string; run: () => void };
    value: number;
    min?: number;
    max?: number;
    /** The native step (the arrows' and a drag's); − and + step by `nudge`. */
    step?: number;
    /** Optional monotone mapping for thumb travel only. Steps and readouts stay in domain units. */
    scale?: { position: (value: number) => number; value: (position: number) => number };
    nudge?: number;
    /** Page Up / Page Down. */
    page?: number;
    /** A notch at this value, its text under it; the fill past it turns gold. */
    defaultValue?: number | null;
    /** Values with a change of state. Draw ticks on the thumb's actual travel. */
    marks?: readonly number[];
    note?: string | null;
    /** The value as words: the output, the notch and `aria-valuetext`. */
    format?: (value: number) => string;
    /** Words read with the slider (the default, «Per defecte: 100%»). */
    description?: string | null;
    /** The − and + buttons' names (UI words come from the app). */
    lessLabel?: string;
    moreLabel?: string;
    disabled?: boolean;
    oninput?: (value: number) => void;
    onchange?: (value: number) => void;
    class?: string;
    'data-testid'?: string;
  }

  let {
    label,
    labelAction,
    hint,
    value,
    min = 0,
    max = 100,
    step = 1,
    scale,
    nudge = 1,
    page = 10,
    defaultValue = null,
    marks = [],
    note = null,
    format = (v: number) => `${v}%`,
    description = null,
    lessLabel = '−1',
    moreLabel = '+1',
    disabled = false,
    oninput,
    onchange,
    class: className = '',
    'data-testid': testid,
  }: Props = $props();

  const uid = $props.id();
  let trigger = $state<HTMLButtonElement>();
  let hintOpen = $state(false);
  const hintId = uid + '-hint';
  function activateLabel() {
    if (!labelAction) return;
    if (hintOpen && 'showPopover' in HTMLElement.prototype) document.getElementById(hintId)?.hidePopover();
    labelAction.run();
  }
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const position = (v: number) => scale ? scale.position(v) : v;
  // Keep the browser's exact position until release. Writing the rounded dB position
  // back during a drag can suppress WebKit's change event and leave a stale draft.
  let dragging = $state<number | null>(null);
  const thumb = $derived(dragging ?? position(value));
  const read = (input: HTMLInputElement) => scale ? scale.value(input.valueAsNumber) : input.valueAsNumber;
  const at = (pos: number) => max > min ? (pos - position(min)) / (position(max) - position(min)) : 0;
  const describedBy = $derived([hint ? `${uid}-hint` : null, note ? `${uid}-note` : null, description ? `${uid}-desc` : null].filter(Boolean).join(' ') || undefined);

  function set(v: number, commit: boolean): void {
    const next = clamp(v);
    if (next === value) return;
    oninput?.(next);
    if (commit) onchange?.(next);
  }

  function finishDrag() {
    // iOS may send touchend without change. Consume the last input exactly once in either order.
    if (!scale || dragging === null) return;
    const final = clamp(scale.value(dragging));
    dragging = null;
    onchange?.(final);
  }

  function onkeydown(e: KeyboardEvent): void {
    // A nonlinear range has no constant native step. Keep keyboard adjustments in the displayed units.
    let delta: number;
    if (e.key === 'PageUp' || e.key === 'PageDown') delta = e.key === 'PageUp' ? page : -page;
    else if (scale && (e.key === 'ArrowUp' || e.key === 'ArrowRight')) delta = step;
    else if (scale && (e.key === 'ArrowDown' || e.key === 'ArrowLeft')) delta = -step;
    else return;
    e.preventDefault();
    set(value + delta, true);
  }
</script>

<div
  class="slider {className}"
  data-over={defaultValue !== null && value > defaultValue ? '' : undefined}
  data-at-default={defaultValue !== null && value === defaultValue ? '' : undefined}
  style:--slider-at={at(thumb)}
  style:--slider-default-at={defaultValue === null ? null : at(position(defaultValue))}
>
  <div class="slider__head">
    {#if hint || labelAction}
      <button type="button" class="slider__label" data-touch="none" bind:this={trigger}
        aria-label={labelAction?.label} onclick={activateLabel}
        {...(hint ? { interestfor: hintId } : {})}
        aria-describedby={hint && labelAction ? hintId : undefined}
        aria-expanded={hint && !labelAction ? hintOpen : undefined}
        popovertarget={hint && !labelAction ? hintId : undefined}
        popovertargetaction={hint && !labelAction ? 'show' : undefined}>{label}</button>
      {#if hint}<ControlHint id={hintId} {hint} {trigger} onopen={open => hintOpen = open} />{/if}
    {:else}
      <label class="slider__label" for="{uid}-range">{label}</label>
    {/if}
    {#if note}<span class="slider__note" id="{uid}-note">{note}</span>{/if}
    <output class="slider__value" for="{uid}-range">{format(value)}</output>
  </div>
  <button type="button" class="slider__step" data-step="less" data-anim="nudge" {@attach repeatStep(()=>set(value-nudge,true))} aria-label={lessLabel} data-touch="none" disabled={disabled || value <= min} onclick={() => set(value - nudge, true)}>
    <Icon name="minus" alone />
  </button>
  <span class="slider__track">
    {#each marks as mark (mark)}
      {#if mark > min && mark < max}
        <span aria-hidden="true" class="slider__notch slider__mark" style:--slider-default-at={at(position(mark))}></span>
      {/if}
    {/each}
    <!-- Under the input: its ends show past the track, and the thumb covers it at the default. -->
    {#if defaultValue !== null}
      <span class="slider__notch" aria-hidden="true"><span class="slider__notch-text">{format(defaultValue)}</span></span>
    {/if}
    <input
      id="{uid}-range"
      class="slider__input"
      type="range"
      min={position(min)}
      max={position(max)}
      step={scale ? 'any' : step}
      value={thumb}
      {disabled}
      data-testid={testid}
      aria-label={labelAction || hint ? label : undefined}
      aria-valuetext={format(value)}
      aria-describedby={describedBy}
      oninput={(e) => {
        if (scale) dragging = e.currentTarget.valueAsNumber;
        set(read(e.currentTarget), false);
      }}
      onchange={(e) => scale ? finishDrag() : onchange?.(clamp(e.currentTarget.valueAsNumber))}
      ontouchend={finishDrag}
      ontouchcancel={finishDrag}
      onblur={finishDrag}
      {onkeydown}
    />
  </span>
  <button type="button" class="slider__step" data-step="more" data-anim="nudge" {@attach repeatStep(()=>set(value+nudge,true))} aria-label={moreLabel} data-touch="none" disabled={disabled || value >= max} onclick={() => set(value + nudge, true)}>
    <Icon name="plus" alone />
  </button>
  {#if description}<span class="visually-hidden" id="{uid}-desc">{description}</span>{/if}
</div>
