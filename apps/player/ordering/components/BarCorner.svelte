<script lang="ts">
  // «Barra», the right corner (UX.md § 2.1, § 4.1, § 5.1): drawn only while this Game orders from the bar (the shell's
  // store exists). Its badge says one thing at a time, the most important first: an open order (the one closest to
  // done: its number on paper with the running ring while placed, green with ✓ once ready, «!» while it awaits payment),
  // else the cart's count, else nothing; `kick` plays `corner-ready` once when an order turns ready (after the game's
  // quiet window: App.svelte). Its accessible name carries the same state.
  import CornerButton from '../../../../packages/ui/components/CornerButton.svelte';
  import { PLAYER_CORNERS } from '../../actions.ts';
  import { barBadgeLook, barCornerLabel } from '../logic/corner.ts';
  import type { OrderingStore } from '../model.svelte.ts';

  interface Props {
    store: OrderingStore;
    /** Bumped once per ready moment (`corner-ready`). */
    kick: number;
    onclick: () => void;
  }

  let { store, kick, onclick }: Props = $props();
  const label = $derived(barCornerLabel(store.badge));
  const badge = $derived(barBadgeLook(store.badge));
</script>

<CornerButton {...PLAYER_CORNERS.bar} aria-label={label} {badge} {kick} data-testid="corner-bar" {onclick} />
