<!--
  B22 · TotalLine (design proposal, «Com pagues?» round 3, 18 Dec): what an order costs, as a receipt's last line: a
  dashed tear rule over it, the word and a quiet note on the start side, the amount on the end side, and the small
  print under it (`children`). Information, never a button: no frame, no edge.
  Props say what it draws: `label` («Total»), `note` (quieter, beside the label: «IVA inclòs, 0,23 €»), `amount`
  («12,50 €»: the display face, as it is big), `rule` (dashed | none), `children` (the small print: text-xs, pretty).
  The amount rolls when it changes (RollingNumber's `total-tick`).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import RollingNumber from './RollingNumber.svelte';
  import './total-line.css';

  interface Props {
    label: string;
    amount: string;
    note?: string | null;
    rule?: 'dashed' | 'none';
    children?: Snippet;
    class?: string;
  }

  let { label, amount, note = null, rule = 'dashed', children, class: className = '' }: Props = $props();
</script>

<div class="total-line {className}" data-rule={rule}>
  <p class="total-line__row">
    <span class="total-line__label">{label}</span>
    {#if note}<span class="total-line__note">{note}</span>{/if}
    <span class="total-line__amount"><RollingNumber value={amount} /></span>
  </p>
  {#if children}<div class="total-line__fine">{@render children()}</div>{/if}
</div>
