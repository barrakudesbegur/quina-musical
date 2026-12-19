<!--
  B11 · QuantityStepper: «− n +» on one rounded plate, or a lone «+» at its minimum (apps/player/ordering/COMPONENTS.md).
  Props say what it draws: `value` (the number in the middle, rolling: RollingNumber), `min`, `max`, `collapse` (at
  `min`, only the + shows: the plate folds into it, `add-morph`), `removeIcon` (the − shows the bin while its next tap
  removes the thing: 1 over a min of 0), `color` (the + face, the add colour; the − is always the raised surface),
  `size` (s 36 px, m 44 px; each button keeps at least 44 × 44 px of target), the words `lessLabel`, `moreLabel` and
  `valueLabel` (the buttons' names and the value's, an <output>, so a change is spoken), `onchange`, `sound`.
  `more` ('add': the + adds one; 'open': the same button draws › and calls `onopen`, for a thing whose next one is
  chosen elsewhere: a menu row with choices, 4 Dec, the user: "a button that looks like the other + buttons, but with a
  > icon instead") and `less` (false: no − at all, the number alone before the + or ›: "the number shows like on the
  normal [- n +] component, it simply doesnt have the - button").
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
    more?: 'add' | 'open';
    less?: boolean;
    onopen?: () => void;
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
    more: moreKind = 'add',
    less = true,
    onopen,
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
    if (step === 1 && moreKind === 'open') {
      if (look.moreUsable) onopen?.();
      return;
    }
    const next = stepValue(value, step, bounds);
    if (next === null) return;
    // The − that folds the stepper hides itself: the focus moves to the + (never lost to the page).
    if (step === -1 && stepperLook(next, bounds, collapse, removeIcon).collapsed && document.activeElement === from) more?.focus({ preventScroll: true });
    onchange?.(next);
  }
</script>

<div class="quantity-stepper {className}" data-size={size} data-collapsed={look.collapsed || undefined} data-less={less ? undefined : 'none'} data-more={moreKind} data-anim="stepper-tick">
  <span class="quantity-stepper__plate" data-anim="add-morph" aria-hidden="true"
    ><span class="quantity-stepper__cap"></span><span class="quantity-stepper__mid"></span></span
  >
  {#if less}<button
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
  </button>{/if}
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
    data-touch-release={moreKind === 'open' ? 'none' : undefined}
    aria-disabled={look.moreUsable ? undefined : 'true'}
    data-touch={sound ?? 'none'}
    onclick={(e) => {
      press(1, e.currentTarget);
    }}
  >
    <span class="quantity-stepper__piece ds-piece"><span class="quantity-stepper__icon"><Icon name={moreKind === 'open' ? 'chevron-right' : 'plus'} alone /></span></span>
  </button>
</div>
