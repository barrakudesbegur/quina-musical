<!--
  B11 · QuantityStepper: «− n +» on one rounded plate, or a lone «+» at its minimum (apps/player/ordering/COMPONENTS.md).
  Props say what it draws: `value` (the number in the middle, rolling: RollingNumber), `min`, `max`, `collapse` (at
  `min`, only the + shows: the plate folds into it, `add-morph`), `removeIcon` (the − shows the bin while its next tap
  removes the thing: 1 over a min of 0), `color` (the + face, the add colour; the − is always the raised surface),
  `size` (s 36 px, m 44 px; each button keeps at least 44 × 44 px of target), the words `lessLabel`, `moreLabel` and
  `valueLabel` (the buttons' names and the value's, an <output>, so a change is spoken), `onchange`, `sound`.
  Two real buttons (no arrow keys on the group: clearer to screen readers). At a bound a button is aria-disabled, never
  disabled, so it keeps the focus; a tap on it changes nothing and the app's touch rules refuse it (`refused-tap`).
  The pure rules are quantity-stepper.ts; the motion ANIMATIONS.md › Ordering `stepper-tick` and `add-morph`.
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { stepValue, stepperLook } from './quantity-stepper.ts';
  import RollingNumber from './RollingNumber.svelte';
  import type { UiSound } from './types.ts';
  import './quantity-stepper.css';

  interface Props {
    value: number;
    min?: number;
    max?: number;
    collapse?: boolean;
    removeIcon?: boolean;
    color?: 'orange' | 'navy';
    size?: 's' | 'm';
    lessLabel: string;
    moreLabel: string;
    valueLabel: string;
    onchange?: (value: number) => void;
    sound?: UiSound | null;
    class?: string;
  }

  let {
    value,
    min = 0,
    max = 20,
    collapse = false,
    removeIcon = false,
    color = 'orange',
    size = 'm',
    lessLabel,
    moreLabel,
    valueLabel,
    onchange,
    sound = 'digit',
    class: className = '',
  }: Props = $props();

  const bounds = $derived({ min, max });
  const look = $derived(stepperLook(value, bounds, collapse, removeIcon));
  let more: HTMLButtonElement | undefined = $state();

  function press(step: 1 | -1, from: HTMLButtonElement): void {
    const next = stepValue(value, step, bounds);
    if (next === null) return;
    // The − that folds the stepper hides itself: the focus moves to the + (never lost to the page).
    if (step === -1 && stepperLook(next, bounds, collapse, removeIcon).collapsed && document.activeElement === from) more?.focus({ preventScroll: true });
    onchange?.(next);
  }
</script>

<div class="quantity-stepper {className}" data-size={size} data-collapsed={look.collapsed || undefined} data-anim="stepper-tick">
  <span class="quantity-stepper__plate" data-anim="add-morph" aria-hidden="true"
    ><span class="quantity-stepper__cap"></span><span class="quantity-stepper__mid"></span></span
  >
  <button
    type="button"
    class="quantity-stepper__button quantity-stepper__less ds-pushable"
    aria-label={lessLabel}
    aria-disabled={look.lessUsable ? undefined : 'true'}
    data-touch={sound ?? 'none'}
    inert={look.collapsed}
    onclick={(e) => {
      press(-1, e.currentTarget);
    }}
  >
    <span class="quantity-stepper__piece ds-piece">
      {#key look.lessIcon}<span class="quantity-stepper__icon" data-icon={look.lessIcon}><Icon name={look.lessIcon} alone /></span>{/key}
    </span>
  </button>
  <output class="quantity-stepper__value" inert={look.collapsed}>
    <span class="visually-hidden">{valueLabel}</span>
    <span aria-hidden="true"><RollingNumber value={String(value)} size={size === 's' ? 's' : 'm'} /></span>
  </output>
  <button
    bind:this={more}
    type="button"
    class="quantity-stepper__button quantity-stepper__more ds-pushable"
    data-color={color}
    aria-label={moreLabel}
    aria-disabled={look.moreUsable ? undefined : 'true'}
    data-touch={sound ?? 'none'}
    onclick={(e) => {
      press(1, e.currentTarget);
    }}
  >
    <span class="quantity-stepper__piece ds-piece"><span class="quantity-stepper__icon"><Icon name="plus" alone /></span></span>
  </button>
</div>
