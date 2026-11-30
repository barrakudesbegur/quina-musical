<!--
  G7 · Stamp: a rubber stamp word over something: «CANCEL·LADA» on an order, «PAGADA» as it lands (apps/player/ordering/
  COMPONENTS.md). Props say what it draws: `label` (Londrina capitals in a double-lined rounded box), `color` (red,
  green or slate: ink and lines in the colour's dark shade on its pale fill at 85 %), `tilt` (degrees), `icon` (before
  the label). It slams on as it appears, scale 2 → 1 from 8° further round than its tilt, the Check's stamp keyframes
  (ANIMATIONS.md › Ordering `paid-stamp`, `order-cancel`); a refused cancel lifts it off with the caller's
  `out:stampLift` (motion/presence.ts). Reduced motion: it fades in. Its words are read as they are.
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import type { IconName } from './types.ts';
  import './stamp.css';

  interface Props {
    label: string;
    color?: 'red' | 'green' | 'slate';
    tilt?: number;
    icon?: IconName | null;
    class?: string;
  }

  let { label, color = 'red', tilt = -8, icon = null, class: className = '' }: Props = $props();
</script>

<span class="stamp {className}" data-color={color} data-anim="stamp" style:--stamp-tilt="{tilt}deg">
  {#if icon}<span class="stamp__icon" aria-hidden="true"><Icon name={icon} alone /></span>{/if}
  <span class="stamp__label">{label}</span>
</span>
