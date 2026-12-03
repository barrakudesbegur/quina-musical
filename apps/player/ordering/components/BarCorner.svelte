<script lang="ts">
  // «Barra», the right corner (UX.md § 2.1, § 4.1, § 5.1): drawn only while this Game orders from the bar (the shell's
  // store exists). Its badge is only the cart's count (the user, 3 Dec: the live order pill between the corners owns
  // the orders); its accessible name says the same («Barra: 3 a la cistella»).
  import CornerButton from '../../../../packages/ui/components/CornerButton.svelte';
  import { PLAYER_CORNERS } from '../../actions.ts';
  import { barBadgeLook, barCornerLabel } from '../logic/corner.ts';
  import type { OrderingStore } from '../model.svelte.ts';

  let { store, onclick }: { store: OrderingStore; onclick: () => void } = $props();
  const label = $derived(barCornerLabel(store.badge));
  const badge = $derived(barBadgeLook(store.badge));
</script>

<CornerButton {...PLAYER_CORNERS.bar} aria-label={label} {badge} data-testid="corner-bar" {onclick} />
