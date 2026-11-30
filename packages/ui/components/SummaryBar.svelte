<!--
  A10 · SummaryBar: a full-width bar that sums something up and opens it (apps/player/ordering/COMPONENTS.md): the
  count on a disc at the start, the label, the amount, a chevron. The bar drawer's footer shows it as the cart bar.
  Props say what it draws: `color` (a Button palette: its solid face and its own 3D edge), `count` and `amount` (the
  app's formatted text; both roll, RollingNumber), `label` (Londrina capitals), `size` (m 48 px, l 56 px), `bump` (a
  counter: each change plays `cart-bump`, a mount never does), `disabled`, `sound`. Its accessible name is the caller's
  `aria-label` («Cistella: 3 coses, 14,00 €. Obre-la»); the parts inside are aria-hidden. `element` binds its count
  disc, the target `flyTo` lands in (`add-fly`). It rises into place as it appears (`cart-bar-in`); the caller's {#if}
  gives it `out:dropAway` (motion/presence.ts) to drop away. Built on the press resource (R4).
-->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import RollingNumber from './RollingNumber.svelte';
  import type { ButtonColor, UiSound } from './types.ts';
  import './summary-bar.css';

  type Props = Omit<HTMLButtonAttributes, 'children' | 'class' | 'disabled' | 'aria-label'> & {
    color?: ButtonColor;
    count: string;
    label: string;
    amount: string;
    size?: 'm' | 'l';
    bump?: number;
    disabled?: boolean;
    sound?: UiSound | null;
    /** The bar's accessible name, with the state in words (the parts inside are hidden). */
    'aria-label': string;
    class?: string;
    /** The count disc: where a flying item lands (bindable). */
    element?: HTMLElement | undefined;
  };

  let {
    color = 'orange',
    count,
    label,
    amount,
    size = 'l',
    bump = 0,
    disabled = false,
    sound = 'big',
    class: className = '',
    element = $bindable(),
    type = 'button',
    ...rest
  }: Props = $props();

  let bar: HTMLButtonElement | undefined = $state();
  let seen: number | null = null;

  // cart-bump: the bar squashes from its bottom edge and springs back, its count disc pops (ANIMATIONS.md › Ordering).
  $effect(() => {
    const now = bump;
    if (seen === null || now === seen) {
      seen = now;
      return;
    }
    seen = now;
    if (!bar || !element || !motionAllowed(bar)) return;
    const easing = motionToken(bar, '--ease-bounce', 'ease-out');
    bar.animate([{ scale: '1.04 0.88' }, { scale: '1 1' }], { duration: 320, easing });
    element.animate([{ scale: 1.4 }, { scale: 1 }], { duration: 280, easing });
  });
</script>

<button
  bind:this={bar}
  {...rest}
  {type}
  class="summary-bar ds-pushable {className}"
  data-color={color}
  data-size={size}
  data-anim="cart-bar-in"
  data-touch={sound ?? 'none'}
  {disabled}
>
  <span class="summary-bar__piece ds-piece" aria-hidden="true">
    <span class="summary-bar__count" bind:this={element}><RollingNumber value={count} size="s" /></span>
    <span class="summary-bar__label">{label}</span>
    <span class="summary-bar__amount"><RollingNumber value={amount} size="s" /></span>
    <span class="summary-bar__chevron"><Icon name="chevron-right" outline /></span>
  </span>
</button>
