<script lang="ts">
  // The two corner discs of the home screen (D73; style B, D87; D401): «Info» on the left (Premis | Horari) and
  // «Barra» on the right (ordering), each the generic CornerButton (packages/ui, A5) with its preset (actions.ts). Each
  // opens its drawer, which grows out of that corner (ANIMATIONS.md `corner-press`, `drawer-open`). «Barra» is drawn
  // only while this Game orders from the bar (UX.md § 2.1: left out with {#if}, as the CornerButton asks); Info stays.
  // Drawers cover them while open.
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import { PLAYER_CORNERS } from '../actions.ts';
  import BarCorner from '../ordering/components/BarCorner.svelte';
  import type { OrderingStore } from '../ordering/model.svelte.ts';
  import { SHELL_O as O } from '../ordering/strings-shell.ts';

  let { oninfo, onbar, store, kick, held }: { oninfo: () => void; onbar: () => void; store: OrderingStore | null; kick: number; held: ReadonlySet<string> } = $props();
</script>

<nav class="corners" aria-label={O.cornersLabel}>
  <CornerButton {...PLAYER_CORNERS.info} data-testid="corner-info" onclick={oninfo} />
  {#if store}<BarCorner {store} {kick} {held} onclick={onbar} />{/if}
</nav>
