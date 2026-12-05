<!--
  E10 · RollingIcon: an icon that rolls to another one as RollingNumber's characters roll (ANIMATIONS.md › Controls
  `rolling-swap`, after Ordering's `total-tick`): the new icon comes up from below as the old one leaves upwards, in a
  box that clips them above and below only. Props say what it draws: `name` (the icon), `outline` (Icon's sticker look).
  The first icon shows still; reduced motion swaps at once. The box takes its size and colour from its context (a
  Button's `.button__icon`: --button-icon-size); always decorative, as Icon.
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import type { IconName } from './types.ts';
  import './rolling-number.css';
  import './rolling-icon.css';

  interface Props {
    name: IconName;
    outline?: boolean;
  }

  let { name, outline = false }: Props = $props();

  /** The icon showing now, the one it rolled from (null: still) and the roll's count, so each roll restarts its motion. */
  interface Roll {
    readonly name: IconName;
    readonly from: IconName | null;
    readonly seq: number;
  }
  let last: Roll | null = null;
  const roll = $derived.by(() => {
    last = last === null ? { name, from: null, seq: 0 } : last.name === name ? last : { name, from: last.name, seq: last.seq + 1 };
    return last;
  });
</script>

<span class="rolling-icon" data-roll={roll.from === null ? undefined : 'up'} data-anim="rolling-swap" aria-hidden="true">
  {#key roll.seq}
    <span class="rolling-icon__face"><Icon name={roll.name} {outline} /></span>
    {#if roll.from !== null}<span class="rolling-icon__face rolling-icon__face--old"><Icon name={roll.from} {outline} /></span>{/if}
  {/key}
</span>
