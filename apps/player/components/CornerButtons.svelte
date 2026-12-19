<script lang="ts">
  // The two corner discs of the home screen (D73; style B, D87; D401): «Info» on the left (Premis | Horari) and
  // «Barra» on the right (ordering), each the generic CornerButton (packages/ui, A5) with its preset (actions.ts). Each
  // opens its drawer, which grows out of that corner (ANIMATIONS.md `corner-press`, `drawer-open`). «Barra» is drawn
  // only while this Game orders from the bar (UX.md § 2.1: left out with {#if}, as the CornerButton asks); Info stays.
  // Drawers cover them while open.
  import { heatLevel } from '../../../packages/ui/motion/garland.ts';
  import { pinToTimelineZero } from '../../../packages/ui/motion/beat-pulse.ts';
  import { BOB, pulseStyle } from '../logic/beat.ts';
  import type { PulseCss } from '../../../packages/rules/beat-glide.ts';
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import { PLAYER_CORNERS } from '../actions.ts';
  import BarCorner from '../ordering/components/BarCorner.svelte';
  import type { OrderingStore } from '../ordering/model.svelte.ts';
  import { SHELL_O as O } from '../ordering/strings-shell.ts';

  let { oninfo, onbar, store, pulse, heat }: { pulse: PulseCss | null; heat: number; oninfo: () => void; onbar: () => void; store: OrderingStore | null } = $props();
  const level = $derived(heatLevel(heat));
  const sway = $derived(pulse && (level === 'hot' || level === 'fire') ? pulseStyle(pulse) : null);
</script>

<nav class="corners" aria-label={O.cornersLabel} data-sway={sway ? level : undefined}
  style:--beat-period={sway?.period} style:--beat-delay={sway?.delay}
  onanimationstart={(e) => pinToTimelineZero(e, BOB.animation)}>
  <CornerButton {...PLAYER_CORNERS.info} data-testid="corner-info" onclick={oninfo} />
  {#if store}<BarCorner {store} onclick={onbar} />{/if}
</nav>
