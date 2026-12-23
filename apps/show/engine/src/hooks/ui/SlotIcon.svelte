<script lang="ts">
  import { lookOf } from '../looks.ts';
  import type { SlotId } from '../slots.ts';

  let { slot, hollow = false, size = 14 }: { slot: SlotId; hollow?: boolean; size?: number } = $props();
  const look = $derived(lookOf(slot));
</script>

<svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" overflow="visible">
  <path d={look.path} fill={hollow ? 'none' : look.color} stroke={look.color} stroke-width={hollow ? 1.6 : 0} stroke-linejoin="round" />
</svg>
